"""The flame, and one problem sensor per diagnostics item (heating-modules contract)."""

from __future__ import annotations

from homeassistant.components.binary_sensor import BinarySensorDeviceClass, BinarySensorEntity

from .const import DOMAIN
from .diagnostics import PROBLEM_KEYS
from .entity import BoilerEntity

PROBLEM_NAMES = {
    "fault": "Boiler fault", "flow_gap": "Flow gap", "pressure_low": "Water pressure low",
    "ebusd": "ebusd not answering", "below_minimum": "Demand below boiler minimum",
    "hot_water_share": "Hot water share of starts",
}


async def async_setup_entry(hass, entry, add) -> None:
    runtime = hass.data[DOMAIN][entry.entry_id]
    add([Flame(runtime)] + [ProblemSensor(runtime, key) for key in PROBLEM_KEYS])


class Flame(BoilerEntity, BinarySensorEntity):
    _attr_icon = "mdi:fire"

    def __init__(self, runtime) -> None:
        super().__init__(runtime, "flame", "Flame")

    @property
    def is_on(self):
        return self.coordinator.snapshot.flame


class ProblemSensor(BoilerEntity, BinarySensorEntity):
    _attr_device_class = BinarySensorDeviceClass.PROBLEM

    def __init__(self, runtime, key: str) -> None:
        super().__init__(runtime, f"problem_{key}", PROBLEM_NAMES[key])
        self.key = key

    def _problem(self):
        return next((p for p in self.coordinator.problems() if p.key == self.key), None)

    @property
    def is_on(self) -> bool:
        return self._problem() is not None

    @property
    def extra_state_attributes(self):
        problem = self._problem()
        if problem is None:
            return {}
        return {"severity": problem.severity, "title": problem.title, "detail": problem.detail}
