"""The decision log: what the boiler module changed, and why, in plain words.

Entries go to the store (the page's log) and to Home Assistant's logbook.
"""

from __future__ import annotations


from homeassistant.components.logbook import async_log_entry
from homeassistant.util import dt as dt_util
from homeassistant.core import HomeAssistant

from .const import DOMAIN
from .control import Command, Resolved
from .store import BoilerStore, LogEntry


def _names(labels: list[str]) -> str:
    return labels[0] if len(labels) == 1 else ", ".join(labels[:-1]) + " and " + labels[-1]


def describe_flow_change(
    old: Command | None,
    new: Command,
    resolved: list[Resolved],
    labels: dict[str, str],
    linked: bool,
    base: float = 40,
    manual: bool = False,
) -> tuple[str, str]:
    """What was sent, and why. A room never asks for a temperature: the boiler
    picks the flow, so only a fixed request (the floor minimum) is said to ask."""
    if new.disable_hc:
        return "Space heating off", "Nothing is asking for heat"
    flow = f"{round(new.flow)} °C"
    what = f"Flow sent {round(old.flow)} → {flow}" if old else f"Flow sent {flow}"
    if not linked:
        return what, "Nothing is linked, so the flow for no linked module is sent"
    name = lambda r: labels.get(r.source, r.source)  # noqa: E731
    if manual:
        rooms = sorted(name(r) for r in resolved)
        return what, "Manual flow from Settings" + (f"; {_names(rooms)} want{'s' if len(rooms) == 1 else ''} heat" if rooms else "")
    asking = [r for r in resolved if r.flow is not None]
    if not asking:
        if resolved:
            return what, f"Only floor rooms want heat ({_names([name(r) for r in resolved])}); the lowest flow is sent"
        return what, "Nobody is asking for heat, so the lowest flow is sent"
    top = max(asking, key=lambda r: r.flow)
    others = sorted(name(r) for r in resolved if r is not top)
    if top.kind == "fixed":
        why = f"{name(top)} needs at least {round(top.flow)} °C, the most of any request"
        return what, why + (f". {_names(others)} also want{'s' if len(others) == 1 else ''} heat" if others else "")
    if round(top.flow) > round(base):
        return what, f"{name(top)} is warming slowly, so the flow was raised to {round(top.flow)} °C"
    rooms = sorted(name(r) for r in resolved)
    return what, f"{_names(rooms)} want{'s' if len(rooms) == 1 else ''} heat; radiator rooms get the radiator flow, {round(base)} °C"


def log(hass: HomeAssistant, store: BoilerStore, what: str, why: str, source: str, now: float | None = None) -> None:
    store.add_log(LogEntry(dt_util.utcnow().timestamp() if now is None else now, what, why, source))
    store.schedule_save()
    if "logbook" in hass.config.components:
        async_log_entry(hass, "Boiler", f"{what}. {why}", domain=DOMAIN)
