"""What the boiler page asks for over the websocket."""

import time
from dataclasses import replace
from datetime import date, timedelta

from homeassistant.helpers import entity_registry as er

from custom_components.ebus_boiler.const import DOMAIN
from custom_components.ebus_boiler.stats import Day
from custom_components.ebus_boiler.store import Link


def rt(hass, boiler):
    return hass.data[DOMAIN][boiler.entry_id]


async def ask(client, n, type_, **data):
    await client.send_json({"id": n, "type": f"ebus_boiler/{type_}", **data})
    message = await client.receive_json()
    assert message["success"], message
    return message["result"]


async def test_subscribe_sends_now_and_updates(hass, boiler, fake_ebusd, hass_ws_client):
    client = await hass_ws_client(hass)
    await client.send_json({"id": 1, "type": "ebus_boiler/subscribe"})
    assert (await client.receive_json())["success"]
    first = (await client.receive_json())["event"]
    assert set(first) >= {"now", "control", "requests", "diagnostics", "house", "ufh", "rooms", "chart", "log"}
    assert first["control"]["state"] in ("controlled", "own_settings", "falling_back")
    assert first["ufh"] is None  # underfloor heating not linked
    fake_ebusd.values["Statenumber"] = "4"
    await rt(hass, boiler).coordinator.async_fast_tick()
    update = (await client.receive_json())["event"]
    assert update["now"]["status"] == {"code": "S.04", "label": "Heating: burner on", "phase": "heating",
                                        "explain": update["now"]["status"]["explain"]}


async def test_house_sentence_names_who_asks(hass, boiler, hass_ws_client):
    runtime = rt(hass, boiler)
    runtime.store.links["room_thermostat"] = Link("rt", "0.17.0")
    runtime.requests.upsert("room_thermostat.bedroom", "radiator", None, None, "Bedroom", "0.6 °C below target",
                            600, time.time(), {"room_thermostat"})
    client = await hass_ws_client(hass)
    await client.send_json({"id": 1, "type": "ebus_boiler/subscribe"})
    await client.receive_json()
    event = (await client.receive_json())["event"]
    assert event["house"]["detail"].startswith("Bedroom is asking for heat")
    [req] = event["requests"]
    assert (req["label"], req["flow"], req["winner"]) == ("Bedroom", 40, True)


async def test_settings_roundtrip_and_validation(hass, boiler, hass_ws_client):
    client = await hass_ws_client(hass)
    settings = await ask(client, 1, "settings/get")
    assert settings["hot_water"] == 45 and settings["restart"] == "resume"
    settings["hot_water"] = 50
    settings["adaptive"]["enabled"] = True
    saved = await ask(client, 2, "settings/save", settings=settings)
    assert saved["hot_water"] == 50
    assert rt(hass, boiler).store.settings.adaptive.enabled is True
    bad = {**settings, "flow_low": 60, "flow_high": 50}
    await client.send_json({"id": 3, "type": "ebus_boiler/settings/save", "settings": bad})
    message = await client.receive_json()
    assert not message["success"]
    assert "flow" in message["error"]["message"].lower()


async def test_codes(hass, boiler, hass_ws_client):
    client = await hass_ws_client(hass)
    codes = await ask(client, 1, "codes")
    assert codes["status"]["S.04"]["label"] == "Heating: burner on"
    assert codes["fault"]["F.22"]["who"] == "you"


def a_day(d, heating, source="module"):
    return Day(d, heating, 10, 0, 100, 20, 0.1, 0.5, 34, 15, 40, None, source != "module", source)


async def test_compare_defaults_to_before_module_for_60_days(hass, boiler, hass_ws_client):
    runtime = rt(hass, boiler)
    today = date.today()
    takeover = today - timedelta(days=10)
    runtime.store.takeover_at = time.mktime(takeover.timetuple())
    for i in range(1, 30):
        d = today - timedelta(days=i)
        runtime.store.days[d.isoformat()] = a_day(d.isoformat(), 20 if d < takeover else 10,
                                                  "boiler_test" if d < takeover else "module")
    client = await hass_ws_client(hass)
    result = await ask(client, 1, "history", range="7d")
    assert result["compare"] == "before_module"
    assert result["kpis"]["heating_starts_per_day"] == 10
    assert result["base_kpis"]["heating_starts_per_day"] == 20
    assert result["takeover_at"] == runtime.store.takeover_at
    assert len(result["starts_per_day"]) == 7
    assert result["heat_split"] is None


