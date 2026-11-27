"""Add the boiler: where ebusd's command port is, and proof that it answers."""

from __future__ import annotations

from typing import Any

import voluptuous as vol
from homeassistant.config_entries import ConfigFlow, ConfigFlowResult

from .const import DEFAULT_HOST, DEFAULT_PORT, DOMAIN
from .ebusd import EbusdClient


class BoilerConfigFlow(ConfigFlow, domain=DOMAIN):
    VERSION = 1

    async def async_step_user(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        await self.async_set_unique_id(DOMAIN)
        self._abort_if_unique_id_configured()
        errors: dict[str, str] = {}
        if user_input is not None:
            client = EbusdClient(user_input["host"], user_input["port"], timeout=5)
            try:
                reply = await client.command("info")
            except (OSError, TimeoutError):
                reply = ""
            if "version" in reply:
                return self.async_create_entry(title="Boiler", data=user_input)
            errors["base"] = "cannot_connect"
        schema = vol.Schema({
            vol.Required("host", default=DEFAULT_HOST): str,
            vol.Required("port", default=DEFAULT_PORT): int,
        })
        return self.async_show_form(step_id="user", data_schema=schema, errors=errors)
