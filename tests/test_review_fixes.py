"""Findings from the final review, each pinned by a test that failed first."""

import asyncio
import time
from datetime import timedelta

import pytest
from homeassistant.exceptions import HomeAssistantError, ServiceValidationError, Unauthorized
from homeassistant.helpers import entity_registry as er
from homeassistant.util import dt as dt_util
from pytest_homeassistant_custom_component.common import async_fire_time_changed

from custom_components.ebus_boiler import ebusd
from custom_components.ebus_boiler.const import DOMAIN
from custom_components.ebus_boiler.control import Command
from custom_components.ebus_boiler.coordinator import BoilerCoordinator
from custom_components.ebus_boiler.requests import Requests
from custom_components.ebus_boiler.store import BoilerStore, Link


def rt(hass, boiler):
    return hass.data[DOMAIN][boiler.entry_id]


def switch(hass, boiler):
    return er.async_get(hass).async_get_entity_id("switch", DOMAIN, f"{boiler.entry_id}_control")


# Critical 1: the polling timers must actually run the ticks.
async def test_timers_run_the_ticks(hass, boiler, fake_ebusd):
    await hass.services.async_call("switch", "turn_on", {"entity_id": switch(hass, boiler)}, blocking=True)
    writes, reads = len(fake_ebusd.writes), sum(c.startswith("read") for c in fake_ebusd.commands)
    rt(hass, boiler).coordinator.last_sent_at -= 120  # the last send was two minutes ago
    async_fire_time_changed(hass, dt_util.utcnow() + timedelta(seconds=61))
    await hass.async_block_till_done(wait_background_tasks=True)
    assert sum(c.startswith("read") for c in fake_ebusd.commands) > reads
    assert len(fake_ebusd.writes) > writes


# Important 2: a tick that finds another running does not queue behind it.
async def test_tick_skips_while_another_runs(hass, fake_ebusd):
    store = BoilerStore(hass)
    await store.async_load()
    c = BoilerCoordinator(hass, ebusd.EbusdClient("127.0.0.1", fake_ebusd.port, timeout=1), store, Requests(), timers=False)
    fake_ebusd.delays["Statenumber"] = 0.5
    first = asyncio.create_task(c.async_fast_tick(now=0))
    await asyncio.sleep(0.1)
    before = len(fake_ebusd.commands)
    await c.async_fast_tick(now=10)  # returns at once instead of waiting for the lock
    assert len(fake_ebusd.commands) == before
    await first


# Important 3: a service call does not wait for ebusd; sends are serialized.
async def test_request_heat_returns_without_waiting_for_ebusd(hass, boiler, fake_ebusd):
    runtime = rt(hass, boiler)
    runtime.store.links["room_thermostat"] = Link("rt", "0.17.0")
    await hass.services.async_call("switch", "turn_on", {"entity_id": switch(hass, boiler)}, blocking=True)
    runtime.coordinator.last_sent_at -= 60
    fake_ebusd.delays["SetModeOverride"] = 0  # find/define/write are not delayed by name; delay via write_reply
    original = runtime.coordinator.client.send

    async def slow_send(command):
        await asyncio.sleep(2)
        return await original(command)

    runtime.coordinator.client.send = slow_send
    started = time.monotonic()
    await hass.services.async_call(DOMAIN, "request_heat", {"source": "room_thermostat.bedroom", "kind": "radiator",
                                                             "label": "Bedroom", "reason": "cold"}, blocking=True)
    assert time.monotonic() - started < 1
    await hass.async_block_till_done()


async def test_change_inside_the_gap_is_sent_when_the_gap_ends(hass, boiler, fake_ebusd):
    runtime = rt(hass, boiler)
    runtime.store.links["room_thermostat"] = Link("rt", "0.17.0")
    await hass.services.async_call("switch", "turn_on", {"entity_id": switch(hass, boiler)}, blocking=True)
    n = len(fake_ebusd.writes)
    await hass.services.async_call(DOMAIN, "request_heat", {"source": "room_thermostat.bedroom", "kind": "radiator",
                                                             "label": "Bedroom", "reason": "cold"}, blocking=True)
    await hass.async_block_till_done()
    assert len(fake_ebusd.writes) == n  # inside the 15 s gap
    runtime.coordinator.last_sent_at -= 15  # the gap has passed by the time the timer fires
    async_fire_time_changed(hass, dt_util.utcnow() + timedelta(seconds=16))
    await hass.async_block_till_done(wait_background_tasks=True)
    assert "auto;40;45;-;0;0;0;0;0;0" in fake_ebusd.writes


# Important 4: non-finite numbers are refused, and a bad command never stops control.
@pytest.mark.parametrize("field", ["flow", "ttl", "rate"])
async def test_request_heat_refuses_nan(hass, boiler, field):
    rt(hass, boiler).store.links["room_thermostat"] = Link("rt", "0.17.0")
    data = {"source": "room_thermostat.x", "kind": "fixed", "flow": 42, "label": "x", "reason": "y", field: "nan"}
    with pytest.raises(Exception):
        await hass.services.async_call(DOMAIN, "request_heat", data, blocking=True)
    assert rt(hass, boiler).requests.live(0) == []


