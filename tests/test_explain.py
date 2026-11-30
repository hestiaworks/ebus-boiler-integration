"""Who wants heat, and why the boiler sends the flow it sends."""

from custom_components.ebus_boiler.control import Adaptive, Command, Resolved, Settings
from custom_components.ebus_boiler.explain import who_wants_heat
from custom_components.ebus_boiler.requests import Request

S = Settings()


def req(source, kind, label, flow=None):
    return Request(source, kind, flow, None, label, "", 1e12)


ROOMS = {"room_thermostat.bedroom": {"temperature": 19.8, "target": 19.5, "action": "heating"}}


def test_radiators_at_the_base_flow_say_so_and_name_no_temperature():
    live = [req("room_thermostat.bedroom", "radiator", "Bedroom"), req("room_thermostat.office", "radiator", "Office")]
    resolved = [Resolved(r.source, "radiator", 40) for r in live]
    w = who_wants_heat(live, resolved, ROOMS, S, Command(40, 45, False), enabled=True, linked=True, outdoor=None)
    assert w["flow"] == "40 °C"
    assert w["why"] == "Radiator rooms get the radiator flow, 40 °C (set in Settings)."
    assert w["summary"] == "2 asking · sending 40 °C"
    bedroom = w["rows"][0]
    assert (bedroom["name"], bedroom["source"], bedroom["note"]) == ("Bedroom", "radiators", "asks for 40 °C")
    assert bedroom["highest"] is False  # every radiator room asks the same: nothing stands out
    assert (bedroom["temperature"], bedroom["target"], bedroom["action"]) == (19.8, 19.5, "heating")


def test_a_fixed_request_that_wins_is_named():
    live = [req("underfloor_heating.floor_minimum", "fixed", "Floor loops", 42), req("room_thermostat.bedroom", "radiator", "Bedroom")]
    resolved = [Resolved(live[0].source, "fixed", 42), Resolved(live[1].source, "radiator", 40)]
    w = who_wants_heat(live, resolved, ROOMS, S, Command(42, 45, False), enabled=True, linked=True, outdoor=None)
    assert w["why"] == "Floor loops needs at least 42 °C, the most of any request. Radiator rooms on their own would get the radiator flow, 40 °C."
    assert w["rows"][0]["note"] == "asks for 42 °C" and w["rows"][0]["highest"] is True
    assert w["rows"][1]["note"] == "asks for 40 °C" and w["rows"][1]["highest"] is False


def test_an_adaptive_step_names_the_slow_room():
    live = [req("room_thermostat.bedroom", "radiator", "Bedroom")]
    w = who_wants_heat(live, [Resolved(live[0].source, "radiator", 44)], ROOMS, S, Command(44, 45, False),
                       enabled=True, linked=True, outdoor=None)
    assert w["why"] == "Bedroom is warming slowly, so adaptive flow raised it to 44 °C."
    assert w["rows"][0]["note"] == "asks for 44 °C · warming slowly"


def test_floor_rooms_only():
    live = [req("room_thermostat.bathroom_floor", "floor", "Bathroom floor")]
    w = who_wants_heat(live, [Resolved(live[0].source, "floor", None)], {}, S, Command(30, 45, False),
                       enabled=True, linked=True, outdoor=None)
    assert w["why"] == "Only floor rooms are asking; the floor loops bring their heat. The lowest flow, 30 °C, is sent."
    assert w["rows"][0]["source"] == "floor"


def test_nobody_asking_and_heating_off():
    w = who_wants_heat([], [], {}, S, Command(30, 45, True), enabled=True, linked=True, outdoor=None)
    assert (w["flow"], w["why"], w["summary"]) == ("no heating", "Nobody is asking for heat, so space heating is off.", "nobody asking")


def test_control_off_and_nothing_linked():
    w = who_wants_heat([], [], {}, S, None, enabled=False, linked=True, outdoor=None)
    assert w["why"] == "Control is off: the boiler runs on its own settings."
    w = who_wants_heat([], [], {}, S, Command(42, 45, False), enabled=True, linked=False, outdoor=None)
    assert w["why"] == "Nothing is linked, so the fixed flow from Settings, 42 °C, is sent."


