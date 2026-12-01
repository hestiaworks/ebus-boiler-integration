"""What the boiler page asks for.

`subscribe` pushes the Now tab on every tick; the rest are one-off reads and
writes. Linked modules' data is read from their entities by unique id
(heating-modules contract), never from their internals.
"""

from __future__ import annotations

import math
import time
from dataclasses import asdict, replace
from datetime import date, timedelta
from typing import Any

import voluptuous as vol
from homeassistant.components import websocket_api
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.dispatcher import async_dispatcher_connect
from homeassistant.util import dt as dt_util

from . import codes
from .const import DOMAIN, FLOW_LIMITS, HOT_WATER_RANGE, RESTART_OPTIONS, SIGNAL_UPDATE
from .control import Adaptive, Settings
from .explain import who_wants_heat
from .services import own_version
from .stats import burn_histogram, kpis

BEFORE_MODULE_DEFAULT_DAYS = 60
RANGES = {"24h": 1, "7d": 7, "30d": 30}
BEFORE_MODULE_FROM = date(2026, 10, 17)  # first day of the boiler_test era


def _runtime(hass):
    from . import runtime_of

    runtime = runtime_of(hass)
    if runtime is None:
        raise ValueError("The boiler is not set up")
    return runtime


def _code(code: str | None) -> dict | None:
    if not code:
        return None
    c = codes.lookup(code)
    return {"code": c.code, "label": c.label, "phase": c.phase, "explain": c.explain} | (
        {"who": c.who, "action": c.action, "severity": c.severity} if c.code.startswith("F") else {})


def _entity_state(hass, domain: str, unique_id: str):
    entity_id = er.async_get(hass).async_get_entity_id("climate", domain, unique_id) or \
        er.async_get(hass).async_get_entity_id("sensor", domain, unique_id)
    return hass.states.get(entity_id) if entity_id else None


def _ufh(hass, runtime) -> dict | None:
    """Underfloor heating's manifold, read from its entities by unique id (heating-modules contract)."""
    link = runtime.store.links.get("underfloor_heating")
    if link is None:
        return None
    reg = er.async_get(hass)

    def state(domain: str, suffix: str):
        entity_id = reg.async_get_entity_id(domain, "underfloor_heating", f"{link.entry_id}_{suffix}")
        return hass.states.get(entity_id) if entity_id else None

    def number(domain: str, suffix: str) -> float | None:
        st = state(domain, suffix)
        try:
            return float(st.state) if st is not None else None
        except ValueError:
            return None

    pump = state("binary_sensor", "pump")
    loops = []
    for n in range(1, 7):
        st = state("sensor", f"loop_{n}_valve")
        if st is not None:
            loops.append({"n": n, "name": st.attributes.get("name") or f"Loop {n}", "state": st.state,
                          "rooms": list(st.attributes.get("room_names") or st.attributes.get("rooms") or [])})
    return {
        "supply": number("sensor", "supply_temperature"), "return": number("sensor", "return_temperature"),
        "heat_kw": number("sensor", "heat_output"),
        "pump": None if pump is None or pump.state not in ("on", "off") else pump.state == "on",
        "open": sum(1 for loop in loops if loop["state"] in ("open", "opening")), "loops": loops,
    }


def _all_rooms(hass, runtime) -> list[dict] | None:
    """Every Room Thermostat room as that module sees it, asking or not."""
    if "room_thermostat" not in runtime.store.links:
        return None
    out = []
    for entry in er.async_get(hass).entities.values():
        if entry.platform != "room_thermostat" or entry.domain != "climate":
            continue
        state = hass.states.get(entry.entity_id)
        if state is None:
            continue
        a = state.attributes
        heaters = a.get("heaters") or []
        source = "floor" if any("under_floor" in h for h in heaters) else "radiators" if heaters else ""
        if a.get("cooler"):
            source = f"{source} + AC" if source else "AC"
        out.append({"id": entry.unique_id, "name": a.get("friendly_name") or entry.original_name or entry.unique_id,
                    "source": source, "temperature": a.get("current_temperature"),
                    "target": a.get("temperature", a.get("target_temp_low")),
                    "action": a.get("hvac_action"), "mode": state.state})
    return sorted(out, key=lambda r: r["name"])


