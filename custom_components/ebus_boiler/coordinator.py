"""Reading the boiler and keeping it commanded.

Three loops: every 10 s the values that place a burner start in time, every
60 s the rest and the setpoint, every 10 min the slow counters. Each tick is a
method that takes `now`, so the timers and the tests drive the same code.
"""

from __future__ import annotations

import asyncio
from collections import deque
import logging
import time
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta

from homeassistant.core import Event, HomeAssistant, callback
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers.dispatcher import async_dispatcher_send
from homeassistant.helpers.event import (
    async_call_later,
    async_track_state_change_event,
    async_track_time_interval,
)
from homeassistant.util import dt as dt_util

from . import ebusd
from .codes import is_burning, lookup, phase_of
from .const import (
    BOILER_TEST_CONTROL,
    DOMAIN,
    MIN_SEND_GAP,
    FAST_POLL,
    GAP_C,
    MIN_MODULATION,
    MINUTE_POLL,
    SEND_INTERVAL,
    SIGNAL_UPDATE,
    SLOW_POLL,
)
from .control import Command, ControlState, choose, control_state, enabled_on_start, should_send
from .diagnostics import Problem, evaluate
from .requests import Requests
from .stats import Day, Sample, StartDetector, summarise_day
from .store import BoilerStore, LogEntry

SEND_TRIES = 3  # a write ebusd did not take is tried again, this many times in all
SEND_RETRY_S = 5
TICK_TIMEOUT = 45  # a tick that takes longer is abandoned; the next one starts fresh
REPAIR_GAP = 300  # at most one ebusd config reload every 5 min

_LOGGER = logging.getLogger(__name__)

# Field names verified on this boiler's ebusd (2026-11-27). Left out because
# they do not read sanely here: HcStarts (always 0), HwcStarts (steps of 100),
# HwcHours, ExternalFlowTempDesired (d.09) and the d.02/d.01/d.71/d.14/d.17
# settings ("invalid position in decode").
READS_FAST = ("Statenumber", "Flame", "ModulationDesired", "FlowTemp", "ReturnTemp")
READS_MINUTE = (
    "WaterPressure",
    "PumpPower",
    "FlowTempDesired",  # d.05, the flow target the boiler is using
    "RemainingBoilerblocktime",  # d.67, anti-cycling minutes left
    "Status01",
    "Currenterror",
    "FanStarts",  # every ignition; the daily cross-check for detected starts
)
READS_SLOW = ("HcHours", "FanHours")


@dataclass
class Snapshot:
    status: str | None = None
    flame: bool | None = None
    modulation: float | None = None
    flow: float | None = None
    ret: float | None = None
    pressure: float | None = None
    pump: float | None = None
    setpoint_d05: float | None = None
    anti_cycling_left: float | None = None
    pump_state: str | None = None
    fault: str | None = None
    fan_starts: int | None = None
    heating_hours: float | None = None
    fan_hours: float | None = None
    stale: set[str] = field(default_factory=set)


def _local_date(now: float) -> date:
    return dt_util.as_local(datetime.fromtimestamp(now, dt_util.UTC)).date()


