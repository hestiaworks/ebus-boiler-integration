#!/usr/bin/env bash
# Put the working copy on the Home Assistant host and restart core.
#
# Faster than publishing: no tag, no HACS download, and no version number
# spent on an experiment. Releases still go through HACS; this is the loop
# between them.
set -euo pipefail

# No default: the address of someone's Home Assistant does not belong in a
# public repository. Pass it, or set EBUS_BOILER_HOST.
HOST="${1:-${EBUS_BOILER_HOST:?pass the Home Assistant host, or set EBUS_BOILER_HOST}}"
TARGET="/config/custom_components/ebus_boiler"

rsync -a --delete --exclude '__pycache__' \
  custom_components/ebus_boiler/ "root@${HOST}:${TARGET}/"

VERSION="$(python3 -c 'import json;print(json.load(open("custom_components/ebus_boiler/manifest.json"))["version"])')"
echo "deployed ${VERSION} to ${HOST}"
ssh "root@${HOST}" 'ha core restart'
