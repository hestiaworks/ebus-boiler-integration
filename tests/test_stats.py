"""Burner starts from 10 s status samples, and the numbers the History tab shows."""

from datetime import date

import pytest

from custom_components.ebus_boiler.stats import (
    Sample,
    Start,
    StartDetector,
    burn_histogram,
    kpis,
    summarise_day,
)

D = date(2026, 11, 16)


def run(codes, t0=0.0, every=10.0, modulation=40.0):
    detector, starts = StartDetector(), []
    for i, code in enumerate(codes):
        start = detector.feed(Sample(t0 + i * every, code, modulation, 41.0, 42.0))
        if start:
            starts.append(start)
    return starts


def heating(t, minutes, modulation=40):
    return Start(t=t, end=t + minutes * 60, kind="heating", duration_s=minutes * 60,
                 max_modulation=modulation, flow_at_start=35, setpoint=42)


def test_heating_start_detected():
    [start] = run(["S.00", "S.01", "S.02", "S.03"] + ["S.04"] * 90 + ["S.07"])
    assert start.kind == "heating"
    assert start.duration_s == 900
    assert start.t == 30  # the first sample of the ignition sequence (S.03)


def test_hot_water_start():
    [start] = run(["S.10", "S.13"] + ["S.14"] * 6 + ["S.17"])
    assert start.kind == "hot_water"
    assert start.duration_s == 60


def test_s08_pause_is_not_a_start():
    assert run(["S.07", "S.08", "S.08", "S.00"]) == []


def test_back_to_back_burns_are_two_starts():
    starts = run(["S.03", "S.04", "S.04", "S.07", "S.08", "S.03", "S.04", "S.04", "S.04", "S.00"])
    assert [s.duration_s for s in starts] == [20, 30]


def test_switch_from_hot_water_to_heating_while_burning_is_two_starts():
    starts = run(["S.13", "S.14", "S.14", "S.04", "S.04", "S.00"])
    assert [(s.kind, s.duration_s) for s in starts] == [("hot_water", 20), ("heating", 20)]


def test_failed_ignition_counts_with_no_burn():
    [start] = run(["S.03", "S.03", "S.00"])
    assert start.kind == "heating"
    assert start.duration_s == 0


def test_unclassified_when_counter_exceeds_detected():
    starts = [heating(i * 3600, 10) for i in range(10)]
    day = summarise_day(starts, {"heating": 100, "hot_water": 0, "at_minimum": 50, "modulation_minutes": 4000}, 12, D)
    assert day.starts_heating == 10
    assert day.starts_unclassified == 2
    assert day.fan_starts == 12


def test_no_counter_no_unclassified():
    day = summarise_day([heating(0, 10)], {"heating": 10, "hot_water": 0, "at_minimum": 0, "modulation_minutes": 400}, None, D)
    assert day.starts_unclassified == 0


def test_median_burn_and_pause():
    starts = [heating(0, 10), heating(3600, 20), heating(7200, 30)]
    day = summarise_day(starts, {"heating": 60, "hot_water": 0, "at_minimum": 0, "modulation_minutes": 2400}, None, D)
    assert day.median_burn_min == 20
    # Pauses: 3600-600 = 3000 s (50 min), 7200-4800 = 2400 s (40 min).
    assert day.median_pause_min == 45


def test_duty_and_shares():
    day = summarise_day([heating(0, 144)], {"heating": 144, "hot_water": 30, "at_minimum": 72, "modulation_minutes": 174 * 34}, None, D)
    assert day.duty_heating == pytest.approx(0.1)
    assert day.at_minimum_share == pytest.approx(0.5)
    assert day.burner_pct_while_burning == pytest.approx(34)
    assert (day.burn_min_heating, day.burn_min_hot_water) == (144, 30)


def test_histogram_buckets():
    starts = [heating(0, 3), heating(1000, 10), heating(2000, 20)]
    assert burn_histogram(starts) == pytest.approx({"under_5": 1 / 3, "5_15": 1 / 3, "over_15": 1 / 3})


def test_histogram_ignores_hot_water_and_empty():
    hot = Start(0, 60, "hot_water", 60, 50, 30, 42)
    assert burn_histogram([hot]) == {"under_5": 0.0, "5_15": 0.0, "over_15": 0.0}


def test_kpis_over_days():
    a = summarise_day([heating(0, 10), heating(3600, 20)], {"heating": 30, "hot_water": 5, "at_minimum": 15, "modulation_minutes": 1200}, None, D)
    b = summarise_day([heating(0, 30)], {"heating": 30, "hot_water": 5, "at_minimum": 30, "modulation_minutes": 900}, None, date(2026, 11, 17))
    k = kpis([a, b])
    assert k["heating_starts_per_day"] == 1.5
    assert k["median_heating_burn"] == 22.5
    assert k["at_minimum_share"] == pytest.approx(0.75)
    assert k["hot_water_starts_per_day"] == 0
    assert kpis([])["heating_starts_per_day"] is None
