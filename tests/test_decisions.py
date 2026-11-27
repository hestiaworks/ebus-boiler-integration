"""The decision log: what changed, and why, in plain words."""

from custom_components.ebus_boiler.control import Command, Resolved
from custom_components.ebus_boiler.decisions import describe_flow_change


def test_flow_change_logged_with_reason():
    what, why = describe_flow_change(
        Command(40, 45, False), Command(42, 45, False),
        [Resolved("room_thermostat.bath_floor", "floor", None),
         Resolved("underfloor_heating.floor_minimum", "fixed", 42),
         Resolved("room_thermostat.bedroom", "radiator", 40)],
        {"underfloor_heating.floor_minimum": "Floor minimum", "room_thermostat.bedroom": "Bedroom",
         "room_thermostat.bath_floor": "Bathroom floor"},
        linked=True,
    )
    assert what == "Flow sent 40 → 42 °C"
    assert why == "Floor minimum asked 42 °C; Bedroom asked 40 °C. Highest wins"


def test_space_heating_off_logged():
    what, why = describe_flow_change(Command(40, 45, False), Command(30, 45, True), [], {}, linked=True)
    assert what == "Space heating off"
    assert why == "Nothing is asking for heat"


def test_unlinked_fallback_logged():
    what, why = describe_flow_change(None, Command(42, 45, False), [], {}, linked=False)
    assert what == "Flow sent 42 °C"
    assert why == "Nothing is linked, so the flow for no linked module is sent"


def test_single_request():
    what, why = describe_flow_change(Command(30, 45, True), Command(40, 45, False),
                                     [Resolved("room_thermostat.bedroom", "radiator", 40)],
                                     {"room_thermostat.bedroom": "Bedroom"}, linked=True)
    assert (what, why) == ("Flow sent 30 → 40 °C", "Bedroom asked 40 °C")


async def test_log_writes_store_and_logbook(hass):
    from custom_components.ebus_boiler.decisions import log
    from custom_components.ebus_boiler.store import BoilerStore

    store = BoilerStore(hass)
    await store.async_load()
    log(hass, store, "Flow sent 40 → 42 °C", "Highest wins", "Boiler", now=100.0)
    [entry] = store.log
    assert (entry.t, entry.what, entry.source) == (100.0, "Flow sent 40 → 42 °C", "Boiler")