async def test_send_survives_an_unencodable_command(hass, fake_ebusd):
    store = BoilerStore(hass)
    await store.async_load()
    c = BoilerCoordinator(hass, ebusd.EbusdClient("127.0.0.1", fake_ebusd.port, timeout=1), store, Requests(), timers=False)
    await c._send(Command(float("nan"), 45, False), now=0)
    assert c.last_ok_at is None


# Important 5: a timed-out read never shifts later replies onto the wrong names.
async def test_read_many_abandons_the_connection_after_a_timeout(fake_ebusd):
    fake_ebusd.delays["Statenumber"] = 1.5
    client = ebusd.EbusdClient("127.0.0.1", fake_ebusd.port, timeout=0.5)
    got = await client.read_many(["Statenumber", "Flame", "FlowTemp"], max_age=5)
    assert got["Statenumber"].startswith("ERR")
    assert got["Flame"].startswith("ERR") or got["Flame"] == "off"
    assert got["FlowTemp"].startswith("ERR") or got["FlowTemp"] == "35.00;ok"
    assert got["Flame"] != "0"  # never Statenumber's late reply


# Important 6: a connection that closes before the reply ends is not success.
# (ebusd answers this boiler's SetModeOverride with an empty reply: that is success.)
async def test_dropped_write_is_not_success(fake_ebusd):
    fake_ebusd.close_on_write = True
    client = ebusd.EbusdClient("127.0.0.1", fake_ebusd.port, timeout=1)
    assert await client.send(Command(42, 45, False)) is False


async def test_empty_but_complete_write_reply_is_success(fake_ebusd):
    fake_ebusd.write_reply = ""
    client = ebusd.EbusdClient("127.0.0.1", fake_ebusd.port, timeout=1)
    assert await client.send(Command(42, 45, False)) is True


# Important 7: today's starts and minutes survive a restart.
async def test_today_survives_a_restart(hass, fake_ebusd):
    store = BoilerStore(hass)
    await store.async_load()
    c = BoilerCoordinator(hass, ebusd.EbusdClient("127.0.0.1", fake_ebusd.port, timeout=1), store, Requests(), timers=False)
    now = time.time()
    for i, code in enumerate(["3", "4", "4", "4", "7"]):
        fake_ebusd.values["Statenumber"] = code
        await c.async_fast_tick(now=now + i * 10)
    await store.async_save()
    again = BoilerStore(hass)
    await again.async_load()
    c2 = BoilerCoordinator(hass, ebusd.EbusdClient("127.0.0.1", fake_ebusd.port, timeout=1), again, Requests(), timers=False)
    fake_ebusd.values["Statenumber"] = "0"
    await c2.async_fast_tick(now=now + 60)
    assert c2.today().starts_heating == 1
    assert c2.today().burn_min_heating == pytest.approx(0.5)


# Important 8: boiler_test and ebus_boiler never both send.
async def test_start_does_not_enable_while_boiler_test_controls(hass, fake_ebusd):
    hass.states.async_set("switch.boiler_test_control_active", "on")
    store = BoilerStore(hass)
    await store.async_load()
    store.enabled = True
    c = BoilerCoordinator(hass, ebusd.EbusdClient("127.0.0.1", fake_ebusd.port, timeout=1), store, Requests(), timers=False)
    await c.async_start(now=0)
    assert fake_ebusd.writes == []


async def test_boiler_test_turning_on_stops_our_control(hass, boiler, fake_ebusd):
    await hass.services.async_call("switch", "turn_on", {"entity_id": switch(hass, boiler)}, blocking=True)
    hass.states.async_set("switch.boiler_test_control_active", "on")
    await hass.async_block_till_done()
    assert rt(hass, boiler).store.enabled is False
    assert any("boiler_test" in e.why for e in rt(hass, boiler).store.log)


# Re-graded minor 1: the restart rule applies when Home Assistant starts, not on a reload.
async def test_reload_does_not_reapply_the_restart_rule(hass, boiler):
    from dataclasses import replace

    runtime = rt(hass, boiler)
    runtime.store.settings = replace(runtime.store.settings, restart="always_off")
    await hass.services.async_call("switch", "turn_on", {"entity_id": switch(hass, boiler)}, blocking=True)
    await hass.config_entries.async_reload(boiler.entry_id)
    await hass.async_block_till_done()
    assert rt(hass, boiler).store.enabled is True


