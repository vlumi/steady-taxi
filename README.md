# Steady Taxi

A sandbox for playing with self-driving taxis in simulation. Each taxi is a real [Autoware](https://autoware.org) planning stack running in a container; a web page shows the map, and you click where a taxi should go or drop an obstacle in its way.

These taxis are steady: they keep to the speed limit, stop for everything and never cut a corner.

## Status

Just started. The web app does not exist yet. See [PLAN.md](PLAN.md).

## The simulator

One car on Autoware's sample map, without a display:

```sh
HOST_UID=$(id -u) HOST_GID=$(id -g) docker compose -f sim/compose.yaml up
```

It needs Docker and the sample map in `~/autoware_data/maps/sample-map-planning`. The car has no perception: it sees only the obstacles the sandbox places.

## Layout

```
sim/compose.yaml      one car: the planning simulator, headless
sim/cyclonedds.xml    DDS config that works inside Docker Desktop's VM
tools/poses.py        reads a Lanelet2 map and prints lanelets in the map's local coordinates
```

## Limits

This is a toy for learning how Autoware behaves. It runs on one machine, the cars drive in real time, and nothing here is a safety or quality claim about Autoware.
