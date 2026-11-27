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

    def answer(self, line: str) -> str:
        self.commands.append(line)
        parts = line.split()
        if not parts:
            return "ERR: invalid command"
        if parts[0] == "info":
            return "version: ebusd 25.1.25.1-1\nsignal: acquired"
        if parts[0] == "find":
            return "w,bai,SetModeOverride,Override" if self.defined and "SetModeOverride" in line else ""
        if parts[0] == "define":
            self.defined = True
            return "done"
        if parts[0] == "read":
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