def _room_states(hass, runtime, live) -> dict[str, dict]:
    """Room Thermostat's view of each requesting room, keyed by request source."""
    out = {}
    for request in live:
        if not request.source.startswith("room_thermostat."):
            continue
        room = request.source.split(".", 1)[1].removesuffix("_floor")
        state = _entity_state(hass, "room_thermostat", room)
        if state:
            a = state.attributes
            out[request.source] = {"temperature": a.get("current_temperature"), "target": a.get("temperature"),
                                   "action": a.get("hvac_action")}
    return out


def _house(snapshot, live, command) -> dict:
    fault = snapshot.fault
    if fault:
        return {"title": "Stopped by a fault", "pill": "Fault",
                "detail": f"{fault}: the boiler is locked out until it is reset. Rooms will slowly cool."}
    phase = codes.phase_of(snapshot.status) if snapshot.status else "unknown"
    names = [r.label for r in live]
    sent = f"{round(command.flow)} °C is sent" if command and not command.disable_hc else "space heating is off"
    if names:
        who = names[0] if len(names) == 1 else ", ".join(names[:-1]) + " and " + names[-1]
        verb = "is" if len(names) == 1 else "are"
        detail = f"{who} {verb} asking for heat; {sent}."
    else:
        detail = f"Nothing is asking for heat; {sent}."
    if snapshot.status is None:
        title, pill = "No status from the boiler", "Unknown"
    else:
        title, pill = {"heating": ("Heating", "Heating"), "hot_water": ("Making hot water", "Hot water"),
                       "waiting": ("Waiting", "Waiting"), "idle": ("Idle", "Idle"),
                       "protection": ("Protection", "Protection"), "service": ("Service", "Service"),
                       }.get(phase, (f"Status {snapshot.status}", "Unknown"))
    return {"title": title, "pill": pill, "detail": detail}


def now_payload(hass: HomeAssistant) -> dict[str, Any]:
    runtime = _runtime(hass)
    c, now = runtime.coordinator, dt_util.utcnow().timestamp()
    s = c.snapshot
    live = runtime.requests.live(now)
    resolved = {r.source: r.flow for r in c.resolved(now)}
    winner = max((f for f in resolved.values() if f is not None), default=None)
    today = c.today()
    rooms = _all_rooms(hass, runtime)
    return {
        "now": {"status": _code(s.status), "fault": _code(s.fault), "flame": s.flame, "modulation": s.modulation,
                "flow": s.flow, "return": s.ret, "pressure": s.pressure, "pump": s.pump, "pump_state": s.pump_state,
                "flow_target": s.setpoint_d05, "anti_cycling_left": s.anti_cycling_left,
                "starts_today": {"heating": today.starts_heating, "hot_water": today.starts_hot_water,
                                 "unclassified": today.starts_unclassified},
                "stale": sorted(s.stale)},
        "control": {"state": c.state(now), "enabled": c.enabled, "restart": runtime.store.settings.restart,
                    "heating_allowed": runtime.store.settings.heating_allowed,
                    "last_sent_at": c.last_sent_at, "last_ok_at": c.last_ok_at,
                    "flow_sent": round(c.last_command.flow) if c.last_command else None,
                    "space_heating_off": c.last_command.disable_hc if c.last_command else None,
                    "linked": sorted(runtime.store.links)},
        "requests": [{"source": r.source, "kind": r.kind, "label": r.label, "reason": r.reason,
                      "flow": resolved.get(r.source), "expires_in": round(r.expires_at - now),
                      "winner": winner is not None and resolved.get(r.source) == winner} for r in live],
        "diagnostics": [asdict(p) for p in c.problems(now)],
        "house": _house(s, live, c.last_command),
        "ufh": _ufh(hass, runtime),
        "rooms": rooms,
        "who": who_wants_heat(live, c.resolved(now), _room_states(hass, runtime, live), runtime.store.settings,
                              c.last_command, c.enabled, c.linked(), c.outdoor(), rooms),
        "chart": list(c.chart),
        "log": [asdict(e) for e in runtime.store.log if e.t >= now - 86400],
    }


