# Plan

## The idea

A browser sandbox where simulated taxis drive on a map. Two things to click: send a taxi somewhere, and change the world by dropping an obstacle. Later, rules and a score make it a game.

## Steps

1. **One car, one click.** _Done._ A single command starts one car and a web app. The page draws the lanelet map, shows the car's live position and state, and sends the car to a clicked point through Autoware's AD API (set the route, engage). Done when a car can be watched driving to a clicked point in the browser.
2. **Obstacles.** Click to drop and remove a parked car or a pedestrian (the simulator's dummy perception objects), and watch how the taxi copes.
3. **A small fleet.** Two or three cars, each in its own container with its own ROS domain ID, and a simple dispatcher that picks a car for a ride.
4. **Record and replay.** Save a session (map, car positions over time, obstacles) to a file, and a static viewer that plays it back without a simulator, so runs can be shown on a web page.
5. **Game rules.** Candidates: a dispatcher game (ride requests with timers, score on waiting time) and a trickster game (place obstacles that delay the taxis without making them fail). Designed around real-time driving at city speeds.
6. **A real place.** A Lanelet2 map of a few blocks of a well-known public area, made from OpenStreetMap data or drawn by hand.

## What is known to work (2026-12-28, Apple silicon Mac, Docker Desktop)

- The `ghcr.io/autowarefoundation/autoware:universe-jazzy` arm64 image runs the full planning stack on the CPU. The `core-jazzy` image lacks `autoware_launch` and the behavior planner.
- Docker Desktop's VM caps the socket buffer at 4 MB, and the image's CycloneDDS config asks for 10 MB, so nodes fail at startup. `sim/cyclonedds.xml` is that config without the line.
- RViz is off with `rviz:=false`.
- Map coordinates are MGRS local: the UTM coordinate modulo 100 km. The grid comes from the map's `map_projector_info.yaml`.
- The image has no rosbridge, and the AD API's own HTTP adapter serves only the interface version. It does ship rclpy and tornado, so `sim/bridge/bridge.py` runs unmodified in a second container that shares the car's network namespace.
- The whole drive goes through the AD API: `localization/initialize`, `routing/set_route_points`, `operation_mode/change_to_autonomous`.
- A new goal depends on the route state. While driving, `change_route_points` reroutes, and is refused when the new route is not safe. After arrival the mode falls back to stop, and the old route has to be cleared before a new one is set and the car engaged again. `clear_route` is refused while the route is in use.
- The planner refuses a goal on a lane it cannot reach, such as the oncoming lane of a road with no way round, and it never turns the car round on the spot. The page previews the lane and direction a click would use, and the taxi can be placed again at any time.
- `change_route_points` also works on a route that is set but not yet driven. `change_to_stop` brakes to a halt and keeps the route, and after it `clear_route` is accepted. `localization/initialize` moves an already placed car, but leaves a stale route behind, so the route is cleared first.
- `set_route_points` takes waypoints, visited in order before the goal.
- The bridge reports ready (localization state published, AD API services up) about 15 s after `docker compose up`, with the image already pulled.
- One car uses about 2 GB of memory and 1 to 1.8 cores, idle or driving. The bridge adds 75 MB.

## Open questions for step 2

- How the simulator's dummy perception objects are created and removed: the `/simulation/dummy_perception_publisher/object_info` topic, and whether the AD API offers anything for it.
- Whether a route can be drawn as a path instead of highlighted lanelets, which include the whole lanelet the goal is on.

## Constraints

- Runs locally only. No hosting; step 4 is how runs get shown.
- No perception: simulators with virtual sensors need an Nvidia GPU.
- Costs are time and CPU only: no paid services.
