"""Burner starts, burns and the daily numbers the History tab shows.

Starts are detected from 10 s status samples: entering an igniting or
burner-on code is a start, its family says heating or hot water. The boiler's
fan-starts counter is only a cross-check, because it cannot place a start in
time. Pure: no Home Assistant.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date
from statistics import mean, median
from typing import Literal

from .codes import normalise

Kind = Literal["heating", "hot_water"]

# Igniting or burning, by family. Tank codes (S.2x) are hot water on a combi.
_IGNITING = {"S.03": "heating", "S.13": "hot_water", "S.23": "hot_water"}
_BURNING = {"S.04": "heating", "S.46": "heating", "S.58": "heating", "S.14": "hot_water", "S.24": "hot_water"}


@dataclass(frozen=True)
class Sample:
    t: float
    status: str
    modulation: float | None
    flow: float | None
    setpoint: float | None


@dataclass(frozen=True)
class Start:
    t: float
    end: float
    kind: Kind
    duration_s: float
    max_modulation: float | None
    flow_at_start: float | None
    setpoint: float | None


@dataclass(frozen=True)
class Day:
    date: str
    starts_heating: int
    starts_hot_water: int
    starts_unclassified: int
    burn_min_heating: float
    burn_min_hot_water: float
    duty_heating: float
    at_minimum_share: float | None
    burner_pct_while_burning: float | None
    median_burn_min: float | None
    median_pause_min: float | None
    fan_starts: int | None
    approximate: bool = False
    source: Literal["module", "boiler_test", "statistics"] = "module"


class StartDetector:
    """Feed samples in time order; a Start comes back when its burn ends."""

    def __init__(self) -> None:
        self._kind: Kind | None = None
        self._t = 0.0
        self._burning_since: float | None = None
        self._max_modulation: float | None = None
        self._flow: float | None = None
        self._setpoint: float | None = None

    def _begin(self, sample: Sample, kind: Kind) -> None:
        self._kind = kind
        self._t = sample.t
        self._burning_since = None
        self._max_modulation = None
        self._flow = sample.flow
        self._setpoint = sample.setpoint

    def _finish(self, at: float) -> Start:
        duration = at - self._burning_since if self._burning_since is not None else 0.0
        start = Start(self._t, at, self._kind, duration, self._max_modulation, self._flow, self._setpoint)
        self._kind = None
        return start

    def ongoing(self, now: float) -> Start | None:
        """The burn under way, as a provisional Start, or None."""
        if self._kind is None:
            return None
        return Start(self._t, now, self._kind, now - self._burning_since if self._burning_since is not None else 0.0,
                     self._max_modulation, self._flow, self._setpoint)

    def feed(self, sample: Sample) -> Start | None:
        code = normalise(sample.status)
        kind = _BURNING.get(code) or _IGNITING.get(code)
        finished = None
        if self._kind is not None and kind != self._kind:
            finished = self._finish(sample.t)
        if kind is not None and self._kind is None:
            self._begin(sample, kind)
        if kind is not None and code in _BURNING:
            if self._burning_since is None:
                self._burning_since = sample.t
            if sample.modulation is not None:
                self._max_modulation = max(self._max_modulation or 0, sample.modulation)
        return finished


def summarise_day(
    starts: list[Start],
    samples_minutes_burning: dict[str, float],
    fan_starts: int | None,
    day: date,
) -> Day:
    """One day's record.

    `samples_minutes_burning`: minutes burning for "heating" and "hot_water",
    heating minutes at or below the minimum modulation ("at_minimum"), and the
    sum of modulation × minutes over all burning time ("modulation_minutes").
    """
    heating = sorted((s for s in starts if s.kind == "heating"), key=lambda s: s.t)
    hot = [s for s in starts if s.kind == "hot_water"]
    burn_heating = samples_minutes_burning.get("heating", 0.0)
    burn_hot = samples_minutes_burning.get("hot_water", 0.0)
    burning = burn_heating + burn_hot
    pauses = [(b.t - a.end) / 60 for a, b in zip(heating, heating[1:]) if b.t >= a.end]
    detected = len(starts)
    return Day(
        date=day.isoformat(),
        starts_heating=len(heating),
        starts_hot_water=len(hot),
        starts_unclassified=max(0, fan_starts - detected) if fan_starts is not None else 0,
        burn_min_heating=burn_heating,
        burn_min_hot_water=burn_hot,
        duty_heating=burn_heating / 1440,
        at_minimum_share=samples_minutes_burning.get("at_minimum", 0.0) / burn_heating if burn_heating else None,
        burner_pct_while_burning=samples_minutes_burning.get("modulation_minutes", 0.0) / burning if burning else None,
        median_burn_min=median(s.duration_s / 60 for s in heating) if heating else None,
        median_pause_min=median(pauses) if pauses else None,
        fan_starts=fan_starts,
    )


def _avg(values: list[float | None]) -> float | None:
    present = [v for v in values if v is not None]
    return mean(present) if present else None


def kpis(days: list[Day]) -> dict[str, float | None]:
    return {
        "heating_starts_per_day": _avg([d.starts_heating for d in days]),
        "median_heating_burn": _avg([d.median_burn_min for d in days]),
        "heating_duty": _avg([d.duty_heating for d in days]),
        "median_pause": _avg([d.median_pause_min for d in days]),
        "hot_water_starts_per_day": _avg([d.starts_hot_water for d in days]),
        "burner_pct_while_burning": _avg([d.burner_pct_while_burning for d in days]),
        "at_minimum_share": _avg([d.at_minimum_share for d in days]),
    }


def burn_histogram(starts: list[Start]) -> dict[str, float]:
    heating = [s.duration_s / 60 for s in starts if s.kind == "heating"]
    buckets = {"under_5": 0, "5_15": 0, "over_15": 0}
    for minutes in heating:
        buckets["under_5" if minutes < 5 else "5_15" if minutes <= 15 else "over_15"] += 1
    total = len(heating)
    return {k: (v / total if total else 0.0) for k, v in buckets.items()}
