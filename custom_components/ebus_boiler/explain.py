"""Who wants heat, and why the boiler sends the flow it sends, in plain words.

A radiator room never asks for a temperature: it says it wants heat, and the
boiler picks the flow. So the flow is said once, with its reason, and a row
names a temperature only when that requester changed it. Pure.
"""

from __future__ import annotations

from .control import Command, Resolved, Settings, base_flow
from .requests import Request

SOURCE = {"radiator": "radiators", "floor": "floor"}


def _c(value: float) -> str:
    return f"{round(value)} °C"


def who_wants_heat(
    live: list[Request],
    resolved: list[Resolved],
    rooms: dict[str, dict],
    settings: Settings,
    command: Command | None,
    enabled: bool,
    linked: bool,
    outdoor: float | None,
    others: list[dict] | None = None,
) -> dict:
    """`others`: every Room Thermostat room, so the rooms not asking are listed too."""
    manual = settings.flow_mode == "manual"
    flows = {} if manual else {r.source: r.flow for r in resolved}
    base = base_flow(settings.adaptive, outdoor)
    asking = [f for f in flows.values() if f is not None]
    winner = max(asking) if asking else None

    # "Highest" only means something when the requests differ.
    stands_out = len({round(f) for f in asking}) > 1
    rows = []
    for request in live:
        flow = flows.get(request.source)
        if manual:
            note = None
        elif request.kind != "fixed" and request.flow is not None:
            note = f"asks for at least {_c(request.flow)}"
            if flow is not None and round(flow) != round(request.flow):
                note += f" · {_c(flow)}"
        elif request.kind == "floor":
            note = "asks for floor heat"
        elif flow is None:
            note = None
        elif request.kind == "radiator" and round(flow) > round(base):
            note = f"asks for {_c(flow)} · warming slowly"
        else:
            note = f"asks for {_c(flow)}"
        room = rooms.get(request.source, {})
        if not room and others:
            # A floor room asks as "<id>_floor"; Room Thermostat's own view fills the gaps.
            room_id = request.source.split(".", 1)[1].removesuffix("_floor")
            room = next((o for o in others if o["id"] == room_id), {})
        rows.append({
            "name": request.label, "source": SOURCE.get(request.kind, request.source.split(".", 1)[0].replace("_", " ")),
            "temperature": room.get("temperature"), "target": room.get("target"), "action": room.get("action"),
            "note": note, "highest": stands_out and flow is not None and flow == winner, "asking": True, "state": "asking",
        })
    asking_ids = {r.source.split(".", 1)[1].removesuffix("_floor") for r in live if r.source.startswith("room_thermostat.")}
    quiet = [o for o in (others or []) if o["id"] not in asking_ids]
    for o in quiet:
        rows.append({
            "name": o["name"], "source": o["source"], "temperature": o.get("temperature"), "target": o.get("target"),
            "action": o.get("action"), "note": None, "highest": False, "asking": False,
            "state": "off" if o.get("mode") == "off" else "not_asking",
        })
    asking = f"{len(live)} asking" + (f", {len(quiet)} {'room' if len(quiet) == 1 else 'rooms'} not" if quiet else "")

    if not enabled or command is None:
        return {"flow": None, "why": "Control is off: the boiler runs on its own settings.", "summary": "control off" if not quiet else f"{asking} · control off", "rows": rows}
    if command.disable_hc:
        return {"flow": "no heating", "why": "Nobody is asking for heat, so space heating is off.", "summary": "nobody asking" if not quiet else f"nobody asking, {len(quiet)} {'room' if len(quiet) == 1 else 'rooms'} quiet", "rows": rows}
    sent = _c(command.flow)
    if manual:
        why = f"Manual: {sent}, set in Settings, is sent whenever anything wants heat."
    elif not linked:
        why = f"Nothing is linked, so the fixed flow from Settings, {sent}, is sent."
    elif winner is None:
        why = (f"Only floor rooms are asking; the floor loops bring their heat. The lowest flow, {sent}, is sent."
               if live else f"Nobody is asking for heat; the lowest flow, {sent}, is sent.")
    else:
        top = next(r for r in live if flows.get(r.source) == winner)
        if top.kind == "fixed":
            why = f"{top.label} needs at least {_c(winner)}, the most of any request."
            if any(r.kind == "radiator" for r in live):
                why += f" Radiator rooms on their own would get the radiator flow, {_c(base)}."
        elif top.flow is not None and round(top.flow) == round(winner):
            why = f"{top.label} asks for at least {_c(winner)}, the most of any request."
        elif round(winner) > round(base):
            why = f"{top.label} is warming slowly, so adaptive flow raised it to {_c(winner)}."
        elif settings.adaptive.weather_curve and outdoor is not None:
            # The curve chose it, not the fixed value in Settings: say so, with the outdoor it read.
            why = f"Radiator rooms get the radiator flow from the weather curve, {_c(base)} at {_c(outdoor)} outside."
        else:
            why = f"Radiator rooms get the radiator flow, {_c(base)} (set in Settings)."
        if round(command.flow) != round(winner):
            limit = "lowest" if command.flow > winner else "highest"
            why += f" Limited to {sent}, your {limit} flow."
    return {"flow": sent, "why": why, "summary": f"{asking} · sending {sent}" if live or quiet else f"sending {sent}", "rows": rows}
