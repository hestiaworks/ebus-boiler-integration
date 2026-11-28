"""Rebuilding the boiler_test weeks ('Before this module') from Home Assistant's history.

Raw states (kept 30 days) give boiler_test's status codes, sampled once a
minute and recorded on change: enough to place burns, approximately. Hourly
long-term statistics (kept forever) give ebusd's fan-starts counter, so even
days whose raw states are gone still have a start count. The CSV export made
on 2026-11-27 fills any gap left after Home Assistant purged its raw states.
"""

from __future__ import annotations

import csv
import gzip
import io
from collections import defaultdict
from collections.abc import Iterable
from datetime import datetime, timedelta, tzinfo

from homeassistant.core import HomeAssistant
from homeassistant.util import dt as dt_util

from .codes import is_burning, normalise, phase_of
from .const import MIN_MODULATION
from .stats import Day, Sample, StartDetector, summarise_day
from .store import BoilerStore

STATUS = "sensor.boiler_test_status_code"
MODULATION = "sensor.boiler_test_burner_modulation"
FAN_STARTS = "sensor.heating_ebusd_bai_fanstarts"
RETENTION_DAYS = 30
EBUS_SINCE = datetime(2026, 10, 17, tzinfo=dt_util.UTC)

Row = tuple[str, str, float]


def read_csv(path) -> list[Row]:
    opener = gzip.open if str(path).endswith(".gz") else open
    with opener(path, "rt", newline="") as handle:
        reader = csv.reader(handle)
        next(reader, None)
        return [(e, s, float(t)) for e, s, t in reader if e in (STATUS, MODULATION, FAN_STARTS)]


def _float(value: str) -> float | None:
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def rebuild_days_from_states(rows: Iterable[Row], tz: tzinfo) -> list[Day]:
    """boiler_test's status and modulation rows → approximate days."""
    rows = sorted(rows, key=lambda r: r[2])
    day_of = lambda t: datetime.fromtimestamp(t, tz).date()  # noqa: E731
    starts, minutes = defaultdict(list), defaultdict(lambda: defaultdict(float))
    detector, modulation, previous = StartDetector(), 0.0, None
    for entity, state, t in rows:
        if entity == MODULATION:
            modulation = _float(state) or 0.0
            continue
        if entity != STATUS:
            continue
        if previous is not None:
            code, since, mod = previous
            if is_burning(code):
                span = (t - since) / 60
                kind = "hot_water" if phase_of(code) == "hot_water" else "heating"
                bucket = minutes[day_of(since)]
                bucket[kind] += span
                bucket["modulation_minutes"] += mod * span
                if kind == "heating" and mod <= MIN_MODULATION:
                    bucket["at_minimum"] += span
        if state in ("unknown", "unavailable", ""):
            previous = None
            continue
        code = normalise(state)
        start = detector.feed(Sample(t, code, modulation, None, None))
        if start is not None:
            starts[day_of(start.t)].append(start)
        previous = (code, t, modulation)
    days = []
    for date in sorted(set(starts) | set(minutes)):
        day = summarise_day(starts[date], dict(minutes[date]), None, date)
        days.append(Day(**{**day.__dict__, "approximate": True, "source": "boiler_test"}))
    return days


def fan_starts_per_day(points: Iterable[tuple[float, float]], tz: tzinfo) -> dict[str, int]:
    """Counter readings (time, value) → increase per local day (max − min)."""
    lo, hi = {}, {}
    for t, value in points:
        d = datetime.fromtimestamp(t, tz).date().isoformat()
        lo[d] = min(lo.get(d, value), value)
        hi[d] = max(hi.get(d, value), value)
    return {d: int(hi[d] - lo[d]) for d in lo}


def _merge(store: BoilerStore, rebuilt: list[Day], fans: dict[str, int], today) -> int:
    written = 0
    by_date = {d.date: d for d in rebuilt}
    for date in sorted(set(by_date) | set(fans)):
        existing = store.days.get(date)
        if existing is not None and existing.source == "module":
            continue
        fan = fans.get(date)
        if date in by_date:
            day = by_date[date]
            detected = day.starts_heating + day.starts_hot_water
            day = Day(**{**day.__dict__, "fan_starts": fan,
                         "starts_unclassified": max(0, fan - detected) if fan is not None else 0})
        else:
            if existing is not None:
                continue
            day = Day(date, 0, 0, fan or 0, 0, 0, 0, None, None, None, None, fan, True, "statistics")
        store.put_day(day, today=today)
        written += 1
    return written