async def test_history_previous_period(hass, boiler, hass_ws_client):
    runtime = rt(hass, boiler)
    today = date.today()
    for i in range(1, 15):
        d = (today - timedelta(days=i)).isoformat()
        runtime.store.days[d] = a_day(d, 5 if i <= 7 else 9)
    client = await hass_ws_client(hass)
    result = await ask(client, 1, "history", range="7d", compare="previous")
    assert result["base_kpis"]["heating_starts_per_day"] == 9


async def test_link_calls_the_other_module(hass, boiler, hass_ws_client):
    calls = []

    async def other_link(call):
        calls.append(dict(call.data))
        return {"entry_id": "rt-entry", "version": "0.17.0"}

    from homeassistant.core import SupportsResponse
    hass.services.async_register("room_thermostat", "link", other_link, supports_response=SupportsResponse.ONLY)
    client = await hass_ws_client(hass)
    await ask(client, 1, "link", domain="room_thermostat")
    assert calls == [{"domain": "ebus_boiler", "entry_id": boiler.entry_id, "version": "0.1.16"}]
    assert rt(hass, boiler).store.links["room_thermostat"] == Link("rt-entry", "0.17.0")


async def test_link_missing_module_errors(hass, boiler, hass_ws_client):
    client = await hass_ws_client(hass)
    await client.send_json({"id": 1, "type": "ebus_boiler/link", "domain": "underfloor_heating"})
    message = await client.receive_json()
    assert not message["success"]
    assert "not installed" in message["error"]["message"]


async def test_control_toggle(hass, boiler, fake_ebusd, hass_ws_client):
    client = await hass_ws_client(hass)
    await ask(client, 1, "control", enabled=True)
    assert rt(hass, boiler).store.enabled is True
    assert fake_ebusd.writes


async def test_history_base_burns_from_previous_period(hass, boiler, hass_ws_client):
    from custom_components.ebus_boiler.stats import Start

    runtime = rt(hass, boiler)
    now = time.time()
    runtime.store.starts = [Start(now - 10 * 86400, now - 10 * 86400 + 180, "heating", 180, 40, 35, 42),
                            Start(now - 3 * 86400, now - 3 * 86400 + 1200, "heating", 1200, 40, 35, 42)]
    client = await hass_ws_client(hass)
    result = await ask(client, 1, "history", range="7d", compare="previous")
    assert result["burns"]["over_15"] == 1.0
    assert result["base_burns"]["under_5"] == 1.0
    result = await ask(client, 2, "history", range="7d", compare=None)
    assert result["base_burns"] is None


async def test_subscribe_explains_who_wants_heat(hass, boiler, hass_ws_client):
    runtime = rt(hass, boiler)
    runtime.store.links["room_thermostat"] = Link("rt", "0.17.0")
    runtime.store.enabled = True
    from custom_components.ebus_boiler.control import Command
    runtime.coordinator.last_command = Command(40, 45, False)
    runtime.requests.upsert("room_thermostat.bedroom", "radiator", None, None, "Bedroom", "", 600, time.time(), {"room_thermostat"})
    client = await hass_ws_client(hass)
    await client.send_json({"id": 1, "type": "ebus_boiler/subscribe"})
    await client.receive_json()
    who = (await client.receive_json())["event"]["who"]
    assert who["flow"] == "40 °C"
    assert who["why"].startswith("Radiator rooms get the radiator flow")
    assert who["rows"][0]["name"] == "Bedroom" and who["rows"][0]["note"] == "asks for 40 °C"


