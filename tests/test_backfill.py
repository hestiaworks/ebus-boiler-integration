"""Rebuilding the boiler_test weeks from what Home Assistant still holds."""

import gzip

import pytest
import shutil
from datetime import datetime, timedelta, timezone
from pathlib import Path

from homeassistant.components.recorder.statistics import async_import_statistics
from homeassistant.util import dt as dt_util
from pytest_homeassistant_custom_component.components.recorder.common import async_wait_recording_done

from custom_components.ebus_boiler.backfill import backfill, import_csv, read_csv, rebuild_days_from_states
from custom_components.ebus_boiler.stats import Day
from custom_components.ebus_boiler.store import BoilerStore

FIXTURE = Path(__file__).parent / "fixtures/boiler_test_states.csv"


def rows():
    return read_csv(FIXTURE)


def test_rebuild_from_60s_states_is_marked_approximate():
    days = {d.date: d for d in rebuild_days_from_states(rows(), tz=timezone.utc)}
    assert set(days) == {"2026-11-10", "2026-11-11"}
    first = days["2026-11-10"]
    assert (first.starts_heating, first.starts_hot_water) == (1, 1)
    assert first.burn_min_heating == 20
    assert first.burn_min_hot_water == 2
    assert first.at_minimum_share == 1.0  # modulation 30 ≤ 33 for the whole heating burn
    assert first.approximate is True and first.source == "boiler_test"
    second = days["2026-11-11"]
    assert second.starts_heating == 2
    assert second.median_burn_min == 10
    assert second.median_pause_min == 49  # 08:11 → 09:00


def module_day(d):
    return Day(d, 1, 1, 0, 1, 1, 0.1, None, None, None, None, None)


async def test_import_csv_fills_gap_only(hass, tmp_path):
    path = tmp_path / "export.csv.gz"
    with open(FIXTURE, "rb") as src, gzip.open(path, "wb") as dst:
        shutil.copyfileobj(src, dst)
    await hass.config.async_set_time_zone("UTC")
    store = BoilerStore(hass)
    await store.async_load()
    store.days["2026-11-11"] = module_day("2026-11-11")
    written = await import_csv(hass, store, str(path))
    assert written == 1
    assert store.days["2026-11-10"].source == "boiler_test"
    assert store.days["2026-11-11"].source == "module"


@pytest.mark.recorder
async def test_backfill_uses_statistics_for_fan_starts(hass):
    await hass.async_block_till_done()
    start = dt_util.start_of_local_day(dt_util.now() - timedelta(days=5))
    metadata = {"source": "recorder", "statistic_id": "sensor.heating_ebusd_bai_fanstarts", "name": None,
                "unit_of_measurement": None, "has_mean": False, "has_sum": True}
    try:  # Home Assistant 2025.10+ wants the mean type spelled out
        from homeassistant.components.recorder.models import StatisticMeanType

        metadata["mean_type"] = StatisticMeanType.NONE
        metadata["unit_class"] = None
    except ImportError:
        pass
    stats = [{"start": start + timedelta(hours=h), "state": 1000 + h * 6, "sum": h * 6} for h in range(48)]
    async_import_statistics(hass, metadata, stats)
    await async_wait_recording_done(hass)
    store = BoilerStore(hass)
    await store.async_load()
    written = await backfill(hass, store)
    assert written >= 1
    day = store.days[start.date().isoformat()]
    assert day.source == "statistics"
    assert day.fan_starts == 138  # 23 hours of +6 inside the first day
    assert day.approximate is True


@pytest.mark.recorder
async def test_backfill_never_overwrites_module_days(hass):
    store = BoilerStore(hass)
    await store.async_load()
    today = dt_util.now().date().isoformat()
    store.days[today] = module_day(today)
    await backfill(hass, store)
    assert store.days[today].source == "module"


@pytest.mark.recorder
async def test_backfill_runs_once(hass):
    store = BoilerStore(hass)
    await store.async_load()
    await backfill(hass, store)
    assert store.backfilled is True
    store.days.clear()
    assert await backfill(hass, store) == 0
