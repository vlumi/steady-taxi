#!/bin/sh
# Starts one simulated car per taxi and waits until each answers.
# Taxi n runs as its own compose project, with its bridge on port 8764 + n.
#
#   TAXIS=2 sim/up.sh        start two cars
#   sim/up.sh down           stop every car
#   TIME_SCALE=2 sim/up.sh   start a car whose simulation runs twice as fast
set -eu
cd "$(dirname "$0")"

if [ "${1:-up}" = down ]; then
  export COMPOSE_PROFILES=clock
  projects=$(docker compose ls --all --quiet | grep -E '^steady-taxi-[0-9]+$' || true)
  for project in $projects; do
    docker compose --project-name "$project" down
  done
  exit 0
fi

if [ -n "${MAP_PATH:-}" ]; then
  if [ ! -f "$MAP_PATH/lanelet2_map.osm" ]; then
    echo "MAP_PATH has no lanelet2_map.osm: $MAP_PATH" >&2
    exit 1
  fi
elif [ ! -f "$HOME/autoware_data/maps/sample-map-planning/lanelet2_map.osm" ]; then
  ./fetch-map.sh
fi
node ../server/src/map/writeCarMap.ts generated/lanelet2_map.osm

if [ "${TIME_SCALE:-1}" != 1 ]; then
  export COMPOSE_PROFILES=clock USE_SIM_TIME=true
fi

taxi=1
while [ "$taxi" -le "${TAXIS:-1}" ]; do
  BRIDGE_PORT=$((8764 + taxi)) docker compose --project-name "steady-taxi-$taxi" up --detach --wait
  taxi=$((taxi + 1))
done
