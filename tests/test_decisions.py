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
    # Rooms never ask for a temperature; only a fixed request (the floor minimum) does.
    assert why == "Floor minimum needs at least 42 °C, the most of any request. Bathroom floor and Bedroom also want heat"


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
    assert (what, why) == ("Flow sent 30 → 40 °C", "Bedroom wants heat; radiator rooms get the radiator flow, 40 °C")


def test_two_radiator_rooms():
    _, why = describe_flow_change(None, Command(40, 45, False),
                                  [Resolved("room_thermostat.bedroom", "radiator", 40), Resolved("room_thermostat.office", "radiator", 40)],
                                  {"room_thermostat.bedroom": "Bedroom", "room_thermostat.office": "Office"}, linked=True)
    assert why == "Bedroom and Office want heat; radiator rooms get the radiator flow, 40 °C"
    assert "asked" not in why


def test_adaptive_step_names_the_slow_room():
    _, why = describe_flow_change(Command(40, 45, False), Command(44, 45, False),
                                  [Resolved("room_thermostat.bedroom", "radiator", 44)], {"room_thermostat.bedroom": "Bedroom"},
                                  linked=True, base=40)
    assert why == "Bedroom is warming slowly, so the flow was raised to 44 °C"


async def test_log_writes_store_and_logbook(hass):
    from custom_components.ebus_boiler.decisions import log
    from custom_components.ebus_boiler.store import BoilerStore

    store = BoilerStore(hass)
    await store.async_load()
    log(hass, store, "Flow sent 40 → 42 °C", "Highest wins", "Boiler", now=100.0)
    [entry] = store.log
    assert (entry.t, entry.what, entry.source) == (100.0, "Flow sent 40 → 42 °C", "Boiler")


def test_manual_flow_change_says_manual():
    from custom_components.ebus_boiler.control import Command, Resolved
    from custom_components.ebus_boiler.decisions import describe_flow_change

    what, why = describe_flow_change(Command(42, 45, False), Command(38, 45, False),
                                     [Resolved("room_thermostat.bedroom", "radiator", 40)], {"room_thermostat.bedroom": "Bedroom"},
                                     True, 40, manual=True)
    assert (what, why) == ("Flow sent 42 → 38 °C", "Manual flow from Settings; Bedroom wants heat")
