"""The services the other heating modules call (heating-modules contract)."""

from __future__ import annotations

import logging
import math
import time
from collections.abc import Callable

import voluptuous as vol
from awesomeversion import AwesomeVersion
from homeassistant.config_entries import SIGNAL_CONFIG_ENTRY_CHANGED, ConfigEntry, ConfigEntryChange
from homeassistant.util import dt as dt_util
from homeassistant.core import HomeAssistant, ServiceCall, SupportsResponse, callback
from homeassistant.exceptions import ServiceValidationError, Unauthorized
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers.dispatcher import async_dispatcher_connect, async_dispatcher_send
from homeassistant.loader import async_get_integration

from .const import (
    DOMAIN,
    FLOW_LIMITS,
    MIN_VERSIONS,
    OUTDOOR_LIMITS,
    REQUEST_KINDS,
    REQUEST_TTL,
    ROOM_TEMPERATURE_LIMITS,
    SIGNAL_UPDATE,
)
from .requests import NotLinked, domain_of

_LOGGER = logging.getLogger(__name__)
_WARNED = f"{DOMAIN}_warned_unlinked"
HEARD = f"{DOMAIN}_heard"

def _finite(value) -> float:
    number = float(value)
    if not math.isfinite(number):
        raise vol.Invalid("must be a finite number")
    return number


REQUEST_SCHEMA = vol.Schema({
    vol.Required("source"): cv.string,
    vol.Required("kind"): vol.In(REQUEST_KINDS),
    vol.Optional("flow"): vol.All(_finite, vol.Range(min=FLOW_LIMITS[0] - 10, max=FLOW_LIMITS[1])),
    # How fast the room is warming now, °C/h; adaptive flow steps up a room that is too slow.
    vol.Optional("rate"): vol.All(_finite, vol.Range(min=-10, max=10)),
    # The room's temperature and the target it is held to: adaptive flow steps back down near it.
    vol.Optional("temperature"): vol.All(_finite, vol.Range(min=ROOM_TEMPERATURE_LIMITS[0], max=ROOM_TEMPERATURE_LIMITS[1])),
    vol.Optional("target"): vol.All(_finite, vol.Range(min=ROOM_TEMPERATURE_LIMITS[0], max=ROOM_TEMPERATURE_LIMITS[1])),
    # The house's outdoor average: the weather curve starts from it.
    vol.Optional("outdoor"): vol.All(_finite, vol.Range(min=OUTDOOR_LIMITS[0], max=OUTDOOR_LIMITS[1])),
    vol.Optional("label", default=""): cv.string,
    vol.Optional("reason", default=""): cv.string,
    vol.Optional("ttl", default=REQUEST_TTL): vol.All(_finite, vol.Range(min=60, max=3600)),
})
CANCEL_SCHEMA = vol.Schema({vol.Required("source"): cv.string})
LINK_SCHEMA = vol.Schema({
    vol.Required("domain"): cv.string,
    vol.Required("entry_id"): cv.string,
    vol.Required("version"): cv.string,
})
UNLINK_SCHEMA = vol.Schema({vol.Required("domain"): cv.string})
IMPORT_SCHEMA = vol.Schema({vol.Required("path"): cv.string})


def _runtime(hass: HomeAssistant):
    from . import runtime_of

    runtime = runtime_of(hass)
    if runtime is None:
        raise ServiceValidationError("The boiler is not set up")
    return runtime


def _remember(runtime) -> None:
    """Keep live requests (and their adaptive steps) on disk, so a power cut does not forget who asked."""
    runtime.store.requests = runtime.requests.dump()
    runtime.store.steps = dict(runtime.requests.steps)
    runtime.store.schedule_save()


async def _request_heat(hass: HomeAssistant, call: ServiceCall) -> None:
    runtime = _runtime(hass)
    data = call.data
    now = dt_util.utcnow().timestamp()
    try:
        runtime.requests.upsert(
            data["source"], data["kind"], data.get("flow"), data.get("rate"), data["label"] or data["source"],
            data["reason"], data["ttl"], now, set(runtime.store.links),
            temperature=data.get("temperature"), target=data.get("target"), outdoor=data.get("outdoor"),
        )
    except NotLinked as err:
        warned = hass.data.setdefault(_WARNED, set())
        if err.domain not in warned:
            warned.add(err.domain)
            _LOGGER.warning("%s is not linked to the boiler; its heat requests are ignored until it is", err.domain)
            from .decisions import log

            log(hass, runtime.store, f"{err.domain} is not linked",
                "It asked for heat, but its requests are ignored until it is linked (Settings → Linked modules)", "Boiler")
        raise ServiceValidationError(str(err)) from err
    except ValueError as err:
        raise ServiceValidationError(str(err)) from err
    # When each linked module last got a request through: the Linked modules section shows it.
    hass.data.setdefault(HEARD, {})[domain_of(data["source"])] = now
    _remember(runtime)
    # Never make the caller wait for ebusd: the send happens in its own task.
    hass.async_create_task(runtime.coordinator.async_request_changed(now))
    async_dispatcher_send(hass, SIGNAL_UPDATE)


