# Boiler (eBUS)

A Home Assistant integration that drives an eBUS boiler's flow temperature from
what the house asks for, and explains in plain English what the boiler is
doing.

It is built for and tested on a **Protherm Jaguar Condens 18/24**
(Vaillant BAI00 controller) through [ebusd](https://github.com/john30/ebusd).
Other boilers will need their own message definition.

## What it does

- Sends the flow setpoint every 60 s over eBUS (`SetModeOverride`, B510 00).
  The highest live heat request wins, within your lowest and highest flow.
- Keeps control after a power cut. "After a power cut or restart" can resume the
  last state, always turn control on, or always leave it off.
- Shows the boiler's status and fault codes in plain English, each with an
  explanation, who fixes it and the first thing to check.
- Counts every burner start, heating or hot water, from the status code read
  every 10 s, and keeps its own history: starts per day, burn lengths, duty cycle
  and time at minimum power.
- Raises a problem sensor for each diagnosis: fault, flow gap, low pressure,
  ebusd not answering, demand below the boiler's minimum, and hot water's share of
  starts.
- Adds a **Boiler** page to the sidebar, with Now, History and Settings tabs.

## Requirements

- The ebusd add-on (or any ebusd) with its command port reachable from Home
  Assistant, started with `--enabledefine`. The boiler's own SetMode is defined
  passive, so this integration defines an active copy and re-defines it whenever
  ebusd restarts.
- An eBUS adapter in enhanced mode (`ens:<adapter>:9999`).
- On boilers with a 24 V room-thermostat input, its bridge must be in place, or
  the boiler refuses to heat whatever eBUS says.
- Keep ebusd's command port closed to your network. Home Assistant reaches the
  add-on on its internal hostname.

## Install

Add `https://github.com/hestiaworks/ebus-boiler-integration` as a custom
repository in the Marketplace (category: integration), install **Boiler (eBUS)**,
restart, then add the integration. The defaults point at the ebusd add-on
(`b4d7ad18-ebusd`, port 8888).

Control starts **off**. Turn it on from the page or the `Control` switch.

## Working with other modules

Room Thermostat (0.17.0 or later) and Underfloor heating link to the boiler
from either page and then ask it for heat:

| Service | What it does |
| --- | --- |
| `ebus_boiler.request_heat` | `source`, `kind` (`fixed`, `radiator` or `floor`), optional `flow` (20–75 °C; for `fixed` the flow itself, for `radiator` and `floor` "at least this flow"), `label`, `reason`, `ttl` (default 600 s); for adaptive flow and the weather curve (0.1.24) optional `rate` (°C/h the room is warming now), `temperature` and `target` (the room's, −30–60 °C) and `outdoor` (the house's outdoor average, −50–50 °C; the newest one heard in the last 10 min is used). Renew every 60 s while heat is wanted |
| `ebus_boiler.cancel_heat` | `source` |
| `ebus_boiler.link` / `unlink` | Used by the other modules' Link buttons |
| `ebus_boiler.import_history` | Fill missing history from a recorder export (`entity_id,state,last_updated_ts`, optionally gzipped). The path must be in `allowlist_external_dirs` |

With nothing linked, the boiler sends the fixed flow from Settings and never
turns space heating off by itself.

Every one of these services refuses a non-admin user. Other modules and
automations (which call with no user) and admins may call them, so a script,
Node-RED flow or AppDaemon app that calls them must run as an admin user or
from an automation. Settings · Linked modules shows each module, what goes each
way, the last request and both versions.

## Switching over from a test integration

If something else already sends the setpoint, turn that off first. Two
controllers on one bus fight each other. This integration refuses to turn
control on while `switch.boiler_test_control_active` is on.

## Development

```sh
python -m pytest -q
NODE_PATH=<dir with playwright> node tools/preview/preview.mjs --tab Now --out /tmp/boiler
```

The preview renders the page against a stand-in Home Assistant at desktop and
phone width.
