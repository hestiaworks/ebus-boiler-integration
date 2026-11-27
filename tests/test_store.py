"""What survives a restart: settings, control, links, takeover and history."""

from dataclasses import replace
from datetime import date

from homeassistant.helpers.storage import Store

from custom_components.ebus_boiler.const import STORE_KEY, STORE_VERSION
from custom_components.ebus_boiler.control import Adaptive, AdaptiveStep, Settings
from custom_components.ebus_boiler.stats import Day, Start
from custom_components.ebus_boiler.store import BoilerStore, Link, LogEntry

DAY = 86400


def a_day(d: str) -> Day:
    return Day(d, 11, 17, 0, 200, 40, 0.14, 0.3, 34, 18, 52, 150)


async def test_defaults_on_empty_store(hass):
    store = BoilerStore(hass)
    await store.async_load()
    assert store.settings == Settings()
    assert store.enabled is False
    assert store.links == {}
    assert store.takeover_at is None
    assert store.backfilled is False


async def test_roundtrip(hass):
    store = BoilerStore(hass)
    await store.async_load()
    store.settings = replace(Settings(), hot_water=50, restart="always_on", adaptive=Adaptive(enabled=True, step=3))
    store.enabled = True
    store.links["room_thermostat"] = Link("entry1", "0.17.0")
    store.add_start(Start(10.0, 610.0, "heating", 600, 40, 35, 42), now=1000)
    store.put_day(a_day("2026-11-16"), today=date(2026, 11, 17))
    store.steps["room_thermostat.bedroom"] = AdaptiveStep(2, 50.0)
    store.add_log(LogEntry(100.0, "Flow sent 40 → 42 °C", "Highest wins", "Boiler"))
    store.mark_takeover(500.0)
    await store.async_save()

    again = BoilerStore(hass)
    await again.async_load()
    assert again.settings == store.settings
    assert again.enabled is True
    assert again.links == {"room_thermostat": Link("entry1", "0.17.0")}
    assert again.starts == store.starts
    assert again.days == {"2026-11-16": a_day("2026-11-16")}
    assert again.steps == {"room_thermostat.bedroom": AdaptiveStep(2, 50.0)}
    assert again.log == store.log
    assert again.takeover_at == 500.0


async def test_pruning(hass):
    store = BoilerStore(hass)
    await store.async_load()
    store.add_start(Start(0.0, 60.0, "heating", 60, 40, 35, 42), now=0)
    store.add_start(Start(36 * DAY, 36 * DAY + 60, "heating", 60, 40, 35, 42), now=36 * DAY)
    assert [s.t for s in store.starts] == [36 * DAY]
    store.put_day(a_day("2025-10-01"), today=date(2026, 11, 17))
    store.put_day(a_day("2026-11-16"), today=date(2026, 11, 17))
    assert list(store.days) == ["2026-11-16"]
    for i in range(510):
        store.add_log(LogEntry(float(i), "x", "y", "Boiler"))
    assert len(store.log) == 500
    assert store.log[0].t == 10.0


async def test_takeover_set_once(hass):
    store = BoilerStore(hass)
    await store.async_load()
    store.mark_takeover(100.0)
    store.mark_takeover(200.0)
    assert store.takeover_at == 100.0


async def test_unknown_keys_ignored(hass):
    await Store(hass, STORE_VERSION, STORE_KEY).async_save({
        "settings": {"hot_water": 48, "from_the_future": 1, "adaptive": {"step": 3, "nope": 2}},
        "enabled": True,
        "days": {"2026-11-16": {**a_day("2026-11-16").__dict__, "extra": 1}},
        "what_is_this": [],
    })
    store = BoilerStore(hass)
    await store.async_load()
    assert store.settings.hot_water == 48
    assert store.settings.adaptive.step == 3
    assert store.days["2026-11-16"].starts_heating == 11
