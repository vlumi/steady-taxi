#!/bin/sh
# Stops every car started on this machine.
set -eu
cd "$(dirname "$0")"

export COMPOSE_PROFILES=clock
projects=$(docker compose ls --all --quiet | grep -E '^steady-taxi-[0-9]+$' || true)
for project in $projects; do
  docker compose --project-name "$project" down
done
