"""The command sent to the boiler, and reading ebusd's replies."""

from custom_components.ebus_boiler import ebusd
from custom_components.ebus_boiler.control import Command


def test_payload_shape():
    # A real Tado on the bus: auto;72.5;45.0;-;0;0;0;0;0;0
    assert ebusd.payload(Command(42, 45, False)) == "auto;42;45;-;0;0;0;0;0;0"
    assert ebusd.payload(Command(41.6, 45, True)) == "auto;42;45;-;1;0;0;0;0;0"


def test_reply_parsing():
    assert ebusd.number("39.69;ok") == 39.69
    assert ebusd.number("ERR: element not found") is None
    assert ebusd.number("-") is None
    assert ebusd.status("7") == "S.07"
    assert ebusd.status("ERR: timeout") is None
    assert ebusd.flame("on") is True and ebusd.flame("off") is False
    assert ebusd.fault("-;-;-;-;-") is None
    assert ebusd.fault("22;-;-;-;-") == "F.22"
    assert ebusd.field("39.0;38.5;-;-;-;off", 5) == "off"


async def test_client_reads_many_on_one_connection(fake_ebusd):
    fake = fake_ebusd
    client = ebusd.EbusdClient("127.0.0.1", fake.port)
    got = await client.read_many(["FlowTemp", "Statenumber", "Nope"], max_age=8)
    assert got["FlowTemp"] == "35.00;ok"
    assert got["Statenumber"] == "0"
    assert got["Nope"].startswith("ERR")
    assert fake.commands[0] == "read -m 8 -c bai FlowTemp"


async def test_send_defines_first(fake_ebusd):
    fake = fake_ebusd
    client = ebusd.EbusdClient("127.0.0.1", fake.port)
    assert await client.send(Command(42, 45, False)) is True
    assert fake.writes == ["auto;42;45;-;0;0;0;0;0;0"]
    assert any(c.startswith("define -r w,bai,SetModeOverride") for c in fake.commands)


async def test_never_defines_before_the_boilers_file_is_loaded(fake_ebusd):
    """After a power cut, defining SetModeOverride first makes ebusd reject the boiler's file."""
    from custom_components.ebus_boiler.control import Command
    from custom_components.ebus_boiler.ebusd import EbusdClient

    fake_ebusd.power_cut()
    client = EbusdClient("127.0.0.1", fake_ebusd.port, timeout=2)
    assert await client.send(Command(40, 45, False)) is False
    assert not any(c.startswith("define") for c in fake_ebusd.commands)
    fake_ebusd.boiler_answers()
    assert fake_ebusd.loaded
    assert await client.send(Command(40, 45, False)) is True


async def test_repair_reloads_and_rescans(fake_ebusd):
    from custom_components.ebus_boiler.ebusd import EbusdClient

    fake_ebusd.loaded, fake_ebusd.defined = False, True  # today's state: the file was rejected
    client = EbusdClient("127.0.0.1", fake_ebusd.port, timeout=2)
    assert await client.repair() is True
    assert fake_ebusd.commands[-3:-1] == ["reload", "scan 08"]
