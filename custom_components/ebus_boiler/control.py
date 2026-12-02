"""What to send the boiler, and whether control is holding.

Pure: no Home Assistant, no I/O, no clock. The coordinator passes `now`.
"""

from __future__ import annotations

from dataclasses import dataclass, field, replace
from typing import Literal

from .const import (
    ADAPTIVE_DEFAULTS,
    DEFAULT_FLOW_HIGH,
    DEFAULT_FLOW_LOW,
    DEFAULT_FLOW_UNLINKED,
    DEFAULT_HOT_WATER,
    DEFAULT_RESTART,
    DEFAULT_SPACE_OFF_WHEN_IDLE,
    FALLING_BACK_AFTER,
    HOT_WATER_RANGE,
    HYSTERESIS,
    MIN_SEND_GAP,
    RESTART_ALWAYS_OFF,
    RESTART_ALWAYS_ON,
    WEATHER_CURVE,
)

ControlState = Literal["controlled", "own_settings", "falling_back"]


@dataclass(frozen=True)
class Adaptive:
    enabled: bool = ADAPTIVE_DEFAULTS["enabled"]
    base: float = ADAPTIVE_DEFAULTS["base"]
    step: float = ADAPTIVE_DEFAULTS["step"]
    too_slow: float = ADAPTIVE_DEFAULTS["too_slow"]
    wait_min: float = ADAPTIVE_DEFAULTS["wait_min"]
    ceiling: float = ADAPTIVE_DEFAULTS["ceiling"]
    back_within: float = ADAPTIVE_DEFAULTS["back_within"]
    weather_curve: bool = ADAPTIVE_DEFAULTS["weather_curve"]


@dataclass(frozen=True)
class Settings:
    flow_low: float = DEFAULT_FLOW_LOW
    flow_high: float = DEFAULT_FLOW_HIGH
    flow_unlinked: float = DEFAULT_FLOW_UNLINKED
    hot_water: float = DEFAULT_HOT_WATER
    heating_allowed: bool = True
    space_off_when_idle: bool = DEFAULT_SPACE_OFF_WHEN_IDLE
    restart: str = DEFAULT_RESTART
    flow_mode: str = "auto"  # auto: from who wants heat; manual: flow_manual whenever anything wants heat
    flow_manual: float = 40.0
    adaptive: Adaptive = field(default_factory=Adaptive)


@dataclass(frozen=True)
class Resolved:
    """A live request with its flow worked out: None means 'wants heat, sets no flow'."""

    source: str
    kind: str
    flow: float | None


@dataclass(frozen=True)
class Command:
    """What goes into SetModeOverride. The flow is rounded only in the payload."""

    flow: float
    hot_water: float
    disable_hc: bool


@dataclass(frozen=True)
class AdaptiveStep:
    level: int = 0
    changed_at: float = 0.0


def _clamp(value: float, low: float, high: float) -> float:
    return min(max(value, low), high)


def choose(requests: list[Resolved], settings: Settings, linked: bool) -> Command:
    hot_water = _clamp(settings.hot_water, *HOT_WATER_RANGE)
    if not settings.heating_allowed:
        return Command(settings.flow_low, hot_water, True)
    manual = settings.flow_mode == "manual"
    if not linked:
        # Nothing can ask for heat, so never turn heating off on our own.
        flow = _clamp(settings.flow_manual, settings.flow_low, settings.flow_high) if manual else settings.flow_unlinked
        return Command(flow, hot_water, False)
    if not requests:
        if settings.space_off_when_idle:
            return Command(settings.flow_low, hot_water, True)
        return Command(settings.flow_low, hot_water, False)
    if manual:
        return Command(_clamp(settings.flow_manual, settings.flow_low, settings.flow_high), hot_water, False)
    flows = [r.flow for r in requests if r.flow is not None]
    wanted = max(flows) if flows else settings.flow_low
    return Command(_clamp(wanted, settings.flow_low, settings.flow_high), hot_water, False)


def should_send(
    new: Command,
    last: Command | None,
    now: float,
    last_sent_at: float | None,
    request_ended: bool,
) -> bool:
    """A change worth an immediate send. The 60 s resend is the caller's job."""
    if last is None or last_sent_at is None:
        return True
    if now - last_sent_at < MIN_SEND_GAP:
        return False
    if request_ended:
        return True
    if new.disable_hc != last.disable_hc or round(new.hot_water) != round(last.hot_water):
        return True
    return abs(new.flow - last.flow) >= HYSTERESIS


def control_state(enabled: bool, last_ok_at: float | None, now: float) -> ControlState:
    if not enabled:
        return "own_settings"
    if last_ok_at is None or now - last_ok_at >= FALLING_BACK_AFTER:
        return "falling_back"
    return "controlled"


def enabled_on_start(restart: str, was_enabled: bool) -> bool:
    """Applied once, when Home Assistant starts. Never on an ebusd blip."""
    if restart == RESTART_ALWAYS_ON:
        return True
    if restart == RESTART_ALWAYS_OFF:
        return False
    return was_enabled


def base_flow(adaptive: Adaptive, outdoor: float | None) -> float:
    if not adaptive.weather_curve or outdoor is None:
        return adaptive.base
    (warm_out, warm_flow), (cold_out, cold_flow) = WEATHER_CURVE
    outdoor = _clamp(outdoor, cold_out, warm_out)
    share = (warm_out - outdoor) / (warm_out - cold_out)
    return warm_flow + share * (cold_flow - warm_flow)


def next_step(
    step: AdaptiveStep,
    rate: float | None,
    temperature: float | None,
    target: float | None,
    adaptive: Adaptive,
    now: float,
    base: float | None = None,
) -> AdaptiveStep:
    """One radiator room's adaptive level: up while too slow, down near target.

    `base` is the flow the steps are added to — the weather curve's when it is
    on. The ceiling is counted from it, not from the fixed radiator flow, or a
    cold night's curve would let the steps run past the ceiling.
    """
    if not adaptive.enabled or temperature is None or target is None:
        return step
    if now - step.changed_at < adaptive.wait_min * 60:
        return step
    if target - temperature <= adaptive.back_within:
        if step.level > 0:
            return replace(step, level=step.level - 1, changed_at=now)
        return step
    if rate is None or rate >= adaptive.too_slow:
        return step
    start = adaptive.base if base is None else base
    if start + (step.level + 1) * adaptive.step > adaptive.ceiling:
        return step
    return replace(step, level=step.level + 1, changed_at=now)
