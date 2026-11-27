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

from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers.dispatcher import async_dispatcher_send
from homeassistant.helpers.event import async_track_time_interval
from homeassistant.util import dt as dt_util

from . import ebusd
from .codes import is_burning, lookup, phase_of
from .const import (
    BOILER_TEST_CONTROL,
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
from .store import BoilerStore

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
        self._lock = asyncio.Lock()
        self.snapshot = Snapshot()
        self.last_command: Command | None = None
        self.last_sent_at: float | None = None
        self.last_ok_at: float | None = None
        self._detector = StartDetector()
        self._last_fast: float | None = None
        self._day = None
        self._minutes: dict[str, float] = {}
        self._day_starts: list = []
        self._fan_at_day_start: int | None = None
        self.gap_since: float | None = None
        # The Now chart: one point a minute for the last 24 h.
        self.chart: deque[dict] = deque(maxlen=1440)
        # Filled in by the integration: room temperatures for adaptive flow,
        # the outdoor average, and the decision log.
        self.rooms: Callable[[], dict[str, tuple[float | None, float | None]]] = lambda: {}
        self.outdoor: Callable[[], float | None] = lambda: None
        self.on_flow_change: Callable[[Command | None, Command, list], None] | None = None

    # -- control ---------------------------------------------------------

    @property
    def enabled(self) -> bool:
        return self.store.enabled

    def linked(self) -> bool:
        return bool(self.store.links)

    def state(self, now: float | None = None) -> ControlState:
        return control_state(self.enabled, self.last_ok_at, time.time() if now is None else now)

    async def async_start(self, now: float | None = None) -> None:
        now = time.time() if now is None else now
        enabled = enabled_on_start(self.store.settings.restart, self.store.enabled)
        if enabled != self.store.enabled:
            self.store.enabled = enabled
            await self.store.async_save()
        if self._timers:
            for every, tick in ((FAST_POLL, self.async_fast_tick), (MINUTE_POLL, self.async_minute_tick),
                                (SLOW_POLL, self.async_slow_tick)):
                self._unsubs.append(async_track_time_interval(
                    self.hass, lambda _now, tick=tick: self.hass.async_create_task(tick()), timedelta(seconds=every)))
        await self.async_minute_tick(now)
        await self.async_slow_tick(now)

    async def async_stop(self) -> None:
        for unsub in self._unsubs:
            unsub()
        self._unsubs.clear()

    async def async_set_enabled(self, on: bool, now: float | None = None) -> None:
        now = time.time() if now is None else now
        if on:
            other = self.hass.states.get(BOILER_TEST_CONTROL)
            if other is not None and other.state == "on":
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
        async_dispatcher_send(self.hass, SIGNAL_UPDATE)

    def resolved(self, now: float) -> list:
        return self.requests.resolve(now, self.store.settings.adaptive, self.outdoor(), self.rooms())

    def _command(self, now: float) -> Command:
        return choose(self.resolved(now), self.store.settings, self.linked())

    async def async_request_changed(self, now: float | None = None, request_ended: bool = False) -> None:
        now = time.time() if now is None else now
        if not self.enabled:
            return
        command = self._command(now)
        if should_send(command, self.last_command, now, self.last_sent_at, request_ended):
            await self._send(command, now)
            async_dispatcher_send(self.hass, SIGNAL_UPDATE)

    async def _send(self, command: Command, now: float) -> None:
        try:
            ok = await self.client.send(command)
        except (OSError, TimeoutError) as err:
            _LOGGER.debug("SetModeOverride not sent: %s", err)
            ok = False
        if not ok:
            return
        previous = self.last_command
        self.last_command, self.last_sent_at, self.last_ok_at = command, now, now
        if self.on_flow_change and (previous is None or round(previous.flow) != round(command.flow)
                                    or previous.disable_hc != command.disable_hc):
            self.on_flow_change(previous, command, self.resolved(now))

    # -- ticks -----------------------------------------------------------

    async def _read(self, names, max_age: int) -> dict[str, str]:
        try:
            return await self.client.read_many(names, max_age=max_age)
        except (OSError, TimeoutError) as err:
            return {name: f"ERR: {err}" for name in names}

    def _mark(self, replies: dict[str, str]) -> None:
        for name, reply in replies.items():
            if reply.startswith("ERR"):
                self.snapshot.stale.add(name)
            else:
                self.snapshot.stale.discard(name)

    async def async_fast_tick(self, now: float | None = None) -> None:
        now = time.time() if now is None else now
        async with self._lock:
            r = await self._read(READS_FAST, max_age=FAST_POLL // 2)
            self._mark(r)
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
            self._day, self._minutes, self._day_starts = today, {}, []
            self._fan_at_day_start = s.fan_starts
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
            self.chart.append({"t": now, "flow": s.flow, "ret": s.ret, "set": asked, "mod": s.modulation,
                               "status": s.status, "phase": phase_of(s.status)})
        start = self._detector.feed(Sample(now, s.status, s.modulation, s.flow, asked))
        if start is not None:
            self._day_starts.append(start)
            self.store.add_start(start, now)
            self.store.schedule_save()

    def _fan_today(self) -> int | None:
        if self.snapshot.fan_starts is None or self._fan_at_day_start is None:
            return None
        return self.snapshot.fan_starts - self._fan_at_day_start

    def today(self) -> Day:
        return summarise_day(self._day_starts, self._minutes, self._fan_today(), self._day or date.today())

    def _close_day(self) -> None:
        self.store.put_day(self.today(), today=self._day + timedelta(days=1))
        self.store.schedule_save()

    async def async_minute_tick(self, now: float | None = None) -> None:
        now = time.time() if now is None else now
        async with self._lock:
            r = await self._read(READS_MINUTE, max_age=MINUTE_POLL - 10)
            self._mark(r)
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
        async with self._lock:
            r = await self._read(READS_SLOW, max_age=SLOW_POLL)
            self._mark(r)
            self.snapshot.heating_hours = ebusd.number(r["HcHours"])
            self.snapshot.fan_hours = ebusd.number(r["FanHours"])

    # -- diagnostics -----------------------------------------------------

    def problems(self, now: float | None = None) -> list[Problem]:
        now = time.time() if now is None else now
        s = self.snapshot
        asked = self.last_command.flow if self.enabled and self.last_command else s.setpoint_d05
        gap = asked - s.flow if asked is not None and s.flow is not None else None
        since_ok = (now - self.last_ok_at) / 60 if self.last_ok_at is not None else None
        return evaluate(
            now, lookup(s.fault) if s.fault else None, self.gap_since, gap, s.pressure,
            self.state(now), since_ok, self.today() if self._day else None,
        )
