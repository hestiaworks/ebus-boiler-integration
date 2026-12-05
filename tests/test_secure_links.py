"""Who may call the boiler, and the Linked modules section (heating-modules contract).

- request_heat / cancel_heat / link / unlink: refused for a non-admin user, allowed for an
  admin and for calls with no user (other modules, automations).
- Settings · Linked modules: ebus_boiler/links, and Unlink that lets go only once the other
  module has.
"""

import time

import pytest
from homeassistant.core import Context, SupportsResponse
from homeassistant.exceptions import ServiceValidationError, Unauthorized

from custom_components.ebus_boiler.const import DOMAIN
from custom_components.ebus_boiler.store import BoilerStore, Link


def runtime(hass, boiler):
    return hass.data[DOMAIN][boiler.entry_id]


async def link(hass, domain="room_thermostat", entry_id="rt", version="0.24.5", context=None):
    return await hass.services.async_call(DOMAIN, "link", {"domain": domain, "entry_id": entry_id, "version": version},
                                          blocking=True, return_response=True, context=context)


async def request(hass, source="room_thermostat.bedroom", context=None, **extra):
    await hass.services.async_call(DOMAIN, "request_heat", {"source": source, "kind": "radiator", "label": "Bedroom",
                                                            **extra}, blocking=True, context=context)


def live(hass, boiler):
    return sorted(r.source for r in runtime(hass, boiler).requests.live(0))


# --- who may call ----------------------------------------------------------------------------------

@pytest.mark.parametrize("service, data", [
    ("request_heat", {"source": "room_thermostat.bedroom", "kind": "radiator"}),
    ("cancel_heat", {"source": "room_thermostat.bedroom"}),
])
async def test_requests_refuse_a_non_admin_user(hass, boiler, hass_read_only_user, service, data):
    await link(hass)
    await request(hass)
    with pytest.raises(Unauthorized):
        await hass.services.async_call(DOMAIN, service, data, blocking=True,
                                       context=Context(user_id=hass_read_only_user.id))
    assert live(hass, boiler) == ["room_thermostat.bedroom"]


async def test_requests_allow_an_admin_and_an_internal_call(hass, boiler, hass_admin_user):
    await link(hass)
    await request(hass, context=Context(user_id=hass_admin_user.id))
    await request(hass, source="room_thermostat.kitchen")
    assert live(hass, boiler) == ["room_thermostat.bedroom", "room_thermostat.kitchen"]
    await hass.services.async_call(DOMAIN, "cancel_heat", {"source": "room_thermostat.kitchen"}, blocking=True,
                                   context=Context(user_id=hass_admin_user.id))
    assert live(hass, boiler) == ["room_thermostat.bedroom"]


async def test_an_unlinked_domain_is_still_refused(hass, boiler):
    with pytest.raises(ServiceValidationError, match="not linked"):
        await request(hass)


async def test_link_and_unlink_refuse_a_non_admin_user(hass, boiler, hass_read_only_user, hass_admin_user):
    user = Context(user_id=hass_read_only_user.id)
    with pytest.raises(Unauthorized):
        await link(hass, context=user)
    await link(hass, context=Context(user_id=hass_admin_user.id))
    with pytest.raises(Unauthorized):
        await hass.services.async_call(DOMAIN, "unlink", {"domain": "room_thermostat"}, blocking=True,
                                       return_response=True, context=user)
    assert "room_thermostat" in runtime(hass, boiler).store.links


async def test_link_answers_without_a_key(hass, boiler):
    assert await link(hass) == {"entry_id": boiler.entry_id, "version": "0.1.25"}
    assert not hass.services.has_service(DOMAIN, "rekey")


async def test_a_stored_link_key_is_dropped_on_load(hass, hass_storage):
    hass_storage[DOMAIN] = {"version": 1, "key": DOMAIN, "data": {"links": {
        "room_thermostat": {"entry_id": "rt", "version": "0.24.5", "link_key": "left-over"}}}}
    store = BoilerStore(hass)
    await store.async_load()
    assert store.links == {"room_thermostat": Link("rt", "0.24.5")}


# --- Settings · Linked modules ---------------------------------------------------------------------

