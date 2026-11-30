"""The minors the final review deferred, each pinned by a test that failed first."""

import asyncio
import json
import re
import shutil
import socket
import subprocess
import time
from dataclasses import replace
from datetime import timedelta
from pathlib import Path

import pytest
from homeassistant.helpers import entity_registry as er
from homeassistant.util import dt as dt_util
from pytest_homeassistant_custom_component.common import async_fire_time_changed

from custom_components.ebus_boiler.const import DOMAIN, STARTUP_HOLD
from custom_components.ebus_boiler.coordinator import BoilerCoordinator, Snapshot
from custom_components.ebus_boiler.ebusd import EbusdClient
from custom_components.ebus_boiler.requests import Requests
from custom_components.ebus_boiler.store import BoilerStore, Link
from custom_components.ebus_boiler.websocket import _house

PAGE = Path(__file__).parent.parent / "custom_components/ebus_boiler/frontend/ebus-boiler-page.js"


def rt(hass, boiler):
    return hass.data[DOMAIN][boiler.entry_id]


async def ask(client, n, type_, **data):
    await client.send_json({"id": n, "type": f"ebus_boiler/{type_}", **data})
    return await client.receive_json()


def free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


async def coordinator(hass, port, enabled=False, linked=False, timeout=1.0):
    store = BoilerStore(hass)
    await store.async_load()
    store.enabled = enabled
    if linked:
        store.links["room_thermostat"] = Link("rt", "0.17.0")
    return BoilerCoordinator(hass, EbusdClient("127.0.0.1", port, timeout=timeout), store, Requests(), timers=False)


def js(function: str, expression: str):
    """Run one top-level `const name = (...) => ...;` of the page in node and return the expression's value."""
    if shutil.which("node") is None:
        pytest.skip("node is not installed")
    source = PAGE.read_text()
    match = re.search(rf"^const {function} = .*?;$", source, re.M)
    assert match, f"{function} is not a one-line top-level function of the page"
    out = subprocess.run(["node", "-e", f"{match.group(0)}\nconsole.log(JSON.stringify({expression}));"],
                         capture_output=True, text=True, check=True)
    return json.loads(out.stdout)


# Minor 4: an unknown status must not read 'Idle'.
def test_house_without_a_status_is_not_idle():
    house = _house(Snapshot(status=None), [], None)
    assert house["title"] != "Idle" and house["pill"] == "Unknown"


def test_house_names_protection_and_service():
    assert _house(Snapshot(status="S.34"), [], None)["pill"] == "Protection"
    assert _house(Snapshot(status="S.88"), [], None)["pill"] == "Service"
    assert _house(Snapshot(status="S.00"), [], None)["pill"] == "Idle"
    assert _house(Snapshot(status="S.77"), [], None)["pill"] == "Unknown"  # not in the catalog


# Minor 5: a TOTAL sensor needs last_reset, or the statistics see one ever-growing total.
async def test_starts_today_says_when_it_was_reset(hass, boiler):
    entity_id = er.async_get(hass).async_get_entity_id("sensor", DOMAIN, f"{boiler.entry_id}_starts_today")
    await rt(hass, boiler).coordinator.async_fast_tick()  # the first tick opens the day
    from homeassistant.helpers.entity_component import async_update_entity

    await async_update_entity(hass, entity_id)
    state = hass.states.get(entity_id)
    midnight = dt_util.start_of_local_day()
    assert dt_util.parse_datetime(state.attributes["last_reset"]) == midnight


# Minor 6: comma decimals, every adaptive field checked, never Python's own words.
async def test_settings_accept_a_comma_decimal(hass, boiler, hass_ws_client):
    client = await hass_ws_client(hass)
    settings = (await ask(client, 1, "settings/get"))["result"]
    settings["flow_low"] = "32,5"
    settings["adaptive"]["step"] = "1,5"
    message = await ask(client, 2, "settings/save", settings=settings)
    assert message["success"], message
    assert message["result"]["flow_low"] == 32.5 and message["result"]["adaptive"]["step"] == 1.5