@websocket_api.require_admin
@websocket_api.websocket_command({vol.Required("type"): "ebus_boiler/subscribe"})
@websocket_api.async_response
async def ws_subscribe(hass, connection, msg) -> None:
    @callback
    def push() -> None:
        connection.send_message(websocket_api.event_message(msg["id"], now_payload(hass)))

    connection.subscriptions[msg["id"]] = async_dispatcher_connect(hass, SIGNAL_UPDATE, push)
    connection.send_result(msg["id"])
    push()


def _period(store_days: dict, start: date, end: date) -> list:
    return [store_days[d] for d in sorted(store_days) if start.isoformat() <= d <= end.isoformat()]


def _starts(d) -> dict:
    return {"date": d.date, "heating": d.starts_heating, "hot_water": d.starts_hot_water,
            "unclassified": d.starts_unclassified, "approximate": d.approximate, "source": d.source}


def _iso(value: str) -> date:
    try:
        return date.fromisoformat(value)
    except (TypeError, ValueError) as err:
        raise vol.Invalid(f"{value!r} is not a date (YYYY-MM-DD)") from err


def _day_or_moment(value):
    """A chart edge: a day (YYYY-MM-DD, whole local days) or a moment (seconds since the epoch)."""
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        if not math.isfinite(value):
            raise vol.Invalid("not a moment")
        return float(value)
    return _iso(value)


# How far back an earlier window of seconds lies, by its name on the page.
SHIFTS = {"day": 86400, "week": 7 * 86400}


def _takeover_day(store) -> date | None:
    return dt_util.as_local(dt_util.utc_from_timestamp(store.takeover_at)).date() if store.takeover_at else None


def _base_range(msg: dict, start: date, end: date, today: date, takeover: date | None) -> tuple[str, tuple | None]:
    """The comparison days History and its charts use: (what it is, (first, last) or None).

    Raises vol.Invalid when a custom comparison has no dates.
    """
    compare = msg.get("compare", "default") or "none"
    if compare == "default":
        compare = "before_module" if takeover and (today - takeover).days <= BEFORE_MODULE_DEFAULT_DAYS else "previous"
    if compare == "before_module" and takeover:
        return compare, (BEFORE_MODULE_FROM, takeover - timedelta(days=1))
    if compare == "previous":
        span = (end - start).days + 1
        return compare, (start - timedelta(days=span), start - timedelta(days=1))
    if compare == "custom":
        if "compare_start" not in msg or "compare_end" not in msg:
            raise vol.Invalid("A custom comparison needs compare_start and compare_end")
        return compare, tuple(sorted((min(msg["compare_start"], today), min(msg["compare_end"], today))))
    return "none", None


def _aligned_days(start: date, end: date, base_range: tuple) -> list[date | None]:
    """The comparison day under each day of this period: counted back from the comparison's last
    day, so its latest days sit under this period's latest; None where the comparison has run out."""
    n = (end - start).days + 1
    first, last = base_range
    out = []
    for k in range(n):
        d = last - timedelta(days=n - 1 - k)
        out.append(d if d >= first else None)
    return out


