"""Boiler (eBUS): drive the boiler's flow setpoint from heat requests."""

from __future__ import annotations

from dataclasses import dataclass

from homeassistant.config_entries import ConfigEntry
from homeassistant.const import Platform
from homeassistant.core import HomeAssistant

from .backfill import backfill
from .const import DOMAIN
from .coordinator import BoilerCoordinator
from .ebusd import EbusdClient
from .decisions import describe_flow_change, log
from .page import async_register_page, async_setup_page_assets, async_unregister_page
from .requests import Requests
from .services import async_register_services, watch_linked_entries
from .store import BoilerStore
from .websocket import async_register as async_register_websocket

PLATFORMS = [Platform.SWITCH, Platform.NUMBER, Platform.SENSOR, Platform.BINARY_SENSOR]


@dataclass
class Runtime:
    entry: ConfigEntry
    store: BoilerStore
    requests: Requests
    coordinator: BoilerCoordinator


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    from . import codes

    await hass.async_add_executor_job(codes.preload)  # never read files in the event loop
    store = BoilerStore(hass)
    await store.async_load()
    requests = Requests()
    requests.steps.update(store.steps)
    client = EbusdClient(entry.data["host"], entry.data["port"])
    coordinator = BoilerCoordinator(hass, client, store, requests)
    runtime = Runtime(entry, store, requests, coordinator)

    def flow_changed(old, new, resolved) -> None:
        labels = {r.source: r.label for r in requests.live(coordinator.last_sent_at or 0)}
        from .control import base_flow

        what, why = describe_flow_change(old, new, resolved, labels, coordinator.linked(),
                                         base_flow(store.settings.adaptive, coordinator.outdoor()))
        log(hass, store, what, why, "Boiler")

    coordinator.on_flow_change = flow_changed
    coordinator.on_note = lambda what, why: log(hass, store, what, why, "Boiler")
    hass.data.setdefault(DOMAIN, {})[entry.entry_id] = runtime
    async_register_services(hass)
    if not hass.data.get(f"{DOMAIN}_ws"):
        async_register_websocket(hass)
        await async_setup_page_assets(hass)
        hass.data[f"{DOMAIN}_ws"] = True
    async_register_page(hass)
    entry.async_on_unload(watch_linked_entries(hass, runtime))
    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)
    entry.async_create_task(hass, coordinator.async_start())
    entry.async_create_background_task(hass, backfill(hass, store), "ebus_boiler backfill")

    async def refill_chart() -> None:
        # The Now chart lives in memory; after a restart, rebuild it from our own sensors.
        from homeassistant.helpers import entity_registry as er

        from .backfill import chart_from_history

        reg = er.async_get(hass)
        ids = {key: reg.async_get_entity_id("sensor", DOMAIN, f"{entry.entry_id}_{suffix}") for key, suffix in (
            ("flow", "flow_temperature"), ("ret", "return_temperature"), ("status", "status_code"),
            ("mod", "modulation"), ("set", "flow_request"))}
        points = await chart_from_history(hass, ids)
        if points and len(coordinator.chart) < len(points):
            live = list(coordinator.chart)
            coordinator.chart.clear()
            coordinator.chart.extend([p for p in points if not live or p["t"] < live[0]["t"]] + live)

    entry.async_create_background_task(hass, refill_chart(), "ebus_boiler chart refill")
    return True


async def async_unload_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    runtime: Runtime = hass.data[DOMAIN][entry.entry_id]
    await runtime.coordinator.async_stop()
    runtime.store.steps = dict(runtime.requests.steps)
    await runtime.store.async_save()
    ok = await hass.config_entries.async_unload_platforms(entry, PLATFORMS)
    if ok:
        hass.data[DOMAIN].pop(entry.entry_id)
        async_unregister_page(hass)
    return ok


def runtime_of(hass: HomeAssistant) -> Runtime | None:
    """The one boiler (single instance), if it is set up."""
    entries = hass.data.get(DOMAIN, {})
    return next(iter(entries.values()), None)