async def test_history_any_range_with_previous_of_same_length(hass, boiler, hass_ws_client):
    runtime = rt(hass, boiler)
    today = date.today()
    for i in range(0, 20):
        d = (today - timedelta(days=i)).isoformat()
        runtime.store.days[d] = a_day(d, 4 if i < 3 else 8)
    s, e = (today - timedelta(days=2)).isoformat(), today.isoformat()
    client = await hass_ws_client(hass)
    result = await ask(client, 1, "history", start=s, end=e, compare="previous")
    assert result["range"] == [s, e]
    assert len(result["starts_per_day"]) == 3
    assert result["base_range"] == [(today - timedelta(days=5)).isoformat(), (today - timedelta(days=3)).isoformat()]
    assert result["base_kpis"]["heating_starts_per_day"] == 8
    assert result["first_day"] == (today - timedelta(days=19)).isoformat()


async def test_history_custom_comparison_range(hass, boiler, hass_ws_client):
    runtime = rt(hass, boiler)
    today = date.today()
    for i in range(0, 20):
        d = (today - timedelta(days=i)).isoformat()
        runtime.store.days[d] = a_day(d, 6 if i >= 15 else 2)
    cs, ce = (today - timedelta(days=19)).isoformat(), (today - timedelta(days=15)).isoformat()
    client = await hass_ws_client(hass)
    result = await ask(client, 1, "history", start=today.isoformat(), end=today.isoformat(),
                       compare="custom", compare_start=cs, compare_end=ce)
    assert result["compare"] == "custom"
    assert result["base_range"] == [cs, ce]
    assert result["base_kpis"]["heating_starts_per_day"] == 6
    result = await ask(client, 2, "history", start=today.isoformat(), end=today.isoformat(), compare="none")
    assert result["compare"] == "none" and result["base_kpis"] is None and result["base_range"] is None


async def test_history_future_end_is_today_and_reversed_dates_swap(hass, boiler, hass_ws_client):
    today = date.today()
    client = await hass_ws_client(hass)
    result = await ask(client, 1, "history", start=today.isoformat(), end=(today + timedelta(days=5)).isoformat())
    assert result["range"] == [today.isoformat(), today.isoformat()]
    result = await ask(client, 2, "history", start=today.isoformat(), end=(today - timedelta(days=3)).isoformat())
    assert result["range"] == [(today - timedelta(days=3)).isoformat(), today.isoformat()]


async def test_history_bad_dates_are_an_error_not_a_crash(hass, boiler, hass_ws_client):
    client = await hass_ws_client(hass)
    for n, data in enumerate([{"start": "28 Nov", "end": "2026-11-28"},
                              {"start": "2026-11-20", "end": "2026-11-21", "compare": "custom"}], 1):
        await client.send_json({"id": n, "type": "ebus_boiler/history", **data})
        message = await client.receive_json()
        assert not message["success"], data


async def test_chart_for_today_falls_back_to_the_live_chart(hass, boiler, hass_ws_client):
    runtime = rt(hass, boiler)
    now = time.time()
    runtime.coordinator.chart.extend([{"t": now - 120, "flow": 40, "ret": 35, "set": 40, "mod": 0, "status": "S.00", "phase": "idle"},
                                      {"t": now - 60, "flow": 41, "ret": 35, "set": 40, "mod": 0, "status": "S.00", "phase": "idle"}])
    today = date.today().isoformat()
    client = await hass_ws_client(hass)
    result = await ask(client, 1, "chart", start=today, end=today)
    assert result["step"] == 1 and len(result["points"]) == 2
    assert result["end"] >= now - 5


async def test_chart_step_grows_with_the_period(hass, boiler, hass_ws_client):
    today = date.today()
    client = await hass_ws_client(hass)
    result = await ask(client, 1, "chart", start=(today - timedelta(days=29)).isoformat(), end=today.isoformat())
    assert result["step"] == 15