async def backfill(hass: HomeAssistant, store: BoilerStore) -> int:
    """Once per install: fill 'Before this module' from the recorder."""
    if store.backfilled:
        return 0
    written = 0
    if "recorder" in hass.config.components:
        from homeassistant.components.recorder import get_instance
        from homeassistant.components.recorder.history import state_changes_during_period
        from homeassistant.components.recorder.statistics import statistics_during_period

        now = dt_util.utcnow()
        end = dt_util.utc_from_timestamp(store.takeover_at) if store.takeover_at else now
        instance = get_instance(hass)
        rows: list[Row] = []
        for entity in (STATUS, MODULATION):
            changes = await instance.async_add_executor_job(
                state_changes_during_period, hass, now - timedelta(days=RETENTION_DAYS), end, entity)
            rows += [(entity, s.state, s.last_updated.timestamp()) for s in changes.get(entity, [])]
        stats = await instance.async_add_executor_job(
            statistics_during_period, hass, min(EBUS_SINCE, now - timedelta(days=RETENTION_DAYS)), end,
            {FAN_STARTS}, "hour", None, {"state"})
        points = [(p["start"], p["state"]) for p in stats.get(FAN_STARTS, []) if p.get("state") is not None]
        tz = dt_util.get_default_time_zone()
        written = _merge(store, rebuild_days_from_states(rows, tz), fan_starts_per_day(points, tz), now.date())
    store.backfilled = True
    await store.async_save()
    return written


async def import_csv(hass: HomeAssistant, store: BoilerStore, path: str) -> int:
    """Fill days missing from the store from a recorder export (entity_id,state,last_updated_ts)."""
    rows = await hass.async_add_executor_job(read_csv, path)
    tz = dt_util.get_default_time_zone()
    fans = fan_starts_per_day(((t, v) for e, s, t in rows if e == FAN_STARTS and (v := _float(s)) is not None), tz)
    rebuilt = [d for d in rebuild_days_from_states(rows, tz) if d.date not in store.days]
    fans = {d: v for d, v in fans.items() if d not in store.days}
    written = _merge(store, rebuilt, fans, dt_util.now().date())
    await store.async_save()
    return written


# ---- the Now chart after a restart ------------------------------------------
# The chart keeps one point a minute in memory, so a restart would leave it
# empty. It is refilled from this module's own sensors in the recorder.

CHART_KEYS = ("flow", "ret", "status", "mod", "set", "fsup", "fret")
# Before this module took over, boiler_test recorded the same readings.
OLD_CHART_IDS = {"flow": "sensor.boiler_test_flow_temperature_measured", "ret": "sensor.boiler_test_return_temperature",
                 "status": STATUS, "mod": MODULATION, "set": "number.boiler_test_flow_temperature"}
OWN_CHART_SUFFIXES = (("flow", "flow_temperature"), ("ret", "return_temperature"), ("status", "status_code"),
                      ("mod", "modulation"), ("set", "flow_request"))


def own_chart_ids(hass: HomeAssistant, entry_id: str) -> dict[str, str | None]:
    from homeassistant.helpers import entity_registry as er

    from .const import DOMAIN

    reg = er.async_get(hass)
    return {key: reg.async_get_entity_id("sensor", DOMAIN, f"{entry_id}_{suffix}") for key, suffix in OWN_CHART_SUFFIXES}


def floor_chart_ids(hass: HomeAssistant, links: dict) -> dict[str, str | None]:
    """Underfloor heating's manifold supply and return, while it is linked (by unique id)."""
    link = links.get("underfloor_heating")
    if link is None:
        return {}
    from homeassistant.helpers import entity_registry as er

    reg = er.async_get(hass)
    return {key: reg.async_get_entity_id("sensor", "underfloor_heating", f"{link.entry_id}_{suffix}")
            for key, suffix in (("fsup", "supply_temperature"), ("fret", "return_temperature"))}


def chart_step(minutes: float) -> int:
    """Minutes per chart point: every minute for two days, coarser beyond."""
    days = minutes / 1440
    return 1 if days <= 2 else 5 if days <= 8 else 15 if days <= 31 else 60


