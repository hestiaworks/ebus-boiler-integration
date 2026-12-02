"""Every constant and default the boiler module uses, in one place.

Values come from the design (nspanel-companion hub,
docs/design/ebus-boiler/2026-11-27-ebus-boiler-design.md).
"""

from __future__ import annotations

DOMAIN = "ebus_boiler"

# ebusd's command port on Home Assistant's internal network: the add-on's
# hostname, not an address. Port 8888 must never be opened to the LAN.
DEFAULT_HOST = "b4d7ad18-ebusd"
DEFAULT_PORT = 8888

# Flow and hot water, °C.
DEFAULT_FLOW_LOW = 30
DEFAULT_FLOW_HIGH = 55
DEFAULT_FLOW_UNLINKED = 42
FLOW_LIMITS = (30, 75)  # d.71 caps the boiler at 75
DEFAULT_HOT_WATER = 45
HOT_WATER_RANGE = (35, 55)

# Sending. The boiler drops a setpoint about 13–15 min after the last command.
SEND_INTERVAL = 60
MIN_SEND_GAP = 15
HYSTERESIS = 1.0
FALLING_BACK_AFTER = 180
BOILER_REVERTS_AFTER = 900

# Polling, seconds.
FAST_POLL = 10
MINUTE_POLL = 60
SLOW_POLL = 600

# Heat requests (contract).
REQUEST_TTL = 600
# After a restart, a saved request is held at least this long, so its requester
# (renewing every 60 s) can renew it before the boiler hears 'nobody wants heat'.
STARTUP_HOLD = 2 * SEND_INTERVAL
REQUEST_KINDS = ("fixed", "radiator", "floor")
# How long the outdoor average a request brought is believed. Requesters renew
# every 60 s, so ten minutes (one request TTL) without a newer value means ten
# missed renewals: whoever sent it has stopped, and the weather curve goes
# back to the fixed radiator flow rather than heat for a night that has ended.
OUTDOOR_FRESH_FOR = REQUEST_TTL
# What a request may say about its room and the house, °C.
ROOM_TEMPERATURE_LIMITS = (-30, 60)
OUTDOOR_LIMITS = (-50, 50)

# After a power cut or restart.
RESTART_RESUME = "resume"
RESTART_ALWAYS_ON = "always_on"
RESTART_ALWAYS_OFF = "always_off"
RESTART_OPTIONS = (RESTART_RESUME, RESTART_ALWAYS_ON, RESTART_ALWAYS_OFF)
DEFAULT_RESTART = RESTART_RESUME
DEFAULT_SPACE_OFF_WHEN_IDLE = True

# Adaptive flow (D4), off by default. Weather curve: 40 °C at +10 outside,
# rising linearly to 50 °C at −10.
ADAPTIVE_DEFAULTS = {
    "enabled": False,
    "base": 40.0,
    "step": 2.0,
    "too_slow": 0.2,
    "wait_min": 30.0,
    "ceiling": 55.0,
    "back_within": 0.3,
    "weather_curve": False,
}
WEATHER_CURVE = ((10.0, 40.0), (-10.0, 50.0))

# History kept in the store.
STARTS_KEEP_DAYS = 35
DAYS_KEEP = 400

# Diagnostics thresholds (not settings).
GAP_C = 5.0
GAP_WARN_MIN = 20
GAP_CRIT_MIN = 60
PRESSURE_LOW = 0.8
MINIMUM_SHARE_INFO = 0.6
HOT_WATER_SHARE_INFO = 0.5
MIN_MODULATION = 33

# Linking: the oldest version of each other module this one can talk to.
MIN_VERSIONS = {"room_thermostat": "0.17.0", "underfloor_heating": "0.1.0"}

# The test integration this replaces. Both must never send.
BOILER_TEST_CONTROL = "switch.boiler_test_control_active"

SIGNAL_UPDATE = "ebus_boiler_update"
STORE_KEY = DOMAIN
STORE_VERSION = 1

# The page: a sidebar panel, like room_thermostat's. Bump the cache key with the manifest.
PAGE_COMPONENT = "ebus-boiler-page"
PAGE_URL_PATH = "boiler"
PAGE_MODULE_URL = "/ebus_boiler/frontend/ebus-boiler-page.js?v=0.1.24"
