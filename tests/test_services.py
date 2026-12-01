"""The services the other heating modules call (heating-modules contract)."""

import pytest
from homeassistant.config_entries import ConfigEntryState
from homeassistant.exceptions import ServiceValidationError
from pytest_homeassistant_custom_component.common import MockConfigEntry

from custom_components.ebus_boiler.const import DOMAIN


async def link(hass, domain="room_thermostat", version="0.17.0", entry_id="rt"):
    return await hass.services.async_call(DOMAIN, "link", {"domain": domain, "entry_id": entry_id, "version": version},
                                          blocking=True, return_response=True)


async def request(hass, source="room_thermostat.bedroom", **extra):
    await hass.services.async_call(DOMAIN, "request_heat", {"source": source, "kind": "radiator", "label": "Bedroom",
                                                             "reason": "cold", **extra}, blocking=True)


async def test_link_returns_entry_and_version(hass, boiler):
    response = await link(hass)
    assert response == {"entry_id": boiler.entry_id, "version": "0.1.20"}
    assert hass.data[DOMAIN][boiler.entry_id].store.links["room_thermostat"].entry_id == "rt"


async def test_link_refuses_old_version(hass, boiler):
    with pytest.raises(ServiceValidationError, match="0.17.0"):
        await link(hass, version="0.16.8")
    assert hass.data[DOMAIN][boiler.entry_id].store.links == {}


async def test_request_heat_from_linked_domain(hass, boiler):
    await link(hass)
    await request(hass)
    [live] = hass.data[DOMAIN][boiler.entry_id].requests.live(0)
    assert live.source == "room_thermostat.bedroom"


async def test_request_heat_from_unlinked_domain_errors_and_logs_once(hass, boiler, caplog):
    for _ in range(3):
        with pytest.raises(ServiceValidationError, match="not linked"):
            await request(hass)
    assert caplog.text.count("room_thermostat is not linked") == 1


async def test_fixed_needs_flow(hass, boiler):
    await link(hass, domain="underfloor_heating", version="0.1.0", entry_id="ufh")
    with pytest.raises(ServiceValidationError):
        await hass.services.async_call(DOMAIN, "request_heat", {"source": "underfloor_heating.floor_minimum",
                                                                 "kind": "fixed", "label": "Floor minimum",
                                                                 "reason": "loops open"}, blocking=True)


async def test_cancel_heat(hass, boiler):
    await link(hass)
    await request(hass)
    await hass.services.async_call(DOMAIN, "cancel_heat", {"source": "room_thermostat.bedroom"}, blocking=True)
    assert hass.data[DOMAIN][boiler.entry_id].requests.live(0) == []


async def test_unlink_drops_requests_of_that_domain(hass, boiler):
    await link(hass)
    await request(hass)
    await hass.services.async_call(DOMAIN, "unlink", {"domain": "room_thermostat"}, blocking=True, return_response=True)
    runtime = hass.data[DOMAIN][boiler.entry_id]
    assert runtime.store.links == {}
    assert runtime.requests.live(0) == []


async def test_link_drops_when_other_entry_removed(hass, boiler):
    other = MockConfigEntry(domain="room_thermostat", data={})
    other.add_to_hass(hass)
    await link(hass, entry_id=other.entry_id)
    await hass.config_entries.async_remove(other.entry_id)
    await hass.async_block_till_done()
    assert hass.data[DOMAIN][boiler.entry_id].store.links == {}
    assert boiler.state is ConfigEntryState.LOADED


async def test_import_history_refuses_paths_outside_the_allowlist(hass, boiler):
    with pytest.raises(ServiceValidationError, match="allowed"):
        await hass.services.async_call(DOMAIN, "import_history", {"path": "/etc/passwd"}, blocking=True,
                                       return_response=True)


async def test_flow_change_is_logged(hass, boiler):
    from homeassistant.helpers import entity_registry as er

    switch = er.async_get(hass).async_get_entity_id("switch", DOMAIN, f"{boiler.entry_id}_control")
    await hass.services.async_call("switch", "turn_on", {"entity_id": switch}, blocking=True)
    [entry] = hass.data[DOMAIN][boiler.entry_id].store.log
    assert entry.what == "Flow sent 42 °C"


async def test_request_heat_takes_a_minimum_flow_on_a_radiator_request(hass, boiler):
    await link(hass)
    await request(hass, source="room_thermostat.forecast", flow=44)
    runtime = hass.data[DOMAIN][boiler.entry_id]
    [live] = runtime.requests.live(0)
    assert live.flow == 44
    [resolved] = runtime.coordinator.resolved(0)
    assert resolved.flow == 44


@pytest.mark.parametrize("flow", [19, 76])
async def test_request_heat_refuses_a_flow_out_of_range(hass, boiler, flow):
    import voluptuous as vol

    await link(hass)
    with pytest.raises(vol.Invalid):
        await request(hass, source="room_thermostat.forecast", flow=flow)
