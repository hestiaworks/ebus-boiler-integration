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


def describe_flow_change(
    old: Command | None,
    new: Command,
    resolved: list[Resolved],
    labels: dict[str, str],
    linked: bool,
) -> tuple[str, str]:
    if new.disable_hc:
        return "Space heating off", "Nothing is asking for heat"
    flow = f"{round(new.flow)} °C"
    what = f"Flow sent {round(old.flow)} → {flow}" if old and not old.disable_hc else f"Flow sent {flow}"
    if old and old.disable_hc:
        what = f"Flow sent {round(old.flow)} → {flow}"
    if not linked:
        return what, "Nothing is linked, so the flow for no linked module is sent"
    asking = sorted((r for r in resolved if r.flow is not None), key=lambda r: -r.flow)
    if not asking:
        return what, "Nobody is asking for heat, so the lowest flow is sent"
    parts = [f"{labels.get(r.source, r.source)} asked {round(r.flow)} °C" for r in asking]
    why = "; ".join(parts)
    return what, why + (". Highest wins" if len(parts) > 1 else "")


def log(hass: HomeAssistant, store: BoilerStore, what: str, why: str, source: str, now: float | None = None) -> None:
    store.add_log(LogEntry(dt_util.utcnow().timestamp() if now is None else now, what, why, source))
    store.schedule_save()
    if "logbook" in hass.config.components:
        async_log_entry(hass, "Boiler", f"{what}. {why}", domain=DOMAIN)
