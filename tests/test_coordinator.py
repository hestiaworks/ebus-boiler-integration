"""The coordinator against a fake ebusd: sending, falling back, restarts, starts."""

from dataclasses import replace

import pytest

from custom_components.ebus_boiler.coordinator import BoilerCoordinator
from custom_components.ebus_boiler.ebusd import EbusdClient
from custom_components.ebus_boiler.requests import Requests
from custom_components.ebus_boiler.store import BoilerStore, Link


async def make(hass, fake, enabled=True, restart="resume", linked=False):
    store = BoilerStore(hass)
    await store.async_load()
    store.enabled = enabled
    store.settings = replace(store.settings, restart=restart)
    if linked:
        store.links["room_thermostat"] = Link("rt", "0.17.0")
    coordinator = BoilerCoordinator(hass, EbusdClient("127.0.0.1", fake.port, timeout=1), store, Requests(), timers=False)
    return coordinator


async def test_sends_every_60s_when_enabled(hass, fake_ebusd):
    c = await make(hass, fake_ebusd)
    await c.async_start(now=0)
    assert fake_ebusd.writes == ["auto;42;45;-;0;0;0;0;0;0"]
    await c.async_minute_tick(now=60)
    assert len(fake_ebusd.writes) == 2
    assert c.state(60) == "controlled"


async def test_nothing_sent_when_disabled(hass, fake_ebusd):
    c = await make(hass, fake_ebusd, enabled=False)
    await c.async_start(now=0)
    await c.async_minute_tick(now=60)
    assert fake_ebusd.writes == []
    assert c.state(60) == "own_settings"


async def test_send_redefines_after_ebusd_restart(hass, fake_ebusd):
    c = await make(hass, fake_ebusd)
    await c.async_start(now=0)
    fake_ebusd.restart()
    await c.async_minute_tick(now=60)
    assert len(fake_ebusd.writes) == 2
    assert sum(cmd.startswith("define") for cmd in fake_ebusd.commands) == 2
    assert c.state(60) == "controlled"


async def test_start_with_ebusd_unreachable_then_recovers(hass, fake_ebusd):
    port = fake_ebusd.port
    await fake_ebusd.stop()
    c = await make(hass, fake_ebusd, enabled=True)
    await c.async_start(now=0)
    assert c.enabled is True
    assert c.state(0) == "falling_back"
    await fake_ebusd.start(port)
    await c.async_minute_tick(now=60)
    assert c.state(60) == "controlled"
    assert len(fake_ebusd.writes) == 1


async def test_falling_back_after_three_minutes(hass, fake_ebusd):
    c = await make(hass, fake_ebusd)
    await c.async_start(now=0)
    await fake_ebusd.stop()
    await c.async_minute_tick(now=60)
    await c.async_minute_tick(now=120)
    assert c.state(120) == "controlled"
    await c.async_minute_tick(now=180)
    assert c.state(180) == "falling_back"
    assert c.enabled is True


async def test_ebusd_blip_keeps_enabled_state(hass, fake_ebusd):
    c = await make(hass, fake_ebusd, enabled=True, restart="always_off")
    await c.async_start(now=0)
    assert c.enabled is False  # the restart rule, applied once at start
    await c.async_set_enabled(True, now=10)
    port = fake_ebusd.port
    await fake_ebusd.stop()
    await c.async_minute_tick(now=70)
    await fake_ebusd.start(port)
    await c.async_minute_tick(now=130)
    assert c.enabled is True
    assert c.state(130) == "controlled"


async def test_restart_rule_applied_on_start(hass, fake_ebusd):
    c = await make(hass, fake_ebusd, enabled=False, restart="always_on")
    await c.async_start(now=0)
    assert c.enabled is True
    assert c.store.enabled is True


async def test_request_change_sends_once_within_15s(hass, fake_ebusd):
    c = await make(hass, fake_ebusd, linked=True)
    await c.async_start(now=0)
    assert fake_ebusd.writes == ["auto;30;45;-;1;0;0;0;0;0"]  # linked, nobody asking
    c.requests.upsert("room_thermostat.bedroom", "radiator", None, None, "Bedroom", "cold", 600, 5, {"room_thermostat"})
    await c.async_request_changed(now=5)
    assert len(fake_ebusd.writes) == 1
    await c.async_request_changed(now=20)
    assert fake_ebusd.writes[-1] == "auto;40;45;-;0;0;0;0;0;0"
    await c.async_request_changed(now=25)
    assert len(fake_ebusd.writes) == 2


async def test_read_failure_marks_only_that_value_stale(hass, fake_ebusd):
    del fake_ebusd.values["FlowTemp"]
    c = await make(hass, fake_ebusd)
    await c.async_fast_tick(now=0)
    assert c.snapshot.flow is None
    assert "FlowTemp" in c.snapshot.stale
    assert c.snapshot.status == "S.00"
    assert c.snapshot.ret == 30.0


async def test_fast_ticks_record_a_start(hass, fake_ebusd):
    c = await make(hass, fake_ebusd)
    for i, code in enumerate(["3", "4", "4", "4", "7"]):
        fake_ebusd.values["Statenumber"] = code
        await c.async_fast_tick(now=1000 + i * 10)
    [start] = c.store.starts
    assert (start.kind, start.duration_s) == ("heating", 30)
    assert c.today().starts_heating == 1


async def test_minute_tick_reads_fault_and_pressure(hass, fake_ebusd):
    fake_ebusd.values["Currenterror"] = "22;-;-;-;-"
    fake_ebusd.values["WaterPressure"] = "0.42;ok"
    c = await make(hass, fake_ebusd, enabled=False)
    await c.async_minute_tick(now=0)
    assert c.snapshot.fault == "F.22"
    assert c.snapshot.pressure == pytest.approx(0.42)
    assert [p.key for p in c.problems(0)][:2] == ["fault", "pressure_low"]


async def test_a_burn_in_progress_counts_today(hass, fake_ebusd):
    c = await make(hass, fake_ebusd)
    for i, code in enumerate(["3", "4", "4"]):
        fake_ebusd.values["Statenumber"] = code
        await c.async_fast_tick(now=1000 + i * 10)
    assert c.today().starts_heating == 1
    assert c.store.starts == []  # recorded only when the burn ends
