"""The hot water temperature sent with every command."""

from __future__ import annotations

from dataclasses import replace

from homeassistant.components.number import NumberEntity, NumberMode
from homeassistant.const import UnitOfTemperature

from .const import DOMAIN, HOT_WATER_RANGE
from .entity import BoilerEntity


async def async_setup_entry(hass, entry, add) -> None:
    add([HotWater(hass.data[DOMAIN][entry.entry_id])])


class HotWater(BoilerEntity, NumberEntity):
    _attr_native_min_value, _attr_native_max_value = HOT_WATER_RANGE
    _attr_native_step = 1
    _attr_mode = NumberMode.BOX
    _attr_native_unit_of_measurement = UnitOfTemperature.CELSIUS
    _attr_icon = "mdi:water-thermometer"

    def __init__(self, runtime) -> None:
        super().__init__(runtime, "hot_water", "Hot water")

    @property
    def native_value(self) -> float:
        return self.store.settings.hot_water

    async def async_set_native_value(self, value: float) -> None:
        self.store.settings = replace(self.store.settings, hot_water=value)
        await self.store.async_save()
        await self.coordinator.async_request_changed(request_ended=True)
        self.async_write_ha_state()