def installed(monkeypatch, **versions):
    """Stand in for the loader's list of custom integrations installed now."""
    from types import SimpleNamespace

    from custom_components.ebus_boiler import linked_modules

    async def custom(hass):
        return {d: SimpleNamespace(version=v) for d, v in versions.items()}

    monkeypatch.setattr(linked_modules, "async_get_custom_components", custom)


async def ws(hass, hass_ws_client, **msg):
    client = await hass_ws_client(hass)
    await client.send_json({"id": 1, **msg})
    return await client.receive_json()


async def links_section(hass, hass_ws_client):
    message = await ws(hass, hass_ws_client, type="ebus_boiler/links")
    assert message["success"], message
    return message["result"]


async def test_links_section_counts_every_room_thermostat_request(hass, boiler, hass_ws_client, monkeypatch):
    installed(monkeypatch, room_thermostat="0.24.5", underfloor_heating="0.5.4")
    await link(hass)
    before = time.time()
    await request(hass)
    await request(hass, source="room_thermostat.forecast")
    result = await links_section(hass, hass_ws_client)
    assert result["self"] == DOMAIN and result["version"] == "0.1.25"
    rt, ufh = result["modules"]
    assert (rt["domain"], rt["state"], rt["version"], rt["needs"], rt["newer"]) == (
        "room_thermostat", "linked", "0.24.5", None, None)
    assert "keyed" not in rt
    assert rt["facts"]["count"] == 2 and rt["facts"]["at"] >= before  # the forecast counts, as on its page
    assert (ufh["state"], ufh["facts"]) == ("none", {"at": None, "flow": None})


async def test_links_section_floor_request(hass, boiler, hass_ws_client, monkeypatch):
    installed(monkeypatch, room_thermostat="0.24.5", underfloor_heating="0.5.4")
    runtime(hass, boiler).store.links["underfloor_heating"] = Link("ufh", "0.5.4")
    await hass.services.async_call(DOMAIN, "request_heat", {"source": "underfloor_heating.floor_minimum", "kind": "fixed",
                                                            "flow": 42}, blocking=True)
    _rt, ufh = (await links_section(hass, hass_ws_client))["modules"]
    assert (ufh["state"], ufh["facts"]["flow"]) == ("linked", 42)


async def test_links_section_not_installed_and_update_needed(hass, boiler, hass_ws_client, monkeypatch):
    installed(monkeypatch, room_thermostat="0.16.0")
    await link(hass)  # a link recorded earlier; the module installed now is too old to ask
    rt, ufh = (await links_section(hass, hass_ws_client))["modules"]
    assert (rt["state"], rt["version"], rt["needs"]) == ("update", "0.16.0", "0.17.0")
    assert (ufh["state"], ufh["version"]) == ("missing", None)


async def test_links_section_is_admin_only(hass, boiler, hass_ws_client, hass_admin_user):
    hass_admin_user.groups = []
    assert not (await ws(hass, hass_ws_client, type="ebus_boiler/links"))["success"]


async def test_unlink_lets_go_only_once_the_other_module_has(hass, boiler, hass_ws_client):
    await link(hass)

    async def refuses(call):
        raise ServiceValidationError("busy")

    hass.services.async_register("room_thermostat", "unlink", refuses, supports_response=SupportsResponse.ONLY)
    message = await ws(hass, hass_ws_client, type="ebus_boiler/unlink", domain="room_thermostat")
    assert not message["success"] and "busy" in message["error"]["message"]
    assert "room_thermostat" in runtime(hass, boiler).store.links


async def test_unlink_after_the_other_module_let_go(hass, boiler, hass_ws_client):
    await link(hass)
    told = []

    async def lets_go(call):
        told.append(dict(call.data))
        return {}

    hass.services.async_register("room_thermostat", "unlink", lets_go, supports_response=SupportsResponse.ONLY)
    assert (await ws(hass, hass_ws_client, type="ebus_boiler/unlink", domain="room_thermostat"))["success"]
    assert told == [{"domain": DOMAIN}]
    assert "room_thermostat" not in runtime(hass, boiler).store.links


async def test_unlink_of_a_module_that_is_gone(hass, boiler, hass_ws_client):
    await link(hass)
    assert (await ws(hass, hass_ws_client, type="ebus_boiler/unlink", domain="room_thermostat"))["success"]
    assert "room_thermostat" not in runtime(hass, boiler).store.links