@pytest.mark.parametrize(("field", "value"), [
    ("adaptive.step", 50), ("adaptive.wait_min", 0), ("adaptive.ceiling", 99), ("adaptive.base", 10),
    ("adaptive.too_slow", -1), ("adaptive.back_within", 5), ("adaptive.enabled", "yes"),
    ("flow_low", None), ("flow_low", "warm"), ("hot_water", "nan"), ("heating_allowed", "no"),
])
async def test_settings_refuse_a_bad_field_in_plain_words(hass, boiler, hass_ws_client, field, value):
    client = await hass_ws_client(hass)
    settings = (await ask(client, 1, "settings/get"))["result"]
    a, _, b = field.partition(".")
    if b:
        settings[a][b] = value
    else:
        settings[a] = value
    error = (await ask(client, 2, "settings/save", settings=settings))["error"]
    assert error["code"] == f"invalid:{field}"
    for python in ("NoneType", "not supported", "unexpected keyword", "could not convert", "Traceback"):
        assert python not in error["message"]


def test_page_reads_a_comma_decimal():
    assert js("parseNum", '[parseNum("42,5"), parseNum(" 7 "), parseNum("x"), parseNum("")]') == [42.5, 7, None, None]


# Minor 7: Save writes only what was changed on the page; a newer change from the entity stays.
async def test_save_keeps_a_newer_entity_change(hass, boiler, hass_ws_client):
    client = await hass_ws_client(hass)
    loaded = (await ask(client, 1, "settings/get"))["result"]
    number = er.async_get(hass).async_get_entity_id("number", DOMAIN, f"{boiler.entry_id}_hot_water")
    await hass.services.async_call("number", "set_value", {"entity_id": number, "value": 52}, blocking=True)
    switch = er.async_get(hass).async_get_entity_id("switch", DOMAIN, f"{boiler.entry_id}_heating_allowed")
    await hass.services.async_call("switch", "turn_off", {"entity_id": switch}, blocking=True)
    draft = json.loads(json.dumps(loaded))
    draft["flow_low"] = 33
    message = await ask(client, 2, "settings/save", settings=draft, base=loaded)
    assert message["success"], message
    settings = rt(hass, boiler).store.settings
    assert (settings.flow_low, settings.hot_water, settings.heating_allowed) == (33, 52, False)


def test_page_sends_what_it_loaded_with_the_save():
    source = PAGE.read_text()
    save = source[source.index("  async _save() {"): source.index("  // ---- settings kit")]
    assert "base: this._settings" in save


# Minor 9: an unlinked requester is said in the decision log, once.
async def test_unlinked_requester_reaches_the_decision_log(hass, boiler):
    from homeassistant.exceptions import ServiceValidationError

    for _ in range(2):
        with pytest.raises(ServiceValidationError):
            await hass.services.async_call(DOMAIN, "request_heat", {"source": "underfloor_heating.floor", "kind": "floor"},
                                           blocking=True)
    log = [e for e in rt(hass, boiler).store.log if "underfloor_heating" in e.what + e.why]
    assert len(log) == 1
    assert "not linked" in (log[0].what + log[0].why)


# Minor 10: ebusd not answering is a problem whether or not control is on.
async def test_ebusd_silent_is_a_problem_with_control_off(hass, socket_enabled):
    c = await coordinator(hass, free_port(), enabled=False, timeout=0.2)
    await c.async_start(now=1000)
    await c.async_fast_tick(now=1100)
    assert "ebusd" not in [p.key for p in c.problems(now=1100)]  # a moment's silence is not a problem yet
    await c.async_fast_tick(now=1300)
    [problem] = [p for p in c.problems(now=1300) if p.key == "ebusd"]
    assert "not answering" in (problem.title + problem.detail)


async def test_ebusd_answering_is_no_problem_with_control_off(hass, fake_ebusd):
    c = await coordinator(hass, fake_ebusd.port, enabled=False)
    await c.async_start(now=1000)
    await c.async_fast_tick(now=1300)
    assert "ebusd" not in [p.key for p in c.problems(now=1300)]


