# Plan

## The idea

A browser sandbox where simulated taxis drive on a map. Two things to click: send a taxi somewhere, and change the world by dropping an obstacle. Later, rules and a score make it a game.

## Steps

1. **One car, one click.** A single command starts one car and a web app. The page draws the lanelet map, shows the car's live position and state, and sends the car to a clicked point through Autoware's AD API (set the route, engage). Done when a car can be watched driving to a clicked point in the browser.
2. **Obstacles.** Click to drop and remove a parked car or a pedestrian (the simulator's dummy perception objects), and watch how the taxi copes.
3. **A small fleet.** Two or three cars, each in its own container with its own ROS domain ID, and a simple dispatcher that picks a car for a ride.
4. **Record and replay.** Save a session (map, car positions over time, obstacles) to a file, and a static viewer that plays it back without a simulator, so runs can be shown on a web page.
5. **Game rules.** Candidates: a dispatcher game (ride requests with timers, score on waiting time) and a trickster game (place obstacles that delay the taxis without making them fail). Designed around real-time driving at city speeds.
6. **A real place.** A Lanelet2 map of a few blocks of a well-known public area, made from OpenStreetMap data or drawn by hand.

## What is known to work (2026-12-15, Apple silicon Mac, Docker Desktop)

- The `ghcr.io/autowarefoundation/autoware:universe-jazzy` arm64 image runs the full planning stack on the CPU. The `core-jazzy` image lacks `autoware_launch` and the behavior planner.
- Docker Desktop's VM caps the socket buffer at 4 MB, and the image's CycloneDDS config asks for 10 MB, so nodes fail at startup. `sim/cyclonedds.xml` is that config without the line.
- RViz is off with `rviz:=false`.
- With the initial pose and a goal published from the command line and the car engaged through the AD API, it drove 80 m and arrived.
- Map coordinates are MGRS 54SVE local: UTM zone 54 minus 400000 east and 3900000 north. `tools/poses.py <lanelet2_map.osm>` computes lanelet start and end poses that way.

## Open questions for step 1

- `sim/compose.yaml` merges the upstream demo compose file and the overlay that worked on 2026-12-15 into one file. Its syntax is checked, but it has not been started in this form yet: run it first.
- How the web back end talks to ROS 2: rosbridge or a small node inside the container, or the AD API's own HTTP adapter if the image ships one. Check what the image contains before choosing.
- CPU and memory per car, measured, since it decides how many cars fit.
- How long the stack takes to come up, and how to tell from outside that it is ready.

## Constraints

- Runs locally only. No hosting; step 4 is how runs get shown.
- No perception: simulators with virtual sensors need an Nvidia GPU.
- Costs are time and CPU only: no paid services.
