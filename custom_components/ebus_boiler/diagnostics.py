"""The Diagnostics section: what is wrong, how bad, in plain words.

Each problem key is also a problem binary sensor, so the keys are permanent.
Pure: no Home Assistant.
"""

from __future__ import annotations

from dataclasses import dataclass

from .codes import Code
from .const import (
    BOILER_REVERTS_AFTER,
    FALLING_BACK_AFTER,
    GAP_C,
    GAP_CRIT_MIN,
    GAP_WARN_MIN,
    HOT_WATER_SHARE_INFO,
    MINIMUM_SHARE_INFO,
    PRESSURE_LOW,
)
from .control import ControlState
from .stats import Day

PROBLEM_KEYS = ("fault", "flow_gap", "pressure_low", "ebusd", "below_minimum", "hot_water_share")
_ORDER = {"critical": 0, "warning": 1, "info": 2}


@dataclass(frozen=True)
class Problem:
    key: str
    severity: str
    title: str
    detail: str


def evaluate(
    now: float,
    fault: Code | None,
    gap_since: float | None,
    gap: float | None,
    pressure: float | None,
    control: ControlState,
    minutes_since_ok: float | None,
    today: Day | None,
    minutes_since_read: float | None = None,
) -> list[Problem]:
    """`gap` is asked − delivered flow, and `gap_since` when it last rose above the limit while burning."""
    problems: list[Problem] = []

    if fault is not None:
        problems.append(Problem("fault", "critical", f"{fault.code} · {fault.label}", fault.action or fault.explain))

    if gap is not None and gap > GAP_C and gap_since is not None:
        minutes = int((now - gap_since) // 60)
        if minutes >= GAP_WARN_MIN:
            critical = minutes > GAP_CRIT_MIN
            problems.append(Problem(
                "flow_gap",
                "critical" if critical else "warning",
                f"Flow gap above {GAP_C:.0f} °C for {minutes} min",
                f"The boiler is delivering {gap:.1f} °C less than asked. "
                + ("That has lasted over an hour: check that some loops or radiators are open and the burner is running."
                   if critical else
                   f"Normal in a cold-morning warm-up; becomes Critical if it lasts over {GAP_CRIT_MIN} min."),
            ))

    if pressure is not None and pressure < PRESSURE_LOW:
        problems.append(Problem(
            "pressure_low", "warning", f"Water pressure low: {pressure:.1f} bar",
            f"Below {PRESSURE_LOW} bar. Top up to 1.0–1.4 bar with the filling tap; "
            "the boiler stops at about 0.5 bar (F.22).",
        ))

    if control == "falling_back":
        minutes = int(minutes_since_ok) if minutes_since_ok is not None else None
        left = BOILER_REVERTS_AFTER // 60 - (minutes or 0)
        detail = "ebusd is not answering. " + (
            f"The boiler returns to its own settings in about {left} min."
            if minutes is not None and left > 0
            else "The boiler is on its own settings until ebusd answers again."
        )
        problems.append(Problem("ebusd", "warning",
                                f"No command for {minutes} min" if minutes is not None else "No command sent yet",
                                detail))

    elif minutes_since_read is not None and minutes_since_read >= FALLING_BACK_AFTER / 60:
        # Control off (or still sending): no readings is a problem of its own.
        minutes = int(minutes_since_read)
        problems.append(Problem("ebusd", "warning", f"ebusd not answering for {minutes} min",
                                "No readings from the boiler. Check that the ebusd add-on is running "
                                "and its adapter is connected."))

    if today is not None:
        if today.at_minimum_share is not None and today.at_minimum_share >= MINIMUM_SHARE_INFO:
            problems.append(Problem(
                "below_minimum", "info",
                f"Heat demand below boiler minimum {round(today.at_minimum_share * 100)} % of the time",
                "The boiler cannot burn below about 6.6 kW, so when the house needs less it burns in bursts. "
                "Longer anti-cycling (d.02), a slightly higher flow or more loops open at once reduce starts.",
            ))
        total = today.starts_heating + today.starts_hot_water
        if total and today.starts_hot_water / total > HOT_WATER_SHARE_INFO:
            problems.append(Problem(
                "hot_water_share", "info",
                f"Hot water burns are {round(today.starts_hot_water / total * 100)} % of starts today",
                f"{today.starts_hot_water} of {total} starts were hot taps (S.14). "
                "They are not short cycling and are left out of the heating statistics.",
            ))

    return sorted(problems, key=lambda p: _ORDER[p.severity])