# Minor 11: adaptive steps reach the store as they change, not only on unload.
async def test_adaptive_steps_are_kept_as_they_change(hass, fake_ebusd):
    c = await coordinator(hass, fake_ebusd.port, enabled=True, linked=True)
    c.requests.upsert("room_thermostat.bedroom", "radiator", None, None, "Bedroom", "", 600, 0, {"room_thermostat"})
    c.resolved(1)
    assert c.store.steps == c.requests.steps and "room_thermostat.bedroom" in c.store.steps
    c.requests.cancel("room_thermostat.bedroom")
    c.resolved(2)
    assert c.store.steps == {}


# Minor 12: unloading stops ticks already running, and nothing is sent afterwards.
async def test_stop_cancels_a_running_tick(hass, fake_ebusd):
    c = await coordinator(hass, fake_ebusd.port, enabled=True)
    fake_ebusd.delays["Statenumber"] = 2
    task = asyncio.create_task(c._run(c.async_fast_tick, 0))
    await asyncio.sleep(0.1)
    await c.async_stop()
    assert task.done()
    writes = len(fake_ebusd.writes)
    await c.async_minute_tick(now=100)
    await c.async_request_changed(now=200, request_ended=True)
    assert len(fake_ebusd.writes) == writes


async def test_unload_waits_for_no_tick(hass, boiler, fake_ebusd):
    runtime = rt(hass, boiler)
    fake_ebusd.delays["Statenumber"] = 2
    async_fire_time_changed(hass, dt_util.utcnow() + timedelta(seconds=11))
    await asyncio.sleep(0.1)
    assert runtime.coordinator._running
    started = time.monotonic()
    assert await hass.config_entries.async_unload(boiler.entry_id)
    assert time.monotonic() - started < 1.5
    assert not runtime.coordinator._running


# Minor 13: a custom History range without dates is a plain error.
async def test_custom_history_range_needs_dates(hass, boiler, hass_ws_client):
    client = await hass_ws_client(hass)
    error = (await ask(client, 1, "history", range="custom"))["error"]
    assert error["code"] == "invalid_format"
    assert "start" in error["message"]


# Minor 14: after a restart, requests are held until their requesters renew, never dropped to heating off.
def test_restored_requests_are_held_until_renewed():
    r = Requests()
    r.upsert("room_thermostat.bedroom", "radiator", None, None, "Bedroom", "", 600, 0, {"room_thermostat"})
    saved = r.dump()
    after = Requests()
    after.restore(saved, now=5000)  # down for longer than the request's ttl
    assert [x.source for x in after.live(5000)] == ["room_thermostat.bedroom"]
    assert after.live(5000 + STARTUP_HOLD) != []
    assert after.live(5000 + STARTUP_HOLD + 1) == []  # a requester that does not renew drops out


def test_restored_request_keeps_its_own_longer_expiry():
    r = Requests()
    r.upsert("room_thermostat.bedroom", "radiator", None, None, "Bedroom", "", 600, 0, {"room_thermostat"})
    after = Requests()
    after.restore(r.dump(), now=60)
    assert after.live(600) != [] and after.live(601) == []


async def test_long_outage_does_not_start_with_heating_off(hass, fake_ebusd):
    c = await coordinator(hass, fake_ebusd.port, enabled=True, linked=True)
    old = Requests()
    old.upsert("room_thermostat.bedroom", "radiator", None, None, "Bedroom", "", 600, 0, {"room_thermostat"})
    c.requests.restore(old.dump(), now=5000)
    await c.async_start(now=5000)
    assert c.last_command is not None and c.last_command.disable_hc is False


# Minor 15: no temperatures at all must not turn the chart's axis upside down.
def test_chart_axis_without_temperatures_is_upright():
    lo, hi = js("tempRange", "tempRange([[null, null], []])")
    assert lo < hi


def test_chart_axis_with_temperatures():
    assert js("tempRange", "tempRange([[40.2, null, 55], [30.1]])") == [28, 56]


async def test_an_expired_request_leaves_the_store_too(hass, fake_ebusd):
    """Otherwise every later restart would hold a long-gone request again."""
    c = await coordinator(hass, fake_ebusd.port, enabled=True, linked=True)
    c.requests.upsert("room_thermostat.bedroom", "radiator", None, None, "Bedroom", "", 600, 0, {"room_thermostat"})
    c.store.requests = c.requests.dump()
    c.resolved(601)
    assert c.store.requests == []