# Re-graded minor 3: turning control off releases space heating at once.
async def test_turning_off_releases_space_heating(hass, boiler, fake_ebusd):
    runtime = rt(hass, boiler)
    runtime.store.links["room_thermostat"] = Link("rt", "0.17.0")
    await hass.services.async_call("switch", "turn_on", {"entity_id": switch(hass, boiler)}, blocking=True)
    assert fake_ebusd.writes[-1] == "auto;30;45;-;1;0;0;0;0;0"  # linked, nobody asking
    await hass.services.async_call("switch", "turn_off", {"entity_id": switch(hass, boiler)}, blocking=True)
    assert fake_ebusd.writes[-1] == "auto;42;45;-;0;0;0;0;0;0"


# Re-graded minor 8: linking and importing are for admins only.
async def test_link_services_are_admin_only(hass, boiler, hass_read_only_user):
    from homeassistant.core import Context

    with pytest.raises(Unauthorized):
        await hass.services.async_call(DOMAIN, "link", {"domain": "room_thermostat", "entry_id": "x", "version": "0.17.0"},
                                       blocking=True, return_response=True, context=Context(user_id=hass_read_only_user.id))


async def test_ws_link_refuses_unknown_domains(hass, boiler, hass_ws_client):
    from homeassistant.core import SupportsResponse

    called = []

    async def other(call):
        called.append(call)
        return {"entry_id": "x", "version": "9"}

    hass.services.async_register("something_else", "link", other, supports_response=SupportsResponse.ONLY)
    client = await hass_ws_client(hass)
    await client.send_json({"id": 1, "type": "ebus_boiler/link", "domain": "something_else"})
    message = await client.receive_json()
    assert not message["success"]
    assert called == []


async def test_turning_off_is_logged_as_such(hass, boiler, fake_ebusd):
    runtime = rt(hass, boiler)
    await hass.services.async_call("switch", "turn_on", {"entity_id": switch(hass, boiler)}, blocking=True)
    await hass.services.async_call("switch", "turn_off", {"entity_id": switch(hass, boiler)}, blocking=True)
    last = runtime.store.log[-1]
    assert last.what == "Control turned off"
    assert "own settings" in last.why
    assert not any("Nobody is asking" in e.why and "42" in e.what for e in runtime.store.log)


async def test_power_cut_heals_itself(hass, boiler, fake_ebusd):
    """ebusd up before the boiler: no define until the file loads; a rejected file is reloaded, once per 5 min."""
    import time

    runtime = rt(hass, boiler)
    c = runtime.coordinator
    fake_ebusd.loaded, fake_ebusd.defined = False, True  # the file was rejected
    now = time.time()
    await c.async_fast_tick(now)
    assert fake_ebusd.commands.count("reload") == 1 and fake_ebusd.loaded
    assert c.snapshot.flow == 35.0 or "FlowTemp" in c.snapshot.stale  # next tick reads it
    await c.async_fast_tick(now + 10)
    assert c.snapshot.flow == 35.0
    assert any(e.what == "ebusd config reloaded" for e in runtime.store.log)
    fake_ebusd.loaded, fake_ebusd.defined = False, True
    await c.async_fast_tick(now + 60)
    assert fake_ebusd.commands.count("reload") == 1  # not again within 5 min
    await c.async_fast_tick(now + 400)
    assert fake_ebusd.commands.count("reload") == 2


async def test_requests_survive_a_restart(hass, boiler, fake_ebusd):
    """A restart must not forget who wants heat: until each requester renews (60 s), the boiler
    would believe nobody asks and turn space heating off."""
    runtime = rt(hass, boiler)
    runtime.store.links["room_thermostat"] = Link("rt", "0.18.0")
    await hass.services.async_call(DOMAIN, "request_heat", {"source": "room_thermostat.bedroom", "kind": "radiator",
                                                            "label": "Bedroom"}, blocking=True)
    await hass.async_block_till_done()
    assert [r.source for r in runtime.requests.live(time.time())] == ["room_thermostat.bedroom"]
    await hass.config_entries.async_reload(boiler.entry_id)
    await hass.async_block_till_done()
    after = rt(hass, boiler)
    assert [r.source for r in after.requests.live(time.time())] == ["room_thermostat.bedroom"]
    assert after.requests.live(time.time() + 601) == []  # still expires on time


async def test_a_request_is_saved_without_waiting_for_unload(hass, boiler, fake_ebusd, hass_storage):
    """A power cut never unloads the integration, so a request must reach disk on its own."""
    from custom_components.ebus_boiler.store import STORE_KEY

    runtime = rt(hass, boiler)
    runtime.store.links["room_thermostat"] = Link("rt", "0.18.0")
    await hass.services.async_call(DOMAIN, "request_heat", {"source": "room_thermostat.office", "kind": "radiator",
                                                            "label": "Office"}, blocking=True)
    async_fire_time_changed(hass, dt_util.utcnow() + timedelta(seconds=11))
    await hass.async_block_till_done()
    saved = hass_storage[STORE_KEY]["data"].get("requests") or []
    assert [r["source"] for r in saved] == ["room_thermostat.office"]
