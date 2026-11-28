"""Everything the boiler module must remember across restarts.

Settings and the control switch are saved at once: a person pressed Save, or
turned control on, and a power cut a second later must not undo it. History
(starts, days, the log) is saved with a short delay, because it changes every
few seconds and losing ten seconds of it costs nothing.
"""

from __future__ import annotations

from dataclasses import asdict, dataclass, fields
from datetime import date, timedelta
from typing import Any

from homeassistant.core import HomeAssistant
from homeassistant.helpers.storage import Store

from .const import DAYS_KEEP, STARTS_KEEP_DAYS, STORE_KEY, STORE_VERSION
from .control import Adaptive, AdaptiveStep, Settings
from .stats import Day, Start

LOG_KEEP = 500
HISTORY_SAVE_DELAY = 10


@dataclass(frozen=True)
class Link:
    entry_id: str
    version: str


@dataclass(frozen=True)
class LogEntry:
    t: float
    what: str
    why: str
    source: str


def _known(cls: type, data: dict[str, Any]) -> dict[str, Any]:
    names = {f.name for f in fields(cls)}
    return {k: v for k, v in (data or {}).items() if k in names}


def _settings(data: dict[str, Any]) -> Settings:
    known = _known(Settings, data)
    known["adaptive"] = Adaptive(**_known(Adaptive, known.get("adaptive") or {}))
    return Settings(**known)


class BoilerStore:
    def __init__(self, hass: HomeAssistant) -> None:
        self._store: Store[dict[str, Any]] = Store(hass, STORE_VERSION, STORE_KEY)
        self.settings = Settings()
        self.enabled = False
        self.links: dict[str, Link] = {}
        self.takeover_at: float | None = None
        self.backfilled = False
        self.starts: list[Start] = []
        self.days: dict[str, Day] = {}
        self.steps: dict[str, AdaptiveStep] = {}
        self.requests: list[dict] = []  # live heat requests, so a restart forgets nobody
        self.log: list[LogEntry] = []
        self.day_state: dict | None = None  # today, in progress: survives a restart

    async def async_load(self) -> None:
        data = await self._store.async_load() or {}
        self.settings = _settings(data.get("settings") or {})
        self.enabled = bool(data.get("enabled", False))
        self.links = {d: Link(**_known(Link, v)) for d, v in (data.get("links") or {}).items()}
        self.takeover_at = data.get("takeover_at")
        self.backfilled = bool(data.get("backfilled", False))
        self.starts = [Start(**_known(Start, s)) for s in data.get("starts") or []]
        self.days = {k: Day(**_known(Day, v)) for k, v in (data.get("days") or {}).items()}
        self.steps = {k: AdaptiveStep(**_known(AdaptiveStep, v)) for k, v in (data.get("steps") or {}).items()}
        self.requests = list(data.get("requests") or [])
        self.log = [LogEntry(**_known(LogEntry, e)) for e in data.get("log") or []]
        self.day_state = data.get("day_state")

    def _data(self) -> dict[str, Any]:
        return {
            "settings": asdict(self.settings),
            "enabled": self.enabled,
            "links": {d: asdict(link) for d, link in self.links.items()},
            "takeover_at": self.takeover_at,
            "backfilled": self.backfilled,
            "starts": [asdict(s) for s in self.starts],
            "days": {k: asdict(v) for k, v in sorted(self.days.items())},
            "steps": {k: asdict(v) for k, v in self.steps.items()},
            "requests": self.requests,
            "log": [asdict(e) for e in self.log],
            "day_state": self.day_state,
        }

    async def async_save(self) -> None:
        await self._store.async_save(self._data())

    def schedule_save(self) -> None:
        self._store.async_delay_save(self._data, HISTORY_SAVE_DELAY)

    def add_start(self, start: Start, now: float) -> None:
        self.starts.append(start)
        cutoff = now - STARTS_KEEP_DAYS * 86400
        self.starts = [s for s in self.starts if s.t >= cutoff]

    def put_day(self, day: Day, today: date) -> None:
        self.days[day.date] = day
        cutoff = (today - timedelta(days=DAYS_KEEP)).isoformat()
        self.days = {k: v for k, v in sorted(self.days.items()) if k >= cutoff}

    def add_log(self, entry: LogEntry) -> None:
        self.log.append(entry)
        del self.log[:-LOG_KEEP]

    def mark_takeover(self, now: float) -> None:
        if self.takeover_at is None:
            self.takeover_at = now