class BoilerCoordinator:
    def __init__(
        self,
        hass: HomeAssistant,
        client: ebusd.EbusdClient,
        store: BoilerStore,
        requests: Requests,
        timers: bool = True,
    ) -> None:
        self.hass = hass
        self.client = client
        self.store = store
        self.requests = requests
        self._timers = timers
        self._unsubs: list[Callable[[], None]] = []
        # One lock per kind of tick: a slow tick is never queued behind (and the
        # 60 s resend is never dropped because of) a fast one.
        self._locks = {"fast": asyncio.Lock(), "minute": asyncio.Lock(), "slow": asyncio.Lock()}
        self._send_lock = asyncio.Lock()  # one command on the bus at a time, in order
        self._deferred: Callable[[], None] | None = None
        self._running: set[asyncio.Task] = set()  # ticks in progress, cancelled on unload
        self._stopped = False
        self.started_at: float | None = None
        self.last_read_ok_at: float | None = None  # any reading at all, control on or off
        self.snapshot = Snapshot()
        self.last_command: Command | None = None
        self.last_sent_at: float | None = None
        self.last_ok_at: float | None = None
        self.repaired_at: float | None = None
        self._detector = StartDetector()
        self._last_fast: float | None = None
        self._day = None
        self._minutes: dict[str, float] = {}
        self._day_starts: list = []
        self._fan_at_day_start: int | None = None
        self.gap_since: float | None = None
        # The Now chart: one point a minute for the last 24 h.
        self.chart: deque[dict] = deque(maxlen=1440)
        # Filled in by the integration: the decision log.
        self.on_flow_change: Callable[[Command | None, Command, list], None] | None = None
        self.on_note: Callable[[str, str], None] | None = None

    # -- control ---------------------------------------------------------

    @property
    def enabled(self) -> bool:
        return self.store.enabled

    def linked(self) -> bool:
        return bool(self.store.links)

    def state(self, now: float | None = None) -> ControlState:
        return control_state(self.enabled, self.last_ok_at, dt_util.utcnow().timestamp() if now is None else now)

    async def async_start(self, now: float | None = None) -> None:
        now = dt_util.utcnow().timestamp() if now is None else now
        self.started_at = now
        task = asyncio.current_task()
        self._running.add(task)
        try:
            await self._start(now)
        finally:
            self._running.discard(task)

    async def _start(self, now: float) -> None:
        started = f"{DOMAIN}_restart_rule_applied"
        if not self.hass.data.get(started):
            # Once per Home Assistant run: a reload of the integration is not a restart.
            self.hass.data[started] = True
            enabled = enabled_on_start(self.store.settings.restart, self.store.enabled)
            if enabled != self.store.enabled:
                self.store.enabled = enabled
                await self.store.async_save()
        if self.store.enabled and self._boiler_test_controls():
            self.store.enabled = False
            await self.store.async_save()
            self._note("Control stays off", "boiler_test is controlling the boiler; only one integration may send")
        if self._timers:
            for every, tick in ((FAST_POLL, self.async_fast_tick), (MINUTE_POLL, self.async_minute_tick),
                                (SLOW_POLL, self.async_slow_tick)):
                async def run(when, tick=tick) -> None:
                    await self._run(tick, when.timestamp())

                self._unsubs.append(async_track_time_interval(self.hass, run, timedelta(seconds=every)))
            self._unsubs.append(async_track_state_change_event(self.hass, [BOILER_TEST_CONTROL], self._boiler_test_changed))
        await self.async_minute_tick(now)
        await self.async_slow_tick(now)

    async def _run(self, tick, now: float) -> None:
        """A timer's tick, tracked so that unloading can cancel it mid-way."""
        if self._stopped:
            return
        task = asyncio.current_task()
        self._running.add(task)
        try:
            await tick(now)
        finally:
            self._running.discard(task)

    async def async_stop(self) -> None:
        self._stopped = True  # nothing is read or sent from here on
        for unsub in self._unsubs:
            unsub()
        self._unsubs.clear()
        if self._deferred:
            self._deferred()
            self._deferred = None
        running = [t for t in self._running if t is not asyncio.current_task()]
        for task in running:
            task.cancel()
        if running:
            await asyncio.gather(*running, return_exceptions=True)

    def _boiler_test_controls(self) -> bool:
        other = self.hass.states.get(BOILER_TEST_CONTROL)
        return other is not None and other.state == "on"

    def _note(self, what: str, why: str) -> None:
        if self.on_note:
            self.on_note(what, why)
        else:
            self.store.add_log(LogEntry(dt_util.utcnow().timestamp(), what, why, "Boiler"))

    @callback
    def _boiler_test_changed(self, event: Event) -> None:
        new = event.data.get("new_state")
        if self.enabled and new is not None and new.state == "on":
            self.store.enabled = False
            self._note("Control turned off", "boiler_test started controlling the boiler; two integrations must never both send")
            self.hass.async_create_task(self.store.async_save())
            async_dispatcher_send(self.hass, SIGNAL_UPDATE)

    async def async_set_enabled(self, on: bool, now: float | None = None) -> None:
        now = dt_util.utcnow().timestamp() if now is None else now
        if on:
            if self._boiler_test_controls():
                raise HomeAssistantError(
                    "boiler_test is still controlling the boiler. Turn its Control active switch off first, "
                    "so only one integration sends the setpoint."
                )
        self.store.enabled = on
        if on:
            self.store.mark_takeover(now)
        await self.store.async_save()
        if on:
            await self._send(self._command(now), now)
        else:
            if self.last_command is not None:
                # Release space heating at once: a last override with heating off would
                # otherwise hold for the ~15 min the boiler keeps it.
                s = self.store.settings
                await self._send(Command(s.flow_unlinked, s.hot_water, False), now, force=True, log=False)
            self._note("Control turned off", "The boiler goes back to its own settings; space heating was released at once.")
        async_dispatcher_send(self.hass, SIGNAL_UPDATE)

    def outdoor(self, now: float | None = None) -> float | None:
        """The outdoor average the requests last brought (None when unknown), as the weather curve uses it."""
        return self.requests.outdoor(dt_util.utcnow().timestamp() if now is None else now)

    def resolved(self, now: float) -> list:
        resolved = self.requests.resolve(now, self.store.settings.adaptive)
        self._keep_requests()
        return resolved

    def _keep_requests(self) -> None:
        """Adaptive steps, and which requests are live, reach the disk as they change: a power cut
        never unloads, and a request kept after it expired would be held again at every restart."""
        changed = False
        if self.requests.steps != self.store.steps:
            self.store.steps = dict(self.requests.steps)
            changed = True
        live = {r["source"] for r in self.requests.dump()}
        if live != {r.get("source") for r in self.store.requests}:
            self.store.requests = self.requests.dump()
            changed = True
        if changed:
            self.store.schedule_save()

    def _command(self, now: float) -> Command:
        return choose(self.resolved(now), self.store.settings, self.linked())

    async def async_request_changed(self, now: float | None = None, request_ended: bool = False) -> None:
        now = dt_util.utcnow().timestamp() if now is None else now
        if self._stopped or not self.enabled:
            return
        command = self._command(now)
        if should_send(command, self.last_command, now, self.last_sent_at, request_ended):
            await self._send(command, now)
            async_dispatcher_send(self.hass, SIGNAL_UPDATE)
            return
        # A change inside the 15 s gap: send it when the gap ends, not a minute later.
        gap_end = (self.last_sent_at or now) + MIN_SEND_GAP
        if self._timers and not self._deferred and should_send(command, self.last_command, gap_end,
                                                                self.last_sent_at, request_ended):
            @callback
            def later(_now) -> None:
                self._deferred = None
                self.hass.async_create_task(self.async_request_changed(request_ended=request_ended))

            self._deferred = async_call_later(self.hass, max(gap_end - now, 0.5), later)

    async def _send(self, command: Command, now: float, force: bool = False, log: bool = True) -> None:
        if self._stopped or (not force and not self.enabled):
            return
        async with self._send_lock:
            ok = False
            for attempt in range(SEND_TRIES):
                if attempt:
                    # A busy or weak link to the adapter misses a write now and then; the
                    # next try a few seconds later usually goes through.
                    await asyncio.sleep(SEND_RETRY_S)
                    if self._stopped:
                        return
                try:
                    ok = await self.client.send(command)
                except (OSError, TimeoutError, ValueError) as err:
                    _LOGGER.debug("SetModeOverride not sent: %s", err)
                    ok = False
                if ok:
                    break
        if not ok:
            return
        previous = self.last_command
        self.last_command, self.last_sent_at, self.last_ok_at = command, now, now
        if log and self.on_flow_change and (previous is None or round(previous.flow) != round(command.flow)
                                    or previous.disable_hc != command.disable_hc):
            self.on_flow_change(previous, command, self.resolved(now))

    # -- ticks -----------------------------------------------------------

    async def _read(self, names, max_age: int) -> dict[str, str]:
        try:
            return await self.client.read_many(names, max_age=max_age)
        except (OSError, TimeoutError) as err:
            return {name: f"ERR: {err}" for name in names}

    async def _repair(self, now: float) -> None:
        """ebusd answers but knows none of the boiler's messages: its file was not loaded
        (rejected after a power cut, or the boiler was slow to answer the scan). Ask ebusd
        to reload and rescan, at most once every REPAIR_GAP."""
        if self.repaired_at is not None and now - self.repaired_at < REPAIR_GAP:
            return
        self.repaired_at = now
        try:
            if await self.client.boiler_loaded():
                return
            ok = await self.client.repair()
        except (OSError, TimeoutError) as err:
            _LOGGER.warning("Could not ask ebusd to reload its config: %s", err)
            return
        _LOGGER.warning("ebusd had not loaded the boiler's messages; reload %s", "worked" if ok else "did not help yet")
        self._note("ebusd config reloaded" if ok else "ebusd config reload tried",
                   "ebusd had not loaded the boiler's messages (usually after a power cut); it was asked to "
                   + ("reload them, and readings are back" if ok else "reload them; trying again in 5 min"))

    def _mark(self, replies: dict[str, str], now: float | None = None) -> None:
        for name, reply in replies.items():
            if reply.startswith("ERR"):
                self.snapshot.stale.add(name)
            else:
                self.snapshot.stale.discard(name)
                if now is not None:
                    self.last_read_ok_at = now

    async def async_fast_tick(self, now: float | None = None) -> None:
        now = dt_util.utcnow().timestamp() if now is None else now
        lock = self._locks["fast"]
        if lock.locked():
            return  # the previous tick is still talking to ebusd; never queue behind it
        async with lock, asyncio.timeout(TICK_TIMEOUT):
            r = await self._read(READS_FAST, max_age=FAST_POLL // 2)
            if all("element not found" in r[n] for n in ("Statenumber", "FlowTemp")):
                await self._repair(now)
            self._mark(r, now)
            s = self.snapshot
            s.status = ebusd.status(r["Statenumber"])
            s.flame = ebusd.flame(r["Flame"])
            s.modulation = ebusd.number(r["ModulationDesired"])
            s.flow = ebusd.number(r["FlowTemp"])
            s.ret = ebusd.number(r["ReturnTemp"])
            self._account(now)
        async_dispatcher_send(self.hass, SIGNAL_UPDATE)

    def _account(self, now: float) -> None:
        s = self.snapshot
        today = _local_date(now)
        if self._day is not None and today != self._day:
            self._close_day()
        if self._day is None or today != self._day:
            self._open_day(today, s.fan_starts, now)
        if s.status is None:
            self._last_fast = now
            return
        dt = min(now - self._last_fast, 3 * FAST_POLL) / 60 if self._last_fast is not None else 0.0
        self._last_fast = now
        if is_burning(s.status) and dt:
            kind = "hot_water" if phase_of(s.status) == "hot_water" else "heating"
            self._minutes[kind] = self._minutes.get(kind, 0.0) + dt
            mod = s.modulation or 0.0
            self._minutes["modulation_minutes"] = self._minutes.get("modulation_minutes", 0.0) + mod * dt
            if kind == "heating" and mod <= MIN_MODULATION:
                self._minutes["at_minimum"] = self._minutes.get("at_minimum", 0.0) + dt
        asked = self.last_command.flow if self.enabled and self.last_command else s.setpoint_d05
        heating_burn = is_burning(s.status) and phase_of(s.status) == "heating"
        if heating_burn and asked is not None and s.flow is not None and asked - s.flow > GAP_C:
            self.gap_since = self.gap_since or now
        else:
            self.gap_since = None
        if not self.chart or now - self.chart[-1]["t"] >= 60:
            fsup, fret = self._floor()
            self.chart.append({"t": now, "flow": s.flow, "ret": s.ret, "set": asked, "mod": s.modulation, "fsup": fsup, "fret": fret,
                               "status": s.status, "phase": phase_of(s.status)})
        start = self._detector.feed(Sample(now, s.status, s.modulation, s.flow, asked))
        if start is not None:
            self._day_starts.append(start)
            self.store.add_start(start, now)
        self._keep_day()

    def _floor(self) -> tuple[float | None, float | None]:
        """Underfloor heating's manifold supply and return, while it is linked (contract: read by unique id)."""
        link = self.store.links.get("underfloor_heating")
        if link is None:
            return None, None
        from homeassistant.helpers import entity_registry as er

        reg = er.async_get(self.hass)
        out = []
        for suffix in ("supply_temperature", "return_temperature"):
            entity_id = reg.async_get_entity_id("sensor", "underfloor_heating", f"{link.entry_id}_{suffix}")
            st = self.hass.states.get(entity_id) if entity_id else None
            try:
                out.append(float(st.state) if st is not None else None)
            except ValueError:
                out.append(None)
        return out[0], out[1]

    def _open_day(self, today: date, fan: int | None, now: float) -> None:
        """Start a day, or pick today back up after a restart from what the store kept."""
        saved = self.store.day_state or {}
        self._day = today
        if saved.get("date") == today.isoformat():
            self._minutes = dict(saved.get("minutes") or {})
            self._fan_at_day_start = saved.get("fan_at_day_start", fan)
            self._day_starts = [st for st in self.store.starts if _local_date(st.t) == today]
        else:
            self._minutes, self._day_starts, self._fan_at_day_start = {}, [], fan

    def _keep_day(self) -> None:
        self.store.day_state = {"date": self._day.isoformat(), "minutes": dict(self._minutes),
                                "fan_at_day_start": self._fan_at_day_start}
        self.store.schedule_save()

    def _fan_today(self) -> int | None:
        if self.snapshot.fan_starts is None or self._fan_at_day_start is None:
            return None
        return self.snapshot.fan_starts - self._fan_at_day_start

    def today(self) -> Day:
        starts = list(self._day_starts)
        ongoing = self._detector.ongoing(self._last_fast or 0)
        if ongoing is not None:
            starts.append(ongoing)  # a burn counts from its ignition, not only once it ends
        return summarise_day(starts, self._minutes, self._fan_today(), self._day or date.today())

    def _close_day(self) -> None:
        self.store.put_day(self.today(), today=self._day + timedelta(days=1))
        self.store.schedule_save()

    async def async_minute_tick(self, now: float | None = None) -> None:
        now = dt_util.utcnow().timestamp() if now is None else now
        lock = self._locks["minute"]
        if lock.locked():
            return  # the previous tick is still talking to ebusd; never queue behind it
        async with lock, asyncio.timeout(TICK_TIMEOUT):
            r = await self._read(READS_MINUTE, max_age=MINUTE_POLL - 10)
            self._mark(r, now)
            s = self.snapshot
            s.pressure = ebusd.number(r["WaterPressure"])
            s.pump = ebusd.number(r["PumpPower"])
            s.setpoint_d05 = ebusd.number(r["FlowTempDesired"])
            s.anti_cycling_left = ebusd.number(r["RemainingBoilerblocktime"])
            s.pump_state = ebusd.field(r["Status01"], 5)
            s.fault = ebusd.fault(r["Currenterror"])
            fan = ebusd.number(r["FanStarts"])
            s.fan_starts = int(fan) if fan is not None else None
            if self._fan_at_day_start is None:
                self._fan_at_day_start = s.fan_starts
            # The periodic resend. A send moments ago (a request change) counts.
            if self.enabled and (self.last_sent_at is None or now - self.last_sent_at >= SEND_INTERVAL - 5):
                await self._send(self._command(now), now)
        async_dispatcher_send(self.hass, SIGNAL_UPDATE)

    async def async_slow_tick(self, now: float | None = None) -> None:
        lock = self._locks["slow"]
        if lock.locked():
            return
        async with lock, asyncio.timeout(TICK_TIMEOUT):
            r = await self._read(READS_SLOW, max_age=SLOW_POLL)
            self._mark(r)
            self.snapshot.heating_hours = ebusd.number(r["HcHours"])
            self.snapshot.fan_hours = ebusd.number(r["FanHours"])

    # -- diagnostics -----------------------------------------------------

    def problems(self, now: float | None = None) -> list[Problem]:
        now = dt_util.utcnow().timestamp() if now is None else now
        s = self.snapshot
        asked = self.last_command.flow if self.enabled and self.last_command else s.setpoint_d05
        gap = asked - s.flow if asked is not None and s.flow is not None else None
        since_ok = (now - self.last_ok_at) / 60 if self.last_ok_at is not None else None
        heard = self.last_read_ok_at if self.last_read_ok_at is not None else self.started_at
        since_read = (now - heard) / 60 if heard is not None else None
        return evaluate(
            now, lookup(s.fault) if s.fault else None, self.gap_since, gap, s.pressure,
            self.state(now), since_ok, self.today() if self._day else None, since_read,
        )