async def test_subscribe_lists_quiet_rooms(hass, boiler, hass_ws_client):
    runtime = rt(hass, boiler)
    runtime.store.links["room_thermostat"] = Link("rt", "0.17.0")
    reg = er.async_get(hass)
    entry = reg.async_get_or_create("climate", "room_thermostat", "office", suggested_object_id="office")
    hass.states.async_set(entry.entity_id, "heat", {"friendly_name": "Office", "current_temperature": 21.1, "temperature": 21,
                                                    "hvac_action": "idle", "heaters": ["switch.office_radiator"], "cooler": None})
    client = await hass_ws_client(hass)
    await client.send_json({"id": 1, "type": "ebus_boiler/subscribe"})
    await client.receive_json()
    rows = (await client.receive_json())["event"]["who"]["rows"]
    assert rows == [{"name": "Office", "source": "radiators", "temperature": 21.1, "target": 21, "action": "idle",
                     "note": None, "highest": False, "asking": False, "state": "not_asking"}]


async def test_ufh_section_reads_entities_by_unique_id(hass, boiler, hass_ws_client):
    runtime = rt(hass, boiler)
    reg = er.async_get(hass)

    def entity(domain, suffix, state, attrs=None):
        e = reg.async_get_or_create(domain, "underfloor_heating", f"ufh-entry_{suffix}", suggested_object_id=f"ufh_{suffix}")
        hass.states.async_set(e.entity_id, state, attrs or {})

    entity("sensor", "supply_temperature", "38.4")
    entity("sensor", "return_temperature", "31.9")
    entity("sensor", "heat_output", "2.1")
    entity("binary_sensor", "pump", "on")
    for n in range(1, 7):
        entity("sensor", f"loop_{n}_valve", "open" if n in (1, 5, 6) else "closed", {"name": f"Loop {n}"})

    async def payload(mid):
        client = await hass_ws_client(hass)
        await client.send_json({"id": mid, "type": "ebus_boiler/subscribe"})
        await client.receive_json()
        return (await client.receive_json())["event"]["ufh"]

    assert await payload(1) is None  # not linked
    runtime.store.links["underfloor_heating"] = Link("ufh-entry", "0.1.0")
    ufh = await payload(2)
    assert (ufh["supply"], ufh["return"], ufh["pump"], ufh["heat_kw"], ufh["open"]) == (38.4, 31.9, True, 2.1, 3)
    assert ufh["loops"][0] == {"n": 1, "name": "Loop 1", "state": "open", "rooms": []}


async def test_ufh_loops_carry_room_names_and_chart_has_floor_lines(hass, boiler, hass_ws_client):
    import time

    runtime = rt(hass, boiler)
    reg = er.async_get(hass)

    def entity(domain, suffix, state, attrs=None):
        e = reg.async_get_or_create(domain, "underfloor_heating", f"ufh-entry_{suffix}", suggested_object_id=f"ufh_{suffix}")
        hass.states.async_set(e.entity_id, state, attrs or {})

    entity("sensor", "supply_temperature", "31.0")
    entity("sensor", "return_temperature", "28.4")
    entity("sensor", "loop_1_valve", "open", {"name": "Bathroom", "rooms": ["bathroom"], "room_names": ["Bathroom"]})
    runtime.store.links["underfloor_heating"] = Link("ufh-entry", "0.2.3")
    client = await hass_ws_client(hass)
    await client.send_json({"id": 1, "type": "ebus_boiler/subscribe"})
    await client.receive_json()
    ufh = (await client.receive_json())["event"]["ufh"]
    assert ufh["loops"][0]["rooms"] == ["Bathroom"]
    c = runtime.coordinator
    c.chart.clear()
    await c.async_fast_tick(time.time())
    assert c.chart[-1]["fsup"] == 31.0 and c.chart[-1]["fret"] == 28.4


async def test_a_refused_save_names_the_field(hass, boiler, hass_ws_client):
    client = await hass_ws_client(hass)
    await client.send_json({"id": 1, "type": "ebus_boiler/settings/get"})
    settings = (await client.receive_json())["result"]
    await client.send_json({"id": 2, "type": "ebus_boiler/settings/save", "settings": {**settings, "hot_water": 70}})
    err = (await client.receive_json())["error"]
    assert err["code"] == "invalid:hot_water" and "35–55" in err["message"]
    await client.send_json({"id": 3, "type": "ebus_boiler/settings/save", "settings": {**settings, "flow_low": 60, "flow_high": 50}})
    err = (await client.receive_json())["error"]
    assert err["code"] == "invalid:flow_low"
