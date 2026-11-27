"""The Protherm code catalog, read in plain English."""

from custom_components.ebus_boiler import codes


def test_known_status():
    assert codes.lookup("S.04").label == "Heating: burner on"
    assert codes.phase_of("S.04") == "heating"


def test_fault_has_who_and_action():
    fault = codes.lookup("F.22")
    assert fault.who == "you"
    assert "1.0" in fault.action
    assert fault.severity == "lockout"


def test_hot_water_phase():
    assert codes.phase_of("S.14") == "hot_water"


def test_unknown_code_is_readable():
    code = codes.lookup("S.47")
    assert code.code == "S.47"
    assert code.label == "Unknown status"
    assert "S.47" in code.explain
    assert codes.phase_of("S.47") == "unknown"


def test_normalises_input():
    # ebusd's Statenumber answers with a bare number.
    for raw in (4, "4", "S.4", "s04", "S04", " S.04 "):
        assert codes.normalise(raw) == "S.04"
    assert codes.normalise("f.22") == "F.22"
    assert codes.normalise("d.9") == "d.09"
    assert codes.lookup("s.4").label == "Heating: burner on"


def test_is_burning():
    assert [c for c in ("S.04", "S.14", "S.24", "S.46", "S.58", "S.03", "S.08") if codes.is_burning(c)] == [
        "S.04", "S.14", "S.24", "S.46", "S.58"]


def test_diagnostic_code():
    assert codes.lookup("d.02").label == "Max anti-cycling pause"
    assert codes.lookup("d.02").phase is None
