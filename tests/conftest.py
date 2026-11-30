"""pytest-homeassistant-custom-component needs custom integrations enabled."""

import pytest


@pytest.fixture(autouse=True)
def auto_enable_custom_integrations(request):
    """Custom integrations on; the recorder first, for tests marked `recorder`.

    The recorder fixture must start before Home Assistant does, and this
    autouse fixture is what starts it, so the order is decided here.
    """
    if request.node.get_closest_marker("recorder"):
        request.getfixturevalue("recorder_mock")
    request.getfixturevalue("enable_custom_integrations")
    yield


@pytest.fixture(autouse=True, scope="session")
def _start_the_dns_resolvers_thread():
    """Let pycares start its thread before any test counts the threads.

    The websocket tests open a real connection, which resolves a name, which
    has aiohttp's DNS resolver spawn a daemon thread that lives for the
    process. It is created once, so exactly one test sees a thread appear
    underneath it and fails a cleanup check it had nothing to do with.

    Starting it here means every test's before-and-after count agrees.
    """
    try:
        import pycares
    except ImportError:
        yield
        return
    channel = pycares.Channel()
    try:
        yield
    finally:
        channel.cancel()


@pytest.fixture
async def fake_ebusd(socket_enabled):
    """A running stand-in for ebusd's command port, on localhost."""
    from .fake_ebusd import FakeEbusd

    fake = FakeEbusd()
    await fake.start()
    yield fake
    await fake.stop()


@pytest.fixture
async def boiler(hass, fake_ebusd):
    """The integration set up against the fake ebusd; unloaded afterwards."""
    from pytest_homeassistant_custom_component.common import MockConfigEntry

    from custom_components.ebus_boiler.const import DOMAIN

    entry = MockConfigEntry(domain=DOMAIN, title="Boiler", unique_id=DOMAIN,
                            data={"host": "127.0.0.1", "port": fake_ebusd.port})
    entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    yield entry
    await hass.config_entries.async_unload(entry.entry_id)
    await hass.async_block_till_done()


@pytest.fixture(autouse=True)
def _no_send_retry_wait(monkeypatch):
    """A missed write is tried again after 5 s; tests need not wait for it."""
    from custom_components.ebus_boiler import coordinator

    monkeypatch.setattr(coordinator, "SEND_RETRY_S", 0)