@websocket_api.require_admin
@websocket_api.websocket_command({
    vol.Required("type"): "ebus_boiler/chart",
    vol.Required("start"): _day_or_moment, vol.Required("end"): _day_or_moment,
    vol.Optional("compare"): vol.Any(None, vol.In(["default", "before_module", "previous", "custom", "none", "day", "week"])),
    vol.Optional("compare_start"): _iso, vol.Optional("compare_end"): _iso,
})
@websocket_api.async_response
async def ws_chart(hass, connection, msg) -> None:
    """A temperature chart from the recorder: whole days (History, Custom) or a window in seconds
    (Now's last hours). With `compare`, the same chart for an earlier window on the same buckets."""
    from .backfill import OLD_CHART_IDS, chart_for_period, chart_step, floor_chart_ids, own_chart_ids

    runtime = _runtime(hass)
    today = dt_util.now().date()
    a, b = msg["start"], msg["end"]
    if isinstance(a, float) != isinstance(b, float):
        connection.send_error(msg["id"], "invalid_format", "start and end are both days or both moments")
        return
    compare = msg.get("compare") or "none"
    if isinstance(a, float):
        now = dt_util.utcnow().timestamp()
        if not a < min(b, now):
            connection.send_error(msg["id"], "invalid_format", "The window must end after it starts, and start before now")
            return
        start, end = dt_util.utc_from_timestamp(a), dt_util.utc_from_timestamp(min(b, now))
        if compare not in ("none", "previous", "day", "week", "custom"):
            connection.send_error(msg["id"], "invalid_format", "A window in seconds compares with previous, day, week or custom")
            return
        if compare == "custom":
            # The same clock hours, moved back whole days so the window ends on the day picked.
            last_day = dt_util.as_local(end - timedelta(microseconds=1)).date()
            days = (last_day - msg["compare_end"]).days if "compare_end" in msg else 0
            if days < 1:
                connection.send_error(msg["id"], "invalid_format", "A custom comparison needs a compare_end day before this window's")
                return
            shift = timedelta(days=days)
        else:
            shift = None if compare == "none" else (end - start) if compare == "previous" else timedelta(seconds=SHIFTS[compare])
        c_start = start - shift if shift else None
    else:
        first, last = sorted((min(a, today), min(b, today)))
        start = dt_util.start_of_local_day(first)
        end = min(dt_util.start_of_local_day(last + timedelta(days=1)), dt_util.now())
        if compare in ("day", "week"):
            connection.send_error(msg["id"], "invalid_format", "Whole days compare with previous, before_module or custom")
            return
        try:
            compare, base_range = _base_range({**msg, "compare": compare}, first, last, today,
                                              _takeover_day(runtime.store))
        except vol.Invalid as err:
            connection.send_error(msg["id"], "invalid_format", str(err))
            return
        # The comparison's days under this period's, counted back from its last day (as _aligned_days).
        c_start = dt_util.start_of_local_day(base_range[1] - timedelta(days=(last - first).days)) if base_range else None
    own = {**own_chart_ids(hass, runtime.entry.entry_id), **floor_chart_ids(hass, runtime.store.links)}

    async def chart(s, e):
        points, step = await chart_for_period(hass, own, OLD_CHART_IDS, s, e)
        if not points and step == chart_step(1):
            # One point a minute: the last day is also in memory, for when the recorder has none.
            points = [p for p in runtime.coordinator.chart if s.timestamp() < p["t"] <= e.timestamp()]
        return points, step

    points, step = await chart(start, end)
    result = {"start": start.timestamp(), "end": end.timestamp(), "step": step, "points": points, "compare": None}
    if c_start is not None:
        c_end = c_start + (end - start)
        c_points, c_step = await chart(c_start, c_end)
        result["compare"] = {"kind": compare, "start": c_start.timestamp(), "end": c_end.timestamp(), "step": c_step,
                             "points": c_points}
    connection.send_result(msg["id"], result)


