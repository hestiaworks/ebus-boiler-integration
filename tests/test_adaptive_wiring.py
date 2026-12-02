"""Adaptive flow and the weather curve, fed by what each request carries (0.1.24).

Until 0.1.24 the coordinator's room temperatures and outdoor average were
callables nobody filled in, so a radiator room always got the fixed radiator
flow however cold it was outside and however slowly the room warmed. These
tests go through the real request_heat service and the real send to ebusd.
"""

from dataclasses import replace
from datetime import timedelta
from types import SimpleNamespace

import pytest
import voluptuous as vol
from homeassistant.helpers import entity_registry as er
from homeassistant.util import dt as dt_util

from custom_components.ebus_boiler.const import DOMAIN, REQUEST_TTL
from custom_components.ebus_boiler.control import Adaptive
from custom_components.ebus_boiler.requests import Requests


async def setup(hass, boiler, **adaptive):
    runtime = hass.data[DOMAIN][boiler.entry_id]
    settings = runtime.store.settings
    flow_high = adaptive.pop("flow_high", settings.flow_high)
    runtime.store.settings = replace(settings, flow_high=flow_high, adaptive=replace(settings.adaptive, **adaptive))
    await hass.services.async_call(DOMAIN, "link", {"domain": "room_thermostat", "entry_id": "rt", "version": "0.24.6"},
                                   blocking=True, return_response=True)
    switch = er.async_get(hass).async_get_entity_id("switch", DOMAIN, f"{boiler.entry_id}_control")
    await hass.services.async_call("switch", "turn_on", {"entity_id": switch}, blocking=True)
    return runtime


@pytest.fixture
def clock(monkeypatch):
    """The time request_heat hears a request at, moved on by hand.

    Freezing the whole clock would also move the event loop's, and every
    timeout around ebusd would fire at once.
    """
    from custom_components.ebus_boiler import services

    at = [dt_util.utcnow()]
    monkeypatch.setattr(services, "dt_util", SimpleNamespace(utcnow=lambda: at[0]))
    return at


async def request(hass, **extra):
    await hass.services.async_call(DOMAIN, "request_heat", {"source": "room_thermostat.bedroom", "kind": "radiator",
                                                             "label": "Bedroom", "reason": "cold", **extra},
                                   blocking=True)
    await hass.async_block_till_done()


async def sent_flow(hass, runtime, fake_ebusd, now=None) -> int:
    """The flow in the next periodic send: what the boiler is actually told."""
    now = (now or dt_util.utcnow()).timestamp()
    await runtime.coordinator.async_minute_tick(now=now + 60)
    return int(fake_ebusd.writes[-1].split(";")[1])


async def test_the_weather_curve_follows_the_outdoor_a_request_carries(hass, boiler, fake_ebusd):
    runtime = await setup(hass, boiler, weather_curve=True)
    await request(hass, outdoor=-10.0)
    assert await sent_flow(hass, runtime, fake_ebusd) == 50
    assert runtime.coordinator.outdoor() == -10.0


async def test_the_weather_curve_halfway(hass, boiler, fake_ebusd):
    runtime = await setup(hass, boiler, weather_curve=True)
    await request(hass, outdoor=0.0)
    assert await sent_flow(hass, runtime, fake_ebusd) == 45


@pytest.mark.parametrize(("base", "ceiling", "flow_high", "expected"), [
    (40.0, 55.0, 55, 42),   # one step up
    (54.0, 60.0, 55, 55),   # one step up, held to the highest flow
])
async def test_a_slow_room_is_stepped_up_after_the_wait(hass, boiler, fake_ebusd, clock,
                                                        base, ceiling, flow_high, expected):
    runtime = await setup(hass, boiler, enabled=True, base=base, ceiling=ceiling, flow_high=flow_high)
    fields = {"temperature": 19.0, "target": 21.0, "rate": 0.05}
    await request(hass, **fields)
    assert await sent_flow(hass, runtime, fake_ebusd, clock[0]) == min(base, flow_high)
    for _ in range(31):  # renewed every minute, as Room Thermostat does
        clock[0] += timedelta(minutes=1)
        await request(hass, **fields)
    assert await sent_flow(hass, runtime, fake_ebusd, clock[0]) == expected


async def test_without_the_new_fields_nothing_changes(hass, boiler, fake_ebusd, clock):
    runtime = await setup(hass, boiler, enabled=True, weather_curve=True)
    await request(hass, rate=0.05)
    assert await sent_flow(hass, runtime, fake_ebusd, clock[0]) == 40
    for _ in range(31):
        clock[0] += timedelta(minutes=1)
        await request(hass, rate=0.05)
    assert await sent_flow(hass, runtime, fake_ebusd, clock[0]) == 40


