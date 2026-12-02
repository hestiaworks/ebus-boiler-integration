"""Choosing the flow, the control state, the restart rule and adaptive flow."""

from dataclasses import replace

from custom_components.ebus_boiler.control import (
    Adaptive,
    AdaptiveStep,
    Command,
    Resolved,
    Settings,
    base_flow,
    choose,
    control_state,
    enabled_on_start,
    next_step,
    should_send,
)

S = Settings()


def rad(flow, source="room_thermostat.bedroom"):
    return Resolved(source, "radiator", flow)


def test_defaults_match_the_design():
    assert (S.flow_low, S.flow_high, S.flow_unlinked, S.hot_water) == (30, 55, 42, 45)
    assert S.restart == "resume"
    assert S.space_off_when_idle is True
    assert S.adaptive.enabled is False


def test_nothing_linked_sends_fallback():
    assert choose([], S, linked=False) == Command(42, 45, False)


def test_nothing_linked_ignores_requests_from_nowhere():
    # Requests can only come from linked modules; with nothing linked the
    # fallback holds whatever the list says.
    assert choose([rad(50)], S, linked=False) == Command(42, 45, False)


def test_linked_idle_turns_space_heating_off():
    assert choose([], S, linked=True).disable_hc is True


def test_linked_idle_without_space_off_sends_lowest():
    command = choose([], replace(S, space_off_when_idle=False), linked=True)
    assert command == Command(30, 45, False)


def test_highest_request_wins_and_is_clamped():
    assert choose([rad(42), rad(40, "room_thermostat.office")], S, linked=True).flow == 42
    assert choose([rad(70)], S, linked=True).flow == 55
    assert choose([rad(20)], S, linked=True).flow == 30


def test_floor_kind_never_raises():
    command = choose([Resolved("room_thermostat.bath_floor", "floor", None)], S, linked=True)
    assert command == Command(30, 45, False)


def test_heating_not_allowed():
    command = choose([rad(50)], replace(S, heating_allowed=False), linked=True)
    assert command == Command(30, 45, True)
    command = choose([], replace(S, heating_allowed=False), linked=False)
    assert command.disable_hc is True


def test_hot_water_is_clamped():
    assert choose([], replace(S, hot_water=70), linked=False).hot_water == 55
    assert choose([], replace(S, hot_water=20), linked=False).hot_water == 35


def test_hysteresis():
    last = Command(42, 45, False)
    assert should_send(Command(42.6, 45, False), last, now=1000, last_sent_at=900, request_ended=False) is False
    assert should_send(Command(43, 45, False), last, now=1000, last_sent_at=900, request_ended=False) is True
    assert should_send(Command(42.6, 45, False), last, now=1000, last_sent_at=900, request_ended=True) is True
    assert should_send(Command(42, 45, True), last, now=1000, last_sent_at=900, request_ended=False) is True
    assert should_send(Command(42, 50, False), last, now=1000, last_sent_at=900, request_ended=False) is True
    # Never twice inside 15 s, whatever changed.
    assert should_send(Command(50, 45, False), last, now=1000, last_sent_at=990, request_ended=True) is False
    assert should_send(Command(42, 45, False), None, now=1000, last_sent_at=None, request_ended=False) is True


def test_control_state():
    assert control_state(False, 990, 1000) == "own_settings"
    assert control_state(True, 900, 1000) == "controlled"
    assert control_state(True, 800, 1000) == "falling_back"
    assert control_state(True, None, 1000) == "falling_back"


def test_restart_rule():
    assert enabled_on_start("resume", True) is True
    assert enabled_on_start("resume", False) is False
    assert enabled_on_start("always_on", False) is True
    assert enabled_on_start("always_off", True) is False


def test_weather_curve():
    curve = Adaptive(weather_curve=True)
    assert base_flow(curve, 10) == 40
    assert base_flow(curve, -10) == 50
    assert base_flow(curve, 0) == 45
    assert base_flow(curve, 20) == 40
    assert base_flow(curve, -25) == 50
    assert base_flow(curve, None) == 40
    assert base_flow(Adaptive(), -10) == 40


def test_adaptive_steps_up_after_the_wait():
    on = Adaptive(enabled=True)
    start = AdaptiveStep(level=0, changed_at=0)
    assert next_step(start, 0.1, 19.5, 21.0, on, now=29 * 60) == start
    up = next_step(start, 0.1, 19.5, 21.0, on, now=30 * 60)
    assert up == AdaptiveStep(level=1, changed_at=30 * 60)


def test_adaptive_holds_when_warming_fast_enough():
    on = Adaptive(enabled=True)
    start = AdaptiveStep(level=1, changed_at=0)
    assert next_step(start, 0.3, 19.5, 21.0, on, now=3600) == start


def test_adaptive_never_passes_the_ceiling():
    on = Adaptive(enabled=True)
    top = AdaptiveStep(level=7, changed_at=0)  # 40 + 7·2 = 54; one more would be 56
    assert next_step(top, 0.0, 18.0, 21.0, on, now=3600).level == 7


def test_the_ceiling_counts_from_the_weather_curve_base():
    # At -10 °C the curve starts radiators at 50 °C: two steps reach 54, a third
    # would be 56, past the 55 ceiling. Counting from the fixed 40 let it climb
    # to level 7, and only Highest flow stopped what was sent.
    on = Adaptive(enabled=True, weather_curve=True)
    two = AdaptiveStep(level=2, changed_at=0)
    assert next_step(two, 0.0, 18.0, 21.0, on, now=3600, base=50.0).level == 2
    one = AdaptiveStep(level=1, changed_at=0)
    assert next_step(one, 0.0, 18.0, 21.0, on, now=3600, base=50.0).level == 2


def test_adaptive_steps_back_down_near_target():
    on = Adaptive(enabled=True)
    step = AdaptiveStep(level=2, changed_at=0)
    down = next_step(step, 0.1, 20.8, 21.0, on, now=30 * 60)
    assert down == AdaptiveStep(level=1, changed_at=30 * 60)
    assert next_step(down, 0.1, 20.8, 21.0, on, now=45 * 60) == down
    assert next_step(AdaptiveStep(0, 0), 0.1, 20.9, 21.0, on, now=3600).level == 0


def test_adaptive_off_or_missing_rate_does_nothing():
    step = AdaptiveStep(level=0, changed_at=0)
    assert next_step(step, 0.1, 19.0, 21.0, Adaptive(), now=3600) == step
    assert next_step(step, None, 19.0, 21.0, Adaptive(enabled=True), now=3600) == step


def test_manual_flow_replaces_every_request():
    from dataclasses import replace

    from custom_components.ebus_boiler.control import Command, Resolved, Settings, choose

    s = replace(Settings(), flow_mode="manual", flow_manual=38)
    reqs = [Resolved("underfloor_heating.floor_minimum", "fixed", 42), Resolved("room_thermostat.bedroom", "radiator", 40)]
    assert choose(reqs, s, linked=True) == Command(38, 45, False)
    assert choose([], s, linked=True).disable_hc is True  # nobody asks: the idle rule still applies
    assert choose([], s, linked=False) == Command(38, 45, False)  # nothing linked: the manual flow
    assert choose(reqs, replace(s, flow_manual=70), linked=True).flow == 55  # highest still applies
