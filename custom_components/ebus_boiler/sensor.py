"""What the boiler reports, and what this module sends it."""

from __future__ import annotations


from collections.abc import Callable
from dataclasses import asdict
from typing import Any

from homeassistant.components.sensor import SensorDeviceClass, SensorEntity, SensorStateClass
from homeassistant.const import PERCENTAGE, UnitOfPressure, UnitOfTemperature
from homeassistant.util import dt as dt_util

from .codes import lookup
from .const import DOMAIN
from .entity import BoilerEntity


async def async_setup_entry(hass, entry, add) -> None:
    r = hass.data[DOMAIN][entry.entry_id]
    c = r.coordinator
    temp = dict(device_class=SensorDeviceClass.TEMPERATURE, unit=UnitOfTemperature.CELSIUS)
    add([
        Value(r, "flow_temperature", "Flow temperature", lambda: c.snapshot.flow, **temp),
        Value(r, "return_temperature", "Return temperature", lambda: c.snapshot.ret, **temp),
        Value(r, "flow_target", "Flow target in use", lambda: c.snapshot.setpoint_d05, **temp),
        Value(r, "pressure", "Water pressure", lambda: c.snapshot.pressure,
              device_class=SensorDeviceClass.PRESSURE, unit=UnitOfPressure.BAR),
        Value(r, "modulation", "Burner modulation", lambda: c.snapshot.modulation, unit=PERCENTAGE,
              icon="mdi:fire"),
        FlowRequest(r), StatusCode(r), Fault(r), ControlState(r), StartsToday(r),
    ])


class Value(BoilerEntity, SensorEntity):
    def __init__(self, runtime, suffix, name, read: Callable[[], Any], device_class=None, unit=None, icon=None) -> None:
        super().__init__(runtime, suffix, name)
        self._read = read
        self._attr_device_class = device_class
        self._attr_native_unit_of_measurement = unit
        self._attr_state_class = SensorStateClass.MEASUREMENT
        self._attr_icon = icon

    @property
    def native_value(self):
        return self._read()


class FlowRequest(BoilerEntity, SensorEntity):
    """The flow in the last command; the live requests ride along."""

    _attr_device_class = SensorDeviceClass.TEMPERATURE
    _attr_native_unit_of_measurement = UnitOfTemperature.CELSIUS
    _attr_state_class = SensorStateClass.MEASUREMENT

    def __init__(self, runtime) -> None:
        super().__init__(runtime, "flow_request", "Flow sent")

    @property
    def native_value(self):
        command = self.coordinator.last_command
        return round(command.flow) if command else None

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        now = dt_util.utcnow().timestamp()
        flows = {r.source: r.flow for r in self.coordinator.resolved(now)}
        return {"requests": [
            {"source": q.source, "kind": q.kind, "label": q.label, "reason": q.reason,
             "flow": flows.get(q.source), "expires_at": q.expires_at}
            for q in self.runtime.requests.live(now)
        ]}


class StatusCode(BoilerEntity, SensorEntity):
    _attr_icon = "mdi:information-outline"

    def __init__(self, runtime) -> None:
        super().__init__(runtime, "status_code", "Status code")

    @property
    def native_value(self):
        return self.coordinator.snapshot.status

    @property
    def extra_state_attributes(self):
        status = self.coordinator.snapshot.status
        if not status:
            return {}
        code = lookup(status)
        return {"label": code.label, "explain": code.explain, "phase": code.phase}


class Fault(BoilerEntity, SensorEntity):
    _attr_icon = "mdi:alert-circle-outline"

    def __init__(self, runtime) -> None:
        super().__init__(runtime, "fault", "Fault")

    @property
    def native_value(self):
        return self.coordinator.snapshot.fault or "none"

    @property
    def extra_state_attributes(self):
        fault = self.coordinator.snapshot.fault
        if not fault:
            return {}
        code = lookup(fault)
        return {"label": code.label, "explain": code.explain, "who": code.who, "action": code.action}


class ControlState(BoilerEntity, SensorEntity):
    _attr_device_class = SensorDeviceClass.ENUM
    _attr_options = ["controlled", "own_settings", "falling_back"]

    def __init__(self, runtime) -> None:
        super().__init__(runtime, "control_state", "Control state")

    @property
    def native_value(self):
        return self.coordinator.state()


class StartsToday(BoilerEntity, SensorEntity):
    _attr_icon = "mdi:counter"
    _attr_state_class = SensorStateClass.TOTAL

    def __init__(self, runtime) -> None:
        super().__init__(runtime, "starts_today", "Burner starts today")

    @property
    def native_value(self):
        day = self.coordinator.today()
        return day.starts_heating + day.starts_hot_water + day.starts_unclassified

    @property
    def last_reset(self):
        # The count starts again at local midnight; without this a TOTAL reads as one growing total.
        return dt_util.start_of_local_day(self.coordinator._day) if self.coordinator._day else dt_util.start_of_local_day()

    @property
    def extra_state_attributes(self):
        day = asdict(self.coordinator.today())
        return {k: day[k] for k in ("starts_heating", "starts_hot_water", "starts_unclassified", "fan_starts")}
