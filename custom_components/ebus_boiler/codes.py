"""The boiler's status, fault and diagnostic codes, in plain English.

The catalog (codes.json) is the Protherm manual's code tables rewritten in
English, with the explanation the page shows behind each (i). Nothing here
imports Home Assistant.
"""

from __future__ import annotations

import json
import re
from functools import cache
from pathlib import Path
from typing import NamedTuple

_SECTIONS = {"S": "status", "F": "fault", "d": "diagnostic"}
_CODE = re.compile(r"^\s*([sSfFdD])?\.?\s*0*(\d{1,3})\s*$")


class Code(NamedTuple):
    code: str
    label: str
    explain: str
    phase: str | None = None
    severity: str | None = None
    who: str | None = None
    action: str | None = None


_LOADED_IN_EXECUTOR = False


@cache
def _catalog() -> dict:
    return json.loads(Path(__file__).with_name("codes.json").read_text(encoding="utf-8"))


def preload() -> None:
    """Read the catalog once, in an executor thread (setup calls this first)."""
    global _LOADED_IN_EXECUTOR
    _catalog()
    _LOADED_IN_EXECUTOR = True


def normalise(raw: str | int) -> str:
    """'4', 4, 'S.4', 's04' -> 'S.04'; 'f.22' -> 'F.22'; 'd.9' -> 'd.09'.

    A bare number is a status: that is what ebusd's Statenumber answers with.
    Anything unparseable is returned stripped, so it can still be shown.
    """
    match = _CODE.match(str(raw))
    if not match:
        return str(raw).strip()
    letter = (match.group(1) or "S").upper()
    if letter == "D":
        letter = "d"
    return f"{letter}.{int(match.group(2)):02d}"


def lookup(raw: str | int) -> Code:
    code = normalise(raw)
    section = _catalog().get(_SECTIONS.get(code[:1], ""), {})
    entry = section.get(code)
    if entry is None:
        kind = {"S": "status", "F": "fault", "d": "setting"}.get(code[:1], "code")
        return Code(
            code=code,
            label=f"Unknown {kind}",
            explain=f"{code} is not in the boiler's manual tables. The boiler reported it, but there is no explanation for it.",
            phase="unknown" if code[:1] == "S" else None,
        )
    return Code(
        code=code,
        label=entry["label"],
        explain=entry["explain"],
        phase=entry.get("phase"),
        severity=entry.get("severity"),
        who=entry.get("who"),
        action=entry.get("action"),
    )


def phase_of(status: str | int) -> str:
    return lookup(status).phase or "unknown"


def is_burning(status: str | int) -> bool:
    entry = _catalog()["status"].get(normalise(status))
    return bool(entry and entry.get("burner"))


def section(name: str) -> dict[str, dict]:
    """One whole section ('status', 'fault', 'diagnostic') for the code reference."""
    return dict(_catalog()[name])