@websocket_api.require_admin
@websocket_api.websocket_command({
    vol.Required("type"): "ebus_boiler/history",
    vol.Optional("range", default="7d"): vol.In(["24h", "7d", "30d", "custom"]),
    vol.Optional("start"): _iso, vol.Optional("end"): _iso,
    vol.Optional("compare"): vol.Any(None, vol.In(["before_module", "previous", "custom", "none"])),
    vol.Optional("compare_start"): _iso, vol.Optional("compare_end"): _iso,
})
@websocket_api.async_response
async def ws_history(hass, connection, msg) -> None:
    runtime = _runtime(hass)
    store, c = runtime.store, runtime.coordinator
    today = dt_util.now().date()
    if "start" in msg or "end" in msg:
        start, end = msg.get("start", msg.get("end")), msg.get("end", msg.get("start"))
        start, end = sorted((min(start, today), min(end, today)))
    elif msg["range"] == "custom":
        connection.send_error(msg["id"], "invalid_format", "A custom range needs a start and an end date")
        return
    else:
        end = today - timedelta(days=1) if msg["range"] != "24h" else today
        start = end - timedelta(days=RANGES[msg["range"]] - 1)
    days = {**store.days}
    if c._day:
        days[c.today().date] = c.today()
    current = _period(days, start, end)
    try:
        compare, base_range = _base_range(msg, start, end, today, _takeover_day(store))
    except vol.Invalid as err:
        connection.send_error(msg["id"], "invalid_format", str(err))
        return
    base = _period(days, *base_range) if base_range else []
    def local(t: float) -> str:
        return dt_util.as_local(dt_util.utc_from_timestamp(t)).date().isoformat()

    starts = [x for x in store.starts if start.isoformat() <= local(x.t) <= end.isoformat()]
    base_starts = ([x for x in store.starts if base_range[0].isoformat() <= local(x.t) <= base_range[1].isoformat()]
                   if base_range else [])
    connection.send_result(msg["id"], {
        "range": [start.isoformat(), end.isoformat()], "compare": compare,
        "base_range": [base_range[0].isoformat(), base_range[1].isoformat()] if base_range else None,
        "first_day": min(days) if days else None,
        "kpis": kpis(current), "base_kpis": kpis(base) if base else None,
        "base_approximate": any(d.approximate for d in base),
        # The comparison's day under each of this period's days, for the faint bars and "was".
        "base_starts_per_day": [None if d is None or d.isoformat() not in days else _starts(days[d.isoformat()])
                                for d in _aligned_days(start, end, base_range)] if base_range else None,
        "starts_per_day": [_starts(d) for d in current],
        "burns": burn_histogram(starts),
        "base_burns": burn_histogram(base_starts) if base_starts else None,
        "log": [asdict(e) for e in store.log if start.isoformat() <= dt_util.as_local(dt_util.utc_from_timestamp(e.t)).date().isoformat() <= end.isoformat()],
        "counters": {"ignitions": c.snapshot.fan_starts, "fan_hours": c.snapshot.fan_hours,
                     "heating_hours": c.snapshot.heating_hours},
        "day_chart": list(c.chart),
        "heat_split": None,  # needs Underfloor heating's loop flows; its plan adds this
        "takeover_at": store.takeover_at,
    })


# Every number the page can save: (lowest, highest, what it is called), as on the page.
_NUMBERS = {
    "flow_low": (*FLOW_LIMITS, "Lowest flow"), "flow_high": (*FLOW_LIMITS, "Highest flow"),
    "flow_unlinked": (*FLOW_LIMITS, "Flow when nothing is linked"), "flow_manual": (*FLOW_LIMITS, "Manual flow"),
    "hot_water": (*HOT_WATER_RANGE, "Hot water"),
    "adaptive.base": (*FLOW_LIMITS, "Radiator flow"), "adaptive.step": (0.5, 10, "Step"),
    "adaptive.too_slow": (0, 2, "Too slow below"), "adaptive.wait_min": (5, 240, "Wait between steps"),
    "adaptive.ceiling": (*FLOW_LIMITS, "Ceiling"), "adaptive.back_within": (0, 2, "Step back within"),
}
_SWITCHES = ("heating_allowed", "space_off_when_idle", "adaptive.enabled", "adaptive.weather_curve")


