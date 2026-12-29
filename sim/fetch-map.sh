#!/bin/sh
# Downloads Autoware's sample map into the maps directory (~/autoware_data/maps unless
# MAPS_DIR says otherwise), from the address and with the checksum of Autoware's
# demo_artifacts Ansible role.
set -eu

url=https://autoware-files.s3.us-west-2.amazonaws.com/maps/demos/sample-map-planning.zip
sha256=5536fce7bb8db7688fdf94ec004118b898637ad0d5b6175108b10989dd6e93b9
maps="${MAPS_DIR:-${HOME}/autoware_data/maps}"
archive="${maps}/sample-map-planning.zip"

mkdir -p "$maps"
echo "Downloading the sample map to ${maps}/sample-map-planning" >&2
curl --fail --location --silent --show-error --output "$archive" "$url"

if command -v sha256sum >/dev/null; then
  actual=$(sha256sum "$archive" | cut -d ' ' -f 1)
else
  actual=$(shasum -a 256 "$archive" | cut -d ' ' -f 1)
fi
if [ "$actual" != "$sha256" ]; then
  echo "The downloaded map does not match its checksum; left at ${archive}" >&2
  exit 1
fi

unzip -q -o "$archive" -d "$maps"
rm "$archive"