def test_a_clamped_flow_says_so():
    live = [req("underfloor_heating.floor_minimum", "fixed", "Floor loops", 60)]
    w = who_wants_heat(live, [Resolved(live[0].source, "fixed", 60)], {}, S, Command(55, 45, False),
                       enabled=True, linked=True, outdoor=None)
    assert w["why"].endswith("Limited to 55 °C, your highest flow.")


def test_rooms_not_asking_are_listed_too():
    live = [req("room_thermostat.bedroom", "radiator", "Bedroom")]
    others = [
        {"id": "bedroom", "name": "Bedroom", "source": "radiators", "temperature": 19.8, "target": 19.5, "action": "heating", "mode": "heat"},
        {"id": "office", "name": "Office", "source": "radiators", "temperature": 21.1, "target": 21, "action": "idle", "mode": "heat"},
        {"id": "toilet", "name": "Toilet", "source": "floor", "temperature": 19.4, "target": None, "action": "off", "mode": "off"},
    ]
    w = who_wants_heat(live, [Resolved(live[0].source, "radiator", 40)], ROOMS, S, Command(40, 45, False),
                       enabled=True, linked=True, outdoor=None, others=others)
    assert [r["name"] for r in w["rows"]] == ["Bedroom", "Office", "Toilet"]
    assert [r["asking"] for r in w["rows"]] == [True, False, False]
    office, toilet = w["rows"][1], w["rows"][2]
    assert (office["temperature"], office["target"], office["source"], office["state"]) == (21.1, 21, "radiators", "not_asking")
    assert toilet["state"] == "off"
    assert w["summary"] == "1 asking, 2 rooms not · sending 40 °C"


def test_a_floor_room_asking_is_not_listed_twice():
    live = [req("room_thermostat.bathroom_floor", "floor", "Bathroom")]
    others = [{"id": "bathroom", "name": "Bathroom", "source": "floor", "temperature": 23.4, "target": 22, "action": "heating", "mode": "heat"}]
    w = who_wants_heat(live, [Resolved(live[0].source, "floor", None)], {}, S, Command(30, 45, False),
                       enabled=True, linked=True, outdoor=None, others=others)
    assert [r["name"] for r in w["rows"]] == ["Bathroom"]
    assert w["rows"][0]["temperature"] == 23.4


def test_manual_flow_is_explained():
    from dataclasses import replace

    live = [req("underfloor_heating.floor_minimum", "fixed", "Floor loops", 42)]
    s = replace(S, flow_mode="manual", flow_manual=38)
    w = who_wants_heat(live, [Resolved(live[0].source, "fixed", 42)], {}, s, Command(38, 45, False),
                       enabled=True, linked=True, outdoor=None)
    assert w["why"] == "Manual: 38 °C, set in Settings, is sent whenever anything wants heat."
    assert w["rows"][0]["note"] is None and w["rows"][0]["highest"] is False


def test_a_floor_room_asks_for_floor_heat():
    live = [req("room_thermostat.bath_floor", "floor", "Bathroom")]
    w = who_wants_heat(live, [Resolved(live[0].source, "floor", None)], {}, S, Command(30, 45, False),
                       enabled=True, linked=True, outdoor=None)
    assert w["rows"][0]["note"] == "asks for floor heat"


def test_a_request_with_a_minimum_flow_says_at_least():
    live = [req("room_thermostat.forecast", "radiator", "Forecast: cold night", 44),
            req("room_thermostat.bedroom", "radiator", "Bedroom")]
    resolved = [Resolved(live[0].source, "radiator", 44), Resolved(live[1].source, "radiator", 40)]
    w = who_wants_heat(live, resolved, ROOMS, S, Command(44, 45, False), enabled=True, linked=True, outdoor=None)
    assert w["rows"][0]["note"] == "asks for at least 44 °C"
    assert w["rows"][0]["highest"] is True
    assert w["rows"][1]["note"] == "asks for 40 °C"
    assert w["why"] == "Forecast: cold night asks for at least 44 °C, the most of any request."


def test_a_minimum_below_the_radiator_flow_still_says_at_least():
    live = [req("room_thermostat.forecast", "radiator", "Forecast: cold night", 35)]
    w = who_wants_heat(live, [Resolved(live[0].source, "radiator", 40)], ROOMS, S, Command(40, 45, False),
                       enabled=True, linked=True, outdoor=None)
    assert w["rows"][0]["note"] == "asks for at least 35 °C · 40 °C"
    assert w["why"] == "Radiator rooms get the radiator flow, 40 °C (set in Settings)."