async def _cancel_heat(hass: HomeAssistant, call: ServiceCall) -> None:
    runtime = _runtime(hass)
    if runtime.requests.cancel(call.data["source"]):
        _remember(runtime)
        hass.async_create_task(runtime.coordinator.async_request_changed(dt_util.utcnow().timestamp(), request_ended=True))
        async_dispatcher_send(hass, SIGNAL_UPDATE)


async def own_version(hass: HomeAssistant) -> str:
    return str((await async_get_integration(hass, DOMAIN)).version)


async def _link(hass: HomeAssistant, call: ServiceCall) -> dict:
    from .store import Link

    runtime = _runtime(hass)
    domain, version = call.data["domain"], call.data["version"]
    minimum = MIN_VERSIONS.get(domain)
    if minimum is None:
        raise ServiceValidationError(f"The boiler does not know how to link to {domain}")
    if AwesomeVersion(version) < AwesomeVersion(minimum):
        raise ServiceValidationError(f"Update {domain} to {minimum} or later to link it to the boiler")
    runtime.store.links[domain] = Link(call.data["entry_id"], version)
    hass.data.get(_WARNED, set()).discard(domain)
    await runtime.store.async_save()
    async_dispatcher_send(hass, SIGNAL_UPDATE)
    return {"entry_id": runtime.entry.entry_id, "version": await own_version(hass)}


async def _unlink(hass: HomeAssistant, call: ServiceCall) -> dict:
    runtime = _runtime(hass)
    await unlink(runtime, call.data["domain"])
    return {"unlinked": call.data["domain"]}


async def unlink(runtime, domain: str) -> None:
    runtime.store.links.pop(domain, None)
    if runtime.requests.drop_domain(domain):
        await runtime.coordinator.async_request_changed(dt_util.utcnow().timestamp(), request_ended=True)
    await runtime.store.async_save()
    async_dispatcher_send(runtime.coordinator.hass, SIGNAL_UPDATE)


async def _import_history(hass: HomeAssistant, call: ServiceCall) -> dict:
    from .backfill import import_csv

    runtime = _runtime(hass)
    path = call.data["path"]
    if not hass.config.is_allowed_path(path):
        raise ServiceValidationError(f"{path} is not in an allowed directory (allowlist_external_dirs)")
    days = await import_csv(hass, runtime.store, path)
    async_dispatcher_send(hass, SIGNAL_UPDATE)
    return {"days": days}


@callback
def async_register_services(hass: HomeAssistant) -> None:
    if hass.services.has_service(DOMAIN, "request_heat"):
        return

    def bind(handler, admin: bool = False):
        async def run(call: ServiceCall):
            if admin and call.context.user_id:
                user = await hass.auth.async_get_user(call.context.user_id)
                if user is None or not user.is_admin:
                    raise Unauthorized(context=call.context)
            return await handler(hass, call)
        return run

    # Every service refuses a non-admin user; other modules and automations call with no user.
    hass.services.async_register(DOMAIN, "request_heat", bind(_request_heat, admin=True), schema=REQUEST_SCHEMA)
    hass.services.async_register(DOMAIN, "cancel_heat", bind(_cancel_heat, admin=True), schema=CANCEL_SCHEMA)
    hass.services.async_register(DOMAIN, "link", bind(_link, admin=True), schema=LINK_SCHEMA,
                                 supports_response=SupportsResponse.ONLY)
    hass.services.async_register(DOMAIN, "unlink", bind(_unlink, admin=True), schema=UNLINK_SCHEMA,
                                 supports_response=SupportsResponse.ONLY)
    hass.services.async_register(DOMAIN, "import_history", bind(_import_history, admin=True), schema=IMPORT_SCHEMA,
                                 supports_response=SupportsResponse.OPTIONAL)


def watch_linked_entries(hass: HomeAssistant, runtime) -> Callable[[], None]:
    """Drop a link on its own when the linked module's config entry is removed."""

    @callback
    def changed(change: ConfigEntryChange, entry: ConfigEntry) -> None:
        if change is not ConfigEntryChange.REMOVED:
            return
        for domain, link in list(runtime.store.links.items()):
            if link.entry_id == entry.entry_id:
                hass.async_create_task(unlink(runtime, domain))

    return async_dispatcher_connect(hass, SIGNAL_CONFIG_ENTRY_CHANGED, changed)
