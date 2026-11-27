"""The page: registered as a panel, served, and free of mistakes made before.

The page is one file of JavaScript with no build step and no test runner, so
these are the checks that catch failures invisible from Python (several are
lessons from room_thermostat's page).
"""

import json
from pathlib import Path

import pytest

from custom_components.ebus_boiler.const import DOMAIN, PAGE_COMPONENT, PAGE_MODULE_URL, PAGE_URL_PATH

ROOT = Path(__file__).parent.parent / "custom_components/ebus_boiler"
PAGE = ROOT / "frontend/ebus-boiler-page.js"


@pytest.fixture
def source() -> str:
    return PAGE.read_text()


def test_it_defines_the_element_home_assistant_looks_for(source):
    assert f'customElements.define("ha-panel-{PAGE_COMPONENT}"' in source


def test_the_constructor_sets_no_reflected_dom_property(source):
    constructor = source[source.index("constructor() {"): source.index("set hass(")]
    for reflected in ("this.hidden =", "this.title =", "this.id =", "this.slot ="):
        assert reflected not in constructor


def test_the_fonts_are_injected_into_the_document(source):
    # @font-face inside a shadow root is ignored by Chromium.
    assert "document.head.appendChild" in source
    assert "/ebus_boiler/frontend/fonts/barlow-400.woff2" in source


def test_the_cache_key_follows_the_manifest():
    version = json.loads((ROOT / "manifest.json").read_text())["version"]
    assert PAGE_MODULE_URL.endswith(f"?v={version}")


def test_container_queries_not_media_queries(source):
    # The phone layout follows the page's width, as on the canvas.
    assert "@container page (max-width:760px)" in source
    assert "@media (max-width" not in source


async def test_panel_registered(hass, boiler):
    panels = hass.data["frontend_panels"]
    assert PAGE_URL_PATH in panels
    assert panels[PAGE_URL_PATH].sidebar_title == "Boiler"
    assert panels[PAGE_URL_PATH].component_name == PAGE_COMPONENT
    assert panels[PAGE_URL_PATH].require_admin is True


def test_no_module_named_like_a_home_assistant_platform():
    # Home Assistant loads <integration>/logbook.py as a logbook platform and
    # errors when it is not one; the decision log must live under another name.
    assert not (ROOT / "logbook.py").exists()


async def test_code_catalog_is_loaded_off_the_event_loop(hass, boiler):
    # Reading codes.json in the event loop trips Home Assistant's blocking-call
    # detector; setup loads it in the executor first.
    from custom_components.ebus_boiler import codes

    assert codes._catalog.cache_info().currsize == 1
    assert codes._LOADED_IN_EXECUTOR is True