def _number(value, path: str) -> float:
    """A number as the page may send it: 42, 42.5, "42.5" or "42,5"."""
    lo, hi, label = _NUMBERS[path]
    number = None
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        number = float(value)
    elif isinstance(value, str):
        try:
            number = float(value.strip().replace(",", "."))
        except ValueError:
            number = None
    if number is None or not math.isfinite(number):
        raise vol.Invalid(f"{label}: enter a number", path=path.split("."))
    if not lo <= number <= hi:
        if path in ("flow_low", "flow_high", "flow_unlinked", "flow_manual"):
            raise vol.Invalid(f"Flow temperatures must be {lo}–{hi} °C", path=[path])
        if path == "hot_water":
            raise vol.Invalid(f"Hot water must be {lo}–{hi} °C, the boiler's range", path=[path])
        raise vol.Invalid(f"{label} must be {lo:g}–{hi:g}", path=path.split("."))
    return number


def _merge(current: dict, data: dict, base: dict | None) -> dict:
    """The saved settings with the page's changes on top. With `base` (what the page loaded),
    only what the page changed is taken, so a newer change from an entity is not undone."""
    out = dict(current)
    for key, value in data.items():
        if key not in current:
            continue
        if isinstance(current[key], dict):
            out[key] = _merge(current[key], value if isinstance(value, dict) else {},
                              (base or {}).get(key) if base is not None else None)
        elif base is None or key not in base or value != base[key]:
            out[key] = value
    return out


def _validate(data: dict, current: Settings | None = None, base: dict | None = None) -> Settings:
    merged = _merge(asdict(current or Settings()), data, base)
    for path in _NUMBERS:
        a, _, b = path.partition(".")
        if b:
            merged[a][b] = _number(merged[a][b], path)
        else:
            merged[a] = _number(merged[a], path)
    for path in _SWITCHES:
        a, _, b = path.partition(".")
        if not isinstance(merged[a][b] if b else merged[a], bool):
            raise vol.Invalid("This switch is on or off", path=path.split("."))
    settings = Settings(**{**merged, "adaptive": Adaptive(**merged["adaptive"])})
    if settings.flow_mode not in ("auto", "manual"):
        raise vol.Invalid("The flow target is Auto or Manual", path=["flow_mode"])
    if settings.flow_low >= settings.flow_high:
        raise vol.Invalid("The lowest flow must be below the highest flow", path=["flow_low"])
    if settings.restart not in RESTART_OPTIONS:
        raise vol.Invalid("Unknown restart behaviour", path=["restart"])
    return settings


@websocket_api.require_admin
@websocket_api.websocket_command({vol.Required("type"): "ebus_boiler/settings/get"})
@callback
def ws_settings_get(hass, connection, msg) -> None:
    connection.send_result(msg["id"], asdict(_runtime(hass).store.settings))


@websocket_api.require_admin
@websocket_api.websocket_command({vol.Required("type"): "ebus_boiler/settings/save", vol.Required("settings"): dict,
                                  vol.Optional("base"): vol.Any(None, dict)})
@websocket_api.async_response
async def ws_settings_save(hass, connection, msg) -> None:
    runtime = _runtime(hass)
    try:
        settings = _validate(msg["settings"], runtime.store.settings, msg.get("base"))
    except vol.Invalid as err:
        # The field rides in the code, so the page can mark it; the message stays plain.
        path = ".".join(str(p) for p in (err.path or []))
        connection.send_error(msg["id"], f"invalid:{path}" if path else "invalid", err.msg)
        return
    runtime.store.settings = settings
    await runtime.store.async_save()
    await runtime.coordinator.async_request_changed(request_ended=True)
    connection.send_result(msg["id"], asdict(settings))


@websocket_api.require_admin
@websocket_api.websocket_command({vol.Required("type"): "ebus_boiler/control", vol.Required("enabled"): bool})
@websocket_api.async_response
async def ws_control(hass, connection, msg) -> None:
    try:
        await _runtime(hass).coordinator.async_set_enabled(msg["enabled"])
    except Exception as err:  # noqa: BLE001 - shown to the person who pressed it
        connection.send_error(msg["id"], "refused", str(err))
        return
    connection.send_result(msg["id"], {"enabled": msg["enabled"]})