@pytest.mark.parametrize(("field", "value"), [
    ("temperature", -31), ("temperature", 61), ("target", 61), ("outdoor", -51), ("outdoor", 51),
    ("outdoor", "nan"), ("rate", 11),
])
async def test_out_of_range_values_are_refused(hass, boiler, field, value):
    await setup(hass, boiler)
    with pytest.raises(vol.Invalid):
        await request(hass, **{field: value})


# ---- the outdoor in use: the newest one, while it is fresh ------------------------------------------------


def add(r, source, now, outdoor=None, ttl=3600):
    r.upsert(source, "radiator", None, None, "x", "", ttl, now, {"room_thermostat", "underfloor_heating"},
             outdoor=outdoor)


def test_the_newest_outdoor_wins():
    r = Requests()
    add(r, "room_thermostat.a", 0, outdoor=-5.0)
    add(r, "room_thermostat.b", 30, outdoor=-6.0)
    add(r, "room_thermostat.c", 40)  # says nothing about outside: does not hide the others
    assert r.outdoor(60) == -6.0


def test_an_outdoor_not_heard_for_ten_minutes_is_unknown():
    r = Requests()
    add(r, "room_thermostat.a", 0, outdoor=-5.0)
    assert r.outdoor(REQUEST_TTL) == -5.0
    assert r.outdoor(REQUEST_TTL + 1) is None


def test_a_renewal_without_the_outdoor_keeps_the_last_one_for_ten_minutes():
    # A blip in the outdoor average must not drop the radiator flow to the fixed one at once.
    r = Requests()
    add(r, "room_thermostat.a", 0, outdoor=-9.0)
    add(r, "room_thermostat.a", 60)  # renewed, the outdoor briefly unknown
    assert r.outdoor(120) == -9.0
    assert r.outdoor(REQUEST_TTL) == -9.0
    add(r, "room_thermostat.a", REQUEST_TTL)  # still renewed, still without it
    assert r.outdoor(REQUEST_TTL + 1) is None


def test_steps_taken_on_a_mild_evening_do_not_pass_the_ceiling_on_a_cold_night():
    # Level 4 at a 40 °C start is 48; the night brings the curve to 50, and
    # 50 + 4·2 = 58 would pass the 55 ceiling.
    r = Requests()
    r.upsert("room_thermostat.a", "radiator", None, 0.0, "A", "", 3600, 0, {"room_thermostat"},
             temperature=18.0, target=21.0, outdoor=-10.0)
    r.steps["room_thermostat.a"] = replace(r.steps["room_thermostat.a"], level=4, changed_at=0)
    on = Adaptive(enabled=True, weather_curve=True, step=2, ceiling=55)
    assert r.resolve(60, on)[0].flow == 55


def test_an_outdoor_goes_with_its_request():
    r = Requests()
    add(r, "room_thermostat.a", 0, outdoor=-5.0)
    r.cancel("room_thermostat.a")
    assert r.outdoor(1) is None


def test_a_radiator_request_brings_its_own_room():
    r = Requests()
    r.upsert("room_thermostat.a", "radiator", None, 0.05, "A", "", 3600, 0, {"room_thermostat"},
             temperature=19.0, target=21.0)
    on = Adaptive(enabled=True)
    assert r.resolve(29 * 60, on)[0].flow == 40
    assert r.resolve(30 * 60, on)[0].flow == 42


def test_requests_saved_by_an_older_boiler_are_restored():
    r = Requests()
    r.restore([{"source": "room_thermostat.a", "kind": "radiator", "flow": None, "rate": None, "label": "A",
                "reason": "", "expires_at": 600}], now=0)
    [live] = r.live(0)
    assert (live.temperature, live.target, live.outdoor) == (None, None, None)
    assert r.outdoor(0) is None


async def test_the_page_says_the_curve_chose_the_flow(hass, boiler, fake_ebusd):
    from custom_components.ebus_boiler.websocket import now_payload

    runtime = await setup(hass, boiler, weather_curve=True)
    await request(hass, outdoor=-10.0)
    await sent_flow(hass, runtime, fake_ebusd)
    assert now_payload(hass)["who"]["why"] == ("Radiator rooms get the radiator flow from the weather curve, "
                                               "50 °C at -10 °C outside.")
