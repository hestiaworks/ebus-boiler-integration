"""The entities the boiler module creates, by their permanent unique ids."""

import pytest
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import entity_registry as er

from custom_components.ebus_boiler.const import DOMAIN
from custom_components.ebus_boiler.diagnostics import PROBLEM_KEYS

SUFFIXES = {
    "switch": ["control", "heating_allowed"],
    "number": ["hot_water"],
    "sensor": ["flow_temperature", "return_temperature", "flow_request", "flow_target", "pressure",
               "modulation", "status_code", "fault", "control_state", "starts_today"],
    "binary_sensor": ["flame"] + [f"problem_{k}" for k in PROBLEM_KEYS],
}


def entity_id(hass, entry, platform, suffix):
    return er.async_get(hass).async_get_entity_id(platform, DOMAIN, f"{entry.entry_id}_{suffix}")


async def test_entities_exist_with_unique_ids(hass, boiler):
    missing = [(p, s) for p, suffixes in SUFFIXES.items() for s in suffixes if not entity_id(hass, boiler, p, s)]
    assert missing == []


async def test_status_sensor_attributes(hass, boiler, fake_ebusd):
    fake_ebusd.values["Statenumber"] = "4"
    runtime = hass.data[DOMAIN][boiler.entry_id]
    await runtime.coordinator.async_fast_tick()
    await hass.async_block_till_done()
    state = hass.states.get(entity_id(hass, boiler, "sensor", "status_code"))
    assert state.state == "S.04"
    assert state.attributes["label"] == "Heating: burner on"
    assert state.attributes["phase"] == "heating"
    assert "explain" in state.attributes


async def test_problem_sensor_reports_severity(hass, boiler, fake_ebusd):
    fake_ebusd.values["WaterPressure"] = "0.5;ok"
    runtime = hass.data[DOMAIN][boiler.entry_id]
    await runtime.coordinator.async_minute_tick()
    await hass.async_block_till_done()
    state = hass.states.get(entity_id(hass, boiler, "binary_sensor", "problem_pressure_low"))
    assert state.state == "on"
    assert state.attributes["severity"] == "warning"
    assert state.attributes["title"] == "Water pressure low: 0.5 bar"
    assert hass.states.get(entity_id(hass, boiler, "binary_sensor", "problem_fault")).state == "off"


async def test_control_switch_persists_and_sends(hass, boiler, fake_ebusd):
    switch = entity_id(hass, boiler, "switch", "control")
    assert hass.states.get(switch).state == "off"
    await hass.services.async_call("switch", "turn_on", {"entity_id": switch}, blocking=True)
    runtime = hass.data[DOMAIN][boiler.entry_id]
    assert runtime.store.enabled is True
    assert fake_ebusd.writes == ["auto;42;45;-;0;0;0;0;0;0"]
    assert hass.states.get(switch).state == "on"


async def test_first_enable_marks_takeover(hass, boiler):
    switch = entity_id(hass, boiler, "switch", "control")
    await hass.services.async_call("switch", "turn_on", {"entity_id": switch}, blocking=True)
    assert hass.data[DOMAIN][boiler.entry_id].store.takeover_at is not None


async def test_control_refused_while_boiler_test_controls(hass, boiler, fake_ebusd):
    hass.states.async_set("switch.boiler_test_control_active", "on")
    switch = entity_id(hass, boiler, "switch", "control")
    with pytest.raises(HomeAssistantError, match="boiler_test"):
        await hass.services.async_call("switch", "turn_on", {"entity_id": switch}, blocking=True)
    assert fake_ebusd.writes == []


async def test_hot_water_number_saves_setting(hass, boiler):
    number = entity_id(hass, boiler, "number", "hot_water")
    await hass.services.async_call("number", "set_value", {"entity_id": number, "value": 50}, blocking=True)
    assert hass.data[DOMAIN][boiler.entry_id].store.settings.hot_water == 50
    assert hass.states.get(number).attributes["min"] == 35
    assert hass.states.get(number).attributes["max"] == 55


async def test_flow_request_sensor_shows_flow_and_requests(hass, boiler):
    runtime = hass.data[DOMAIN][boiler.entry_id]
    await hass.services.async_call("ebus_boiler", "link", {"domain": "room_thermostat", "entry_id": "rt", "version": "0.17.0"},
                                   blocking=True, return_response=True)
    await hass.services.async_call("switch", "turn_on", {"entity_id": entity_id(hass, boiler, "switch", "control")}, blocking=True)
    await hass.services.async_call("ebus_boiler", "request_heat", {
        "source": "room_thermostat.bedroom", "kind": "radiator", "label": "Bedroom", "reason": "0.6 °C below target"},
        blocking=True)
    runtime.coordinator.last_sent_at -= 60
    await runtime.coordinator.async_minute_tick()
    await hass.async_block_till_done()
    state = hass.states.get(entity_id(hass, boiler, "sensor", "flow_request"))
    assert float(state.state) == 40
    assert state.attributes["unit_of_measurement"] == "°C"
    [req] = state.attributes["requests"]
    assert (req["source"], req["kind"], req["flow"], req["label"]) == ("room_thermostat.bedroom", "radiator", 40, "Bedroom")
