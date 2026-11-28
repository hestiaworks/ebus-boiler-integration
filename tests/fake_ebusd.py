"""A stand-in for ebusd's command port: enough of it to drive the boiler module."""

from __future__ import annotations

import asyncio


class FakeEbusd:
    def __init__(self, values: dict[str, str] | None = None) -> None:
        self.values = {
            "Statenumber": "0", "Flame": "off", "ModulationDesired": "0.0",
            "FlowTemp": "35.00;ok", "ReturnTemp": "30.00;64911;ok",
            "WaterPressure": "1.541;ok", "PumpPower": "55", "FlowTempDesired": "42.00",
            "RemainingBoilerblocktime": "0", "Status01": "35.0;30.0;-;-;-;off",
            "Currenterror": "-;-;-;-;-", "FanStarts": "27190", "HcHours": "668", "FanHours": "801",
            **(values or {}),
        }
        self.defined = False
        self.loaded = True  # the boiler's own message file (vaillant/08.bai.csv)
        self.writes: list[str] = []
        self.commands: list[str] = []
        self.server: asyncio.base_events.Server | None = None
        self.port = 0
        self.delays: dict[str, float] = {}  # name -> seconds before answering a read
        self.write_reply = "done"
        self.close_on_write = False  # drop the connection instead of answering a write

    async def start(self, port: int = 0) -> int:
        self.server = await asyncio.start_server(self._client, "127.0.0.1", port)
        self.port = self.server.sockets[0].getsockname()[1]
        return self.port

    async def stop(self) -> None:
        if self.server:
            self.server.close()
            await self.server.wait_closed()
            self.server = None

    def restart(self) -> None:
        """ebusd restarted: it forgets every message defined at runtime."""
        self.defined = False

    def power_cut(self) -> None:
        """ebusd came back before the boiler: nothing defined, the boiler's file not loaded yet."""
        self.defined = False
        self.loaded = False

    def boiler_answers(self) -> None:
        """The boiler finished booting and ebusd loads its file, which fails if
        SetModeOverride (same ID as the file's SetMode) was defined first."""
        self.loaded = not self.defined

    def answer(self, line: str) -> str:
        self.commands.append(line)
        parts = line.split()
        if not parts:
            return "ERR: invalid command"
        if parts[0] == "info":
            return "version: ebusd 25.1.25.1-1\nsignal: acquired"
        if parts[0] == "find":
            if "SetModeOverride" in line:
                return "w,bai,SetModeOverride,Override" if self.defined else ""
            name = parts[-1]
            return f"r,bai,{name}" if self.loaded and name in self.values else ""
        if parts[0] == "reload":
            self.defined = False
            self.loaded = False
            return "done"
        if parts[0] == "scan" and parts[1:] == ["08"]:
            self.boiler_answers()
            return "08;Vaillant;BAI00;5013;1303"
        if parts[0] == "define":
            self.defined = True
            return "done"
        if parts[0] == "read":
            if not self.loaded:
                return "ERR: element not found"
            return self.values.get(parts[-1], "ERR: element not found")
        if parts[0] == "write":
            if not self.defined:
                return "ERR: element not found"
            self.writes.append(parts[-1])
            return self.write_reply
        return "ERR: command not found"

    async def _client(self, reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
        try:
            while line := await reader.readline():
                text = line.decode().strip()
                delay = self.delays.get(text.split()[-1] if text.startswith("read") else "", 0)
                if delay:
                    await asyncio.sleep(delay)
                if self.close_on_write and text.startswith("write"):
                    break
                writer.write((self.answer(text) + "\n\n").encode())
                await writer.drain()
        except ConnectionError:
            pass  # the client gave up on this connection, as it should after a timeout
        finally:
            writer.close()
