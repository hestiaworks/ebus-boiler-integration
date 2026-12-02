"""Live heat requests: renewal, expiry, links, and resolving each kind to a flow."""

import pytest

from custom_components.ebus_boiler.control import Adaptive, AdaptiveStep, Resolved
from custom_components.ebus_boiler.requests import NotLinked, Requests

RT = {"room_thermostat"}


def add(requests, source, kind, flow=None, now=0.0, ttl=600, linked=RT, rate=None, temperature=None, target=None):
    requests.upsert(source, kind, flow, rate, "Label", "reason", ttl, now, linked,
                    temperature=temperature, target=target)


def test_upsert_and_live():
    r = Requests()
    add(r, "room_thermostat.bedroom", "radiator")
    [live] = r.live(10)
    assert (live.source, live.kind, live.expires_at) == ("room_thermostat.bedroom", "radiator", 600)


def test_expired_request_drops_out():
    r = Requests()
    add(r, "room_thermostat.bedroom", "radiator")
    assert r.live(600) != []
    assert r.live(601) == []


def test_renewal_extends():
    r = Requests()
    add(r, "room_thermostat.bedroom", "radiator", now=0)
    add(r, "room_thermostat.bedroom", "radiator", now=500)
    assert r.live(900) != []


def test_unlinked_domain_rejected():
    r = Requests()
    with pytest.raises(NotLinked) as err:
        add(r, "underfloor_heating.floor_minimum", "fixed", 42)
    assert err.value.domain == "underfloor_heating"
    assert r.live(0) == []


def test_kind_validation():
    r = Requests()
    with pytest.raises(ValueError):
        add(r, "room_thermostat.x", "fixed", None)
    with pytest.raises(ValueError):
        add(r, "room_thermostat.x", "warm please", 40)


def test_cancel():
    r = Requests()
    add(r, "room_thermostat.bedroom", "radiator")
    assert r.cancel("room_thermostat.bedroom") is True
    assert r.cancel("room_thermostat.bedroom") is False
    assert r.live(0) == []


def test_resolve_fixed_and_floor():
    r = Requests()
    add(r, "underfloor_heating.floor_minimum", "fixed", 42, linked={"underfloor_heating"})
    add(r, "room_thermostat.bath_floor", "floor")
    resolved = sorted(r.resolve(0, Adaptive()), key=lambda x: x.source)
    assert resolved == [
        Resolved("room_thermostat.bath_floor", "floor", None),
        Resolved("underfloor_heating.floor_minimum", "fixed", 42),
    ]


def test_resolve_radiator_uses_base_and_step():
    r = Requests()
    add(r, "room_thermostat.bedroom", "radiator", rate=0.1)
    assert r.resolve(0, Adaptive()) == [Resolved("room_thermostat.bedroom", "radiator", 40)]
    r.steps["room_thermostat.bedroom"] = AdaptiveStep(level=2, changed_at=0)
    add(r, "room_thermostat.bedroom", "radiator", rate=0.1, temperature=19.0, target=21.0)
    on = Adaptive(enabled=True)
    # Room near target is stepped back down only after the wait; at t=0 it holds.
    [res] = r.resolve(0, on)
    assert res.flow == 44


def test_resolve_steps_up_a_slow_room():
    r = Requests()
    room = {"temperature": 19.5, "target": 21.0}
    add(r, "room_thermostat.bedroom", "radiator", rate=0.1, now=0, ttl=3600, **room)
    on = Adaptive(enabled=True)
    assert r.resolve(29 * 60, on)[0].flow == 40
    add(r, "room_thermostat.bedroom", "radiator", rate=0.1, now=29 * 60, **room)
    assert r.resolve(30 * 60, on)[0].flow == 42


def test_cancel_clears_step_state():
    r = Requests()
    add(r, "room_thermostat.bedroom", "radiator")
    r.steps["room_thermostat.bedroom"] = AdaptiveStep(level=2, changed_at=0)
    r.cancel("room_thermostat.bedroom")
    assert "room_thermostat.bedroom" not in r.steps


def test_drop_domain():
    r = Requests()
    add(r, "room_thermostat.bedroom", "radiator")
    add(r, "underfloor_heating.floor_minimum", "fixed", 42, linked={"underfloor_heating"})
    assert r.drop_domain("room_thermostat") == 1
    assert [x.source for x in r.live(0)] == ["underfloor_heating.floor_minimum"]


# ---- 0.1.17: a minimum flow on any request ---------------------------------------------------------


def test_a_radiator_request_with_a_flow_gets_at_least_that_flow():
    r = Requests()
    add(r, "room_thermostat.forecast", "radiator", 44)
    assert r.resolve(0, Adaptive()) == [Resolved("room_thermostat.forecast", "radiator", 44)]


def test_a_radiator_request_with_a_lower_flow_keeps_the_radiator_flow():
    r = Requests()
    add(r, "room_thermostat.forecast", "radiator", 35)
    assert r.resolve(0, Adaptive())[0].flow == 40
    # Adaptive flow above the minimum still wins.
    r.steps["room_thermostat.forecast"] = AdaptiveStep(level=3, changed_at=0)
    assert r.resolve(0, Adaptive(enabled=True))[0].flow == 46


def test_a_floor_request_with_a_flow_asks_for_that_flow():
    r = Requests()
    add(r, "room_thermostat.bath_floor", "floor", 33)
    add(r, "room_thermostat.hall_floor", "floor")
    flows = {x.source: x.flow for x in r.resolve(0, Adaptive())}
    assert flows == {"room_thermostat.bath_floor": 33, "room_thermostat.hall_floor": None}


def test_the_highest_request_still_wins():
    from custom_components.ebus_boiler.control import Settings, choose

    r = Requests()
    add(r, "room_thermostat.forecast", "radiator", 44)
    add(r, "underfloor_heating.floor", "fixed", 46, linked={"room_thermostat", "underfloor_heating"})
    add(r, "room_thermostat.bedroom", "radiator")
    command = choose(r.resolve(0, Adaptive()), Settings(), linked=True)
    assert command.flow == 46
