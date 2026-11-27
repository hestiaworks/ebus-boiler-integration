"""What the Diagnostics section says, and when."""

from datetime import date

from custom_components.ebus_boiler.codes import lookup
from custom_components.ebus_boiler.diagnostics import evaluate
from custom_components.ebus_boiler.stats import Day

NOW = 100_000.0


def day(heating=11, hot=17, at_minimum=0.3):
    return Day(date(2026, 11, 16).isoformat(), heating, hot, 0, 200, 40, 0.14, at_minimum, 34, 18, 52, None)


def ev(**kw):
    args = dict(now=NOW, fault=None, gap_since=None, gap=None, pressure=1.5, control="controlled",
                minutes_since_ok=0.5, today=day(hot=5))
    args.update(kw)
    return evaluate(**args)


def keys(problems):
    return [(p.key, p.severity) for p in problems]


def test_quiet_when_all_is_well():
    assert ev() == []


def test_fault_is_critical_with_catalog_text():
    [p] = ev(fault=lookup("F.22"))
    assert (p.key, p.severity) == ("fault", "critical")
    assert p.title == "F.22 · Water pressure too low"
    assert "1.0" in p.detail


def test_flow_gap_warning_then_critical():
    assert keys(ev(gap=5.4, gap_since=NOW - 25 * 60)) == [("flow_gap", "warning")]
    assert keys(ev(gap=5.4, gap_since=NOW - 61 * 60)) == [("flow_gap", "critical")]
    assert ev(gap=5.4, gap_since=NOW - 19 * 60) == []
    assert ev(gap=4.9, gap_since=NOW - 61 * 60) == []
    [p] = ev(gap=5.4, gap_since=NOW - 25 * 60)
    assert p.title == "Flow gap above 5 °C for 25 min"
    assert "cold-morning warm-up" in p.detail


def test_pressure_low_below_0_8():
    [p] = ev(pressure=0.7)
    assert (p.key, p.severity) == ("pressure_low", "warning")
    assert p.title == "Water pressure low: 0.7 bar"
    assert ev(pressure=0.8) == []
    assert ev(pressure=None) == []


def test_falling_back_is_warning():
    [p] = ev(control="falling_back", minutes_since_ok=9)
    assert (p.key, p.severity) == ("ebusd", "warning")
    assert p.title == "No command for 9 min"
    assert "returns to its own settings in about 6 min" in p.detail
    [p] = ev(control="falling_back", minutes_since_ok=20)
    assert "on its own settings" in p.detail


def test_own_settings_is_not_a_problem():
    assert ev(control="own_settings", minutes_since_ok=None) == []


def test_below_minimum_info_at_60_percent():
    [p] = ev(today=day(hot=5, at_minimum=0.8))
    assert (p.key, p.severity) == ("below_minimum", "info")
    assert p.title == "Heat demand below boiler minimum 80 % of the time"
    assert "d.02" in p.detail
    assert ev(today=day(hot=5, at_minimum=0.59)) == []


def test_hot_water_share_info_over_half():
    [p] = ev(today=day(heating=11, hot=17))
    assert (p.key, p.severity) == ("hot_water_share", "info")
    assert p.title == "Hot water burns are 61 % of starts today"
    assert p.detail.startswith("17 of 28 starts were hot taps")


def test_order():
    problems = ev(fault=lookup("F.28"), pressure=0.6, today=day(heating=11, hot=17, at_minimum=0.9))
    assert [p.severity for p in problems] == ["critical", "warning", "info", "info"]
