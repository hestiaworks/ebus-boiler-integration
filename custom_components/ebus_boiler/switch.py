"""Control on/off, and whether space heating is allowed at all."""

from __future__ import annotations

from dataclasses import replace

from homeassistant.components.switch import SwitchEntity

from .const import DOMAIN
from .entity import BoilerEntity


async def async_setup_entry(hass, entry, add) -> None:
    runtime = hass.data[DOMAIN][entry.entry_id]
    add([ControlSwitch(runtime), HeatingAllowedSwitch(runtime)])


class ControlSwitch(BoilerEntity, SwitchEntity):
    _attr_icon = "mdi:water-boiler"

    def __init__(self, runtime) -> None:
        super().__init__(runtime, "control", "Control")

    @property
    def is_on(self) -> bool:
        return self.coordinator.enabled

    async def async_turn_on(self, **kwargs) -> None:
        await self.coordinator.async_set_enabled(True)

    async def async_turn_off(self, **kwargs) -> None:
        await self.coordinator.async_set_enabled(False)


class HeatingAllowedSwitch(BoilerEntity, SwitchEntity):
    _attr_icon = "mdi:radiator"

    def __init__(self, runtime) -> None:
        super().__init__(runtime, "heating_allowed", "Heating allowed")

    @property
    def is_on(self) -> bool:
        return self.store.settings.heating_allowed

    async def _set(self, on: bool) -> None:
        self.store.settings = replace(self.store.settings, heating_allowed=on)
        await self.store.async_save()
        await self.coordinator.async_request_changed(request_ended=True)
        self.async_write_ha_state()

    async def async_turn_on(self, **kwargs) -> None:
        await self._set(True)

    async def async_turn_off(self, **kwargs) -> None:
        await self._set(False)
