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


def test_chart_points_hold_the_last_value_each_minute():
    from custom_components.ebus_boiler.backfill import chart_points

    end = 10_000.0
    series = {
        "flow": [(end - 300, 40.0), (end - 120, 42.5)],
        "ret": [(end - 300, 35.0)],
        "status": [(end - 300, "S.04"), (end - 60, "S.07")],
        "mod": [(end - 300, 30.0)],
        "set": [(end - 300, 42.0)],
    }
    points = chart_points(series, end=end, minutes=5)
    assert [p["flow"] for p in points] == [40.0, 40.0, 42.5, 42.5, 42.5]  # minute ends at :00, readings at it count
    assert points[-1]["status"] == "S.07" and points[0]["status"] == "S.04"
    assert points[0]["phase"] == "heating"
    assert all(p["ret"] == 35.0 for p in points)


def test_chart_points_skip_minutes_before_any_reading():
    from custom_components.ebus_boiler.backfill import chart_points

    points = chart_points({"flow": [(9_900.0, 40.0)], "status": [(9_900.0, "S.00")]}, end=10_000.0, minutes=5)
    assert len(points) == 2  # only the minutes from the first reading on


@pytest.mark.recorder
async def test_chart_refilled_from_history_after_a_restart(hass):
    from pytest_homeassistant_custom_component.components.recorder.common import async_wait_recording_done

    from custom_components.ebus_boiler.backfill import chart_from_history

    ids = {"flow": "sensor.boiler_flow_temperature", "ret": "sensor.boiler_return_temperature",
           "status": "sensor.boiler_status_code", "mod": "sensor.boiler_burner_modulation", "set": "sensor.boiler_flow_sent"}
    for key, entity in ids.items():
        hass.states.async_set(entity, {"flow": "41.5", "ret": "34", "status": "S.04", "mod": "30", "set": "40"}[key])
    await async_wait_recording_done(hass)
    points = await chart_from_history(hass, ids)
    assert points and points[-1]["flow"] == 41.5 and points[-1]["status"] == "S.04"


def test_chart_points_in_coarser_steps_keep_every_burn():
    from custom_components.ebus_boiler.backfill import chart_points

    end = 100_000.0
    series = {
        "flow": [(end - 3600, 30.0), (end - 1800, 50.0)],
        "status": [(end - 3600, "S.00"), (end - 1500, "S.04"), (end - 1320, "S.08")],
        "mod": [(end - 3600, 0.0), (end - 1500, 35.0), (end - 1320, 0.0)],
    }
    points = chart_points(series, end=end, minutes=60, step=15)
    assert len(points) == 4
    assert [p["t"] for p in points] == [end - 2700, end - 1800, end - 900, end]
    third = points[2]  # 30 to 15 minutes before the end: a 3-minute burn inside
    assert third["status"] == "S.04" and third["phase"] == "heating" and third["mod"] == 35.0
    assert third["flow"] == 50.0
    assert points[3]["status"] == "S.08" and points[3]["phase"] != "heating"
    assert points[0]["flow"] == 30.0


@pytest.mark.recorder
async def test_chart_for_a_period_uses_old_sensors_before_ours(hass):
    from pytest_homeassistant_custom_component.components.recorder.common import async_wait_recording_done

    from custom_components.ebus_boiler.backfill import chart_for_period

    hass.states.async_set("sensor.old_flow", "38")
    await async_wait_recording_done(hass)
    hass.states.async_set("sensor.boiler_flow_temperature", "41.5")
    await async_wait_recording_done(hass)
    end = dt_util.utcnow() + timedelta(minutes=1)
    points, step = await chart_for_period(hass, {"flow": "sensor.boiler_flow_temperature"}, {"flow": "sensor.old_flow"},
                                          end - timedelta(hours=1), end)
    assert step == 1
    assert points[-1]["flow"] == 41.5
