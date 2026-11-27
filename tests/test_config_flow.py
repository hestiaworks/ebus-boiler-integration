"""Adding the boiler: where ebusd is, and proof that it answers."""

from homeassistant import config_entries
from homeassistant.data_entry_flow import FlowResultType
from pytest_homeassistant_custom_component.common import MockConfigEntry

from custom_components.ebus_boiler.const import DEFAULT_HOST, DEFAULT_PORT, DOMAIN


async def _start(hass):
    return await hass.config_entries.flow.async_init(DOMAIN, context={"source": config_entries.SOURCE_USER})


async def test_flow_defaults_host_and_port(hass):
    result = await _start(hass)
    assert result["type"] == FlowResultType.FORM
    defaults = {str(k): k.default() for k in result["data_schema"].schema}
    assert defaults == {"host": DEFAULT_HOST, "port": DEFAULT_PORT}


async def test_flow_tests_connection(hass, fake_ebusd):
    result = await _start(hass)
    result = await hass.config_entries.flow.async_configure(
        result["flow_id"], {"host": "127.0.0.1", "port": fake_ebusd.port})
    assert result["type"] == FlowResultType.CREATE_ENTRY
    assert result["data"] == {"host": "127.0.0.1", "port": fake_ebusd.port}
    await hass.async_block_till_done()
    await hass.config_entries.async_unload(result["result"].entry_id)


async def test_flow_unreachable(hass, socket_enabled):
    result = await _start(hass)
    result = await hass.config_entries.flow.async_configure(result["flow_id"], {"host": "127.0.0.1", "port": 1})
    assert result["type"] == FlowResultType.FORM
    assert result["errors"] == {"base": "cannot_connect"}


async def test_single_instance(hass):
    MockConfigEntry(domain=DOMAIN, unique_id=DOMAIN, data={}).add_to_hass(hass)
    result = await _start(hass)
    assert result["type"] == FlowResultType.ABORT
    assert result["reason"] == "already_configured"