def _bucket(group: list[dict], t: float) -> dict:
    """Several minutes as one point: mean temperatures, and a burn anywhere in it shows."""
    def mean(key):
        vals = [p[key] for p in group if isinstance(p.get(key), (int, float))]
        return round(sum(vals) / len(vals), 1) if vals else None

    burning = [p for p in group if p["status"] and is_burning(p["status"])]
    pick = burning[0] if burning else group[-1]
    mods = [p["mod"] for p in burning if isinstance(p.get("mod"), (int, float))]
    return {"t": t, "flow": mean("flow"), "ret": mean("ret"), "fsup": mean("fsup"), "fret": mean("fret"), "set": group[-1]["set"],
            "mod": max(mods) if mods else group[-1]["mod"], "status": pick["status"], "phase": pick["phase"]}


def chart_points(series: dict[str, list[tuple[float, object]]], end: float, minutes: int = 1440, step: int = 1) -> list[dict]:
    """One point a minute ending at `end`, each value held from its last reading;
    with `step` > 1, one point per `step` minutes."""
    first = min((pts[0][0] for pts in series.values() if pts), default=None)
    if first is None:
        return []
    start = end - minutes * 60
    idx = {k: 0 for k in series}
    cur: dict[str, object] = {}
    out = []
    for m in range(1, minutes + 1):
        t = start + m * 60
        for key, pts in series.items():
            while idx[key] < len(pts) and pts[idx[key]][0] <= t:
                cur[key] = pts[idx[key]][1]
                idx[key] += 1
        if t < first:
            continue
        status = cur.get("status")
        out.append({"t": t, "flow": cur.get("flow"), "ret": cur.get("ret"), "fsup": cur.get("fsup"), "fret": cur.get("fret"), "set": cur.get("set"),
                    "mod": cur.get("mod"), "status": status, "phase": phase_of(status) if status else None})
    if step <= 1:
        return out
    buckets: dict[int, list[dict]] = defaultdict(list)
    for p in out:
        buckets[int((p["t"] - start - 1) // (step * 60))].append(p)
    return [_bucket(group, start + (k + 1) * step * 60) for k, group in sorted(buckets.items())]


async def _series(hass: HomeAssistant, entity_ids: dict[str, str | None], start: datetime, end: datetime) -> dict:
    from homeassistant.components.recorder import get_instance
    from homeassistant.components.recorder.history import state_changes_during_period

    series: dict[str, list[tuple[float, object]]] = {}
    for key, entity_id in entity_ids.items():
        if not entity_id:
            continue
        changes = await get_instance(hass).async_add_executor_job(
            state_changes_during_period, hass, start, end, entity_id, False, False, None, True)
        pts = []
        for state in changes.get(entity_id, []):
            if state.state in ("unknown", "unavailable", ""):
                continue
            value = state.state if key == "status" else _float(state.state)
            if value is not None:
                pts.append((max(state.last_updated.timestamp(), start.timestamp()), value))
        series[key] = pts
    return series


async def chart_from_history(hass: HomeAssistant, entity_ids: dict[str, str], minutes: int = 1440) -> list[dict]:
    """The last `minutes` of this module's own sensors, as Now-chart points."""
    if "recorder" not in hass.config.components:
        return []
    end = dt_util.utcnow()
    series = await _series(hass, entity_ids, end - timedelta(minutes=minutes), end)
    return chart_points(series, end.timestamp(), minutes)


async def chart_for_period(hass: HomeAssistant, own: dict[str, str | None], old: dict[str, str | None],
                           start: datetime, end: datetime) -> tuple[list[dict], int]:
    """Chart points for any period: our sensors, and boiler_test's from before ours existed."""
    minutes = max(1, int((end - start).total_seconds() // 60))
    step = chart_step(minutes)
    minutes = -(-minutes // step) * step
    if "recorder" not in hass.config.components:
        return [], step
    start = end - timedelta(minutes=minutes)
    ours, theirs = await _series(hass, own, start, end), await _series(hass, old, start, end)
    series = {}
    for key in CHART_KEYS:
        mine = ours.get(key, [])
        cut = mine[0][0] if mine else float("inf")
        series[key] = [p for p in theirs.get(key, []) if p[0] < cut] + mine
    return chart_points(series, end.timestamp(), minutes, step), step