@websocket_api.require_admin
@websocket_api.websocket_command({vol.Required("type"): "ebus_boiler/codes"})
@callback
def ws_codes(hass, connection, msg) -> None:
    connection.send_result(msg["id"], {name: codes.section(name) for name in ("status", "fault", "diagnostic")})


@websocket_api.require_admin
@websocket_api.websocket_command({vol.Required("type"): "ebus_boiler/link", vol.Required("domain"): str})
@websocket_api.async_response
async def ws_link(hass, connection, msg) -> None:
    from .store import Link

    from .const import MIN_VERSIONS

    runtime, domain = _runtime(hass), msg["domain"]
    if domain not in MIN_VERSIONS:
        connection.send_error(msg["id"], "unknown_module", f"The boiler does not link to {domain}")
        return
    if not hass.services.has_service(domain, "link"):
        connection.send_error(msg["id"], "not_installed", f"{domain} is not installed, or too old to link")
        return
    try:
        answer = await hass.services.async_call(
            domain, "link", {"domain": DOMAIN, "entry_id": runtime.entry.entry_id, "version": await own_version(hass)},
            blocking=True, return_response=True)
    except Exception as err:  # noqa: BLE001 - the other module's own words
        connection.send_error(msg["id"], "refused", str(err))
        return
    runtime.store.links[domain] = Link(answer["entry_id"], answer["version"])
    await runtime.store.async_save()
    connection.send_result(msg["id"], {"linked": domain})


@websocket_api.require_admin
@websocket_api.websocket_command({vol.Required("type"): "ebus_boiler/unlink", vol.Required("domain"): str})
@websocket_api.async_response
async def ws_unlink(hass, connection, msg) -> None:
    from .services import unlink

    runtime, domain = _runtime(hass), msg["domain"]
    if hass.services.has_service(domain, "unlink"):
        try:
            await hass.services.async_call(domain, "unlink", {"domain": DOMAIN}, blocking=True, return_response=True)
        except Exception as err:  # noqa: BLE001 - its own words, shown in the row
            # Forgetting the link here while the other module keeps it would leave the two
            # disagreeing; the link stays until the other module has let go.
            connection.send_error(msg["id"], "refused", f"{domain} did not unlink: {err}")
            return
    await unlink(runtime, domain)
    connection.send_result(msg["id"], {"unlinked": domain})


@websocket_api.require_admin
@websocket_api.websocket_command({vol.Required("type"): "ebus_boiler/links"})
@websocket_api.async_response
async def ws_links(hass, connection, msg) -> None:
    """The Linked modules section: each other module's state, versions and what came from it. Never a key."""
    from .const import MIN_VERSIONS
    from .linked_modules import peer
    from .requests import domain_of
    from .services import HEARD

    runtime = _runtime(hass)
    heard = hass.data.get(HEARD, {})
    live = runtime.requests.live(time.time())
    modules = []
    for domain in ("room_thermostat", "underfloor_heating"):
        # Below its minimum the boiler refuses the link, and nothing flows.
        row = await peer(hass, domain, domain in runtime.store.links, link_min=MIN_VERSIONS[domain],
                         flow_min=MIN_VERSIONS[domain])
        mine = [r for r in live if domain_of(r.source) == domain]
        if domain == "room_thermostat":
            # Everything Room Thermostat has asked for, its forecast included (its page counts the same).
            row["facts"] = {"at": heard.get(domain), "count": len(mine)}
        else:
            flows = [r.flow for r in mine if r.flow is not None]
            row["facts"] = {"at": heard.get(domain), "flow": max(flows) if flows else None}
        modules.append(row)
    connection.send_result(msg["id"], {"self": DOMAIN, "version": await own_version(hass), "modules": modules})


@callback
def async_register(hass: HomeAssistant) -> None:
    for command in (ws_subscribe, ws_history, ws_chart, ws_settings_get, ws_settings_save, ws_control, ws_codes, ws_link,
                    ws_unlink, ws_links):
        websocket_api.async_register_command(hass, command)
