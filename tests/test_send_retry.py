"""A command ebusd did not take is tried again within seconds, not a minute later.

On a busy or weak Wi-Fi link to the adapter ebusd often answers a write with
"read timeout" or "arbitration lost". Three misses in a row showed "Falling
back" although the next try would have gone through.
"""

from custom_components.ebus_boiler import coordinator as coord, ebusd
from custom_components.ebus_boiler.control import Command
from custom_components.ebus_boiler.coordinator import BoilerCoordinator
from custom_components.ebus_boiler.requests import Requests
from custom_components.ebus_boiler.store import BoilerStore


async def _coordinator(hass, fake_ebusd, answers):
    store = BoilerStore(hass)
    await store.async_load()
    store.enabled = True
    c = BoilerCoordinator(hass, ebusd.EbusdClient("127.0.0.1", fake_ebusd.port, timeout=1), store, Requests(),
                          timers=False)
    calls = []

    async def send(command):
        calls.append(command)
        return answers.pop(0)

    c.client.send = send
    return c, calls


async def test_a_missed_send_is_tried_again_at_once(hass, fake_ebusd, monkeypatch):
    monkeypatch.setattr(coord, "SEND_RETRY_S", 0)
    c, calls = await _coordinator(hass, fake_ebusd, [False, True])
    await c._send(Command(42, 45, False), now=100)
    assert len(calls) == 2
    assert c.last_ok_at == 100


async def test_retries_stop_after_three_tries(hass, fake_ebusd, monkeypatch):
    monkeypatch.setattr(coord, "SEND_RETRY_S", 0)
    c, calls = await _coordinator(hass, fake_ebusd, [False, False, False, True])
    await c._send(Command(42, 45, False), now=100)
    assert len(calls) == 3
    assert c.last_ok_at is None
