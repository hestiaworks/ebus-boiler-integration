"""Talking to ebusd's command port, and the one message that controls the boiler.

Pure apart from `EbusdClient`, so the command and the parsing are tested
without Home Assistant. Ported from the boiler_test rig that proved control.
"""

from __future__ import annotations

import asyncio

from .codes import normalise
from .control import Command

# The boiler's own SetMode (B510 00) is defined passive ("uw") in the
# configuration ebusd downloads, so ebusd will never send it. This is the same
# field layout as an active write, from ebusd's expanded `find -f` output.
# ebusd forgets it on restart, so it is checked before every send.
DEFINITION = (
    "w,bai,SetModeOverride,Override,,08,b510,00,"
    "hcmode,m,UCH,0=auto;1=off;2=heat;3=water,,BoilerModus,"
    "flowtempdesired,m,D1C,,°C,,hwctempdesired,m,D1C,,°C,,"
    "hwcflowtempdesired,m,UCH,,°C,,ign,m,IGN:1,,,,"
    "disablehc,m,BI0:1,,,,disablehwctapping,m,BI1:1,,,,disablehwcload,m,BI2:1,,,,"
    "ign_1,m,IGN:1,,,,remotecontrolhcpump,m,BI0:1,,,,releasebackup,m,BI1:1,,,,"
    "releasecooling,m,BI2:1,,,"
)


def payload(command: Command) -> str:
    """Mode auto, hot-water flow '-' (no value), space heating off only on request."""
    return f"auto;{round(command.flow)};{round(command.hot_water)};-;{int(command.disable_hc)};0;0;0;0;0"


def _ok(reply: str | None) -> bool:
    return bool(reply) and not reply.strip().startswith("ERR")


def field(reply: str | None, index: int) -> str | None:
    if not _ok(reply):
        return None
    parts = reply.strip().split(";")
    return parts[index] if index < len(parts) else None


def number(reply: str | None) -> float | None:
    value = field(reply, 0)
    try:
        return float(value) if value not in (None, "-", "") else None
    except ValueError:
        return None


def status(reply: str | None) -> str | None:
    value = field(reply, 0)
    return normalise(value) if value not in (None, "-", "") else None


def flame(reply: str | None) -> bool | None:
    value = field(reply, 0)
    return None if value is None else value.strip().lower() == "on"


def fault(reply: str | None) -> str | None:
    """Currenterror: '-;-;-;-;-' is none; the first number is the active fault."""
    if not _ok(reply):
        return None
    for part in reply.strip().split(";"):
        if part.strip() not in ("", "-"):
            return normalise(f"F.{part.strip()}")
    return None


class EbusdClient:
    """ebusd's command port: a line in, a reply that ends with a blank line."""

    def __init__(self, host: str, port: int, timeout: float = 10.0) -> None:
        self.host = host
        self.port = port
        self.timeout = timeout

    async def _open(self):
        return await asyncio.wait_for(asyncio.open_connection(self.host, self.port), self.timeout)

    async def _ask(self, reader, writer, text: str) -> str:
        writer.write((text + "\n").encode())
        await writer.drain()
        data = b""
        while not data.endswith(b"\n\n"):
            chunk = await asyncio.wait_for(reader.read(4096), self.timeout)
            if not chunk:
                # Closed before the blank line that ends every reply: ebusd went away
                # mid-answer. Not an empty reply, which this boiler's writes do get.
                raise ConnectionError("ebusd closed the connection mid-reply")
            data += chunk
        return data.decode(errors="replace").strip()

    async def command(self, text: str) -> str:
        reader, writer = await self._open()
        try:
            return await self._ask(reader, writer, text)
        finally:
            writer.close()

    async def read_many(self, names: list[str] | tuple[str, ...], max_age: int = 50) -> dict[str, str]:
        """One connection, one read after another. A failed read becomes an 'ERR: …' value."""
        reader, writer = await self._open()
        try:
            out = {}
            for i, name in enumerate(names):
                try:
                    out[name] = await self._ask(reader, writer, f"read -m {max_age} -c bai {name}")
                except (OSError, TimeoutError) as err:
                    # A late reply would land on the next name: give up on this
                    # connection and mark the rest unread instead.
                    for rest in names[i:]:
                        out[rest] = f"ERR: {err or 'timeout'}"
                    break
            return out
        finally:
            writer.close()

    async def boiler_loaded(self) -> bool:
        """Has ebusd loaded the boiler's own message file? Without it nothing can be read."""
        return "FlowTemp" in await self.command("find -c bai FlowTemp")

    async def ensure_defined(self) -> bool:
        """Define SetModeOverride, but only once the boiler's file is loaded.

        SetModeOverride has the ID of the file's SetMode. Defined first (ebusd up
        before the boiler after a power cut), it makes ebusd reject the whole
        boiler file as a duplicate, and every read fails until ebusd reloads.
        """
        found = await self.command("find -w -c bai SetModeOverride")
        if "SetModeOverride" in found:
            return True
        if not await self.boiler_loaded():
            return False
        await self.command("define -r " + DEFINITION)
        return True

    async def repair(self) -> bool:
        """Reload ebusd's config files and rescan the boiler. True when its file is loaded."""
        await self.command("reload")
        await self.command("scan 08")
        return await self.boiler_loaded()

    async def send(self, command: Command) -> bool:
        """Define if needed, then write. True when ebusd accepted it."""
        values = payload(command)  # raises ValueError for a non-finite flow
        if not await self.ensure_defined():
            return False
        try:
            reply = await self.command(f"write -c bai SetModeOverride {values}")
        except ConnectionError:
            return False
        return not reply.startswith("ERR")
