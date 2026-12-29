# Plan

## The idea

A browser sandbox where simulated taxis drive on a map. Two things to click: send a taxi somewhere, and change the world by dropping an obstacle. Later, rules and a score make it a game.

## Steps

Over-build first, then try everything and drop what does not work.

1. **One car, one click.** _Done._ One command starts a car and a web app; the page draws the lanelet map and the car, and clicks place the taxi, plan its route and set it off through Autoware's AD API.
2. **A taxi worth watching.** _Done._ Drive at the map's speed limits. Show blinkers and brake lights, a taxi livery, the planned path as a line, and the planner's reason whenever the taxi slows or waits.
3. **ETA.** _Done._ Remaining distance and time to the destination.
4. **Passengers.** _Done._ Ride requests with a pickup and a drop-off area, patience, a fare and a shift score. The taxi never turns round on the spot, so the direction it arrives from matters.
5. **Pedestrians and obstacles.** _Done._ Click to drop and remove a parked car or a pedestrian (the simulator's dummy perception objects); draw the zebra crossings and walk pedestrians across them.
6. **Traffic lights.** _Done._ Run the map's signals on a cycle, tell Autoware their state and draw them.
7. **Traffic.** _Done._ Other cars following lanes at a chosen density, leaving at the map's edges and entering at others, fed to Autoware as perceived objects.
8. **A small fleet.** _Done._ Two or three taxis, each in its own container with its own ROS domain ID, and a choice of who takes each ride.
9. **Record and replay.** _Done._ Save a session to a file, and a static viewer that plays it back without a simulator, so runs can be shown on a web page.
10. **A real place.** A Lanelet2 map of a few blocks of a well-known public area, with faster roads, made from OpenStreetMap data or drawn by hand.

Smaller ideas, done: a camera that follows the taxi, a trail behind it, doors at pickup, a day and night look, sound, a zebra crossing at every junction.

## Next

In rough order. The first is what everything else waits on.

1. **Make it quick.** Playing a shift is a slog: the taxi accelerates and drives slowly, a few red lights eat a ride's whole patience, and passengers are hard or impossible to reach in time. Things to try, cheapest first:
   - Patience and fares that depend on how far away the pickup is, so that every ride can be reached.
   - Shorter light cycles, and lights that favour the taxi's approach.
   - Higher speed limits than the map's, and brisker acceleration and braking, as far as the planner drives well with them.
   - Running the simulation faster than real time. Not attempted; whether the planning simulator can run on a scaled clock is the first thing to find out.
2. **A believable world.**
   - Pedestrians wait for the lights at junctions that have them. With a crossing at every junction they now walk out on red everywhere.
   - Traffic cars give way to each other at junctions without lights instead of passing through one another.
   - A setting for the added crossings: all, only at junctions without lights, or none.
3. **A shift that is a game.**
   - No placing a taxi during a shift: moving one with a passenger aboard is a free teleport.
   - A shift of fixed length with a final score, and levels that set patience, request rate, traffic and pedestrians together.
   - A dispatcher: taxis nobody is commanding take the nearest waiting ride by themselves.
   - Ride variety: hurried passengers who pay more and give up sooner, and ones who want a particular side of the road.
4. **A real place** (step 10 above), and what a wider range of maps needs:
   - Left- and right-hand traffic according to the map. The sample map drives on the left; lane direction is read from the map, so much of it may already follow, but nothing has been tried on a right-hand map and the kerb side is nowhere worked out.
   - Roads with several lanes each way. Autoware changes lanes itself, but the server's lane graph only knows which lane leads into which: traffic cars never change lane, and a lane reachable only by a lane change counts as unreachable for passengers.
5. **Places for the taxis.** A depot or several where taxis start and end a shift, and fuel or charging stations a taxi must visit before it runs out. Only worth doing once driving is quick.
6. **Polish.**
   - The arrival estimate runs 15–20% short.
   - Only the kerb-side doors should open.
   - Refusals show the planner's raw text.
   - The route highlight colours whole lanes past the goal.
   - The control panel has grown and wants tidying.
   - Hazards placed to trick the taxi: road works, a double-parked van.
   - A short way to publish a recording as a static page.

## Long run

Not planned yet; written down so that nearer work does not close the door on them.

- **Taxi companies in a shared city.** Several players on a local network, each a company with its own dispatcher and its own colour of taxis, competing for the same passengers. The city runs as a server that owns the map, traffic, lights, pedestrians and passengers; each company connects to it as a client and runs its own taxis, which also spreads the load of one Autoware per taxi over the players' machines. What it needs:
  - The connection turned round: today the server dials each taxi's bridge; a company would connect out to the city and register its taxis.
  - Every taxi owned by a company, and commands accepted only from its owner.
  - The city handing out the map, generated crossings included, so that every Autoware loads the same one.
  - Colours, earnings and score per company.
  - Unknown: two Autowares meeting at a narrow spot or a junction without lights may both wait for ever. Only one taxi queueing behind another has been seen.
- **A race track instead of the city.** Companies race to finish a number of laps first. Every car runs the same careful driver, so an untouched race is a procession; the game would be in each company's planner tuning (already patched per car at start), a track with several lanes so that lane changes give overtaking, and when to stop for charging. A single loop without junctions is also the easiest map to draw by hand.

What this asks of nearer work: a faster simulation clock would have to be one setting for the whole city, so fixes that do not need it come first; roads with several lanes and right-hand traffic gain value; and a taxi's owner is cheap to carry in the data from early on.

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
- The 15 km/h top speed is Autoware's default `max_vel` in `autoware_planning_config`'s scenario planning `common.param.yaml`, not the map. `sim/car/tuning.yaml` lists the parameters changed when the car starts; with a higher cap and acceleration the taxi keeps to the lanes' own limits, mostly 30 km/h.
- The mission planner reads its parameters once, at start. With its default 1 m tolerance, a taxi that settles 1.2 m short of a goal on a curved lane never arrives; the tolerance is widened to 2.5 m.
- Autoware's `/planning/mission_remaining_distance_time` gives a good remaining distance, but its time assumes the velocity cap throughout.
- Obstacles are the simulator's dummy perception objects: `autoware_simulation_msgs/SimulatedObject` messages on `/simulation/dummy_perception_publisher/object_info`, with add, modify and delete actions keyed by a UUID. The older `tier4_simulation_msgs/DummyObject` type is still in the image but nothing listens for it. A car left mid-lane makes the taxi stop behind it with the planning factor `route-obstacle`.
- A moving object is kept moving by modifying it five times a second with its new pose and speed; the simulator carries it on between updates. A pedestrian walking over a zebra crossing makes the taxi stop with the planning factors `crosswalk` and `run-out`. The sample map has four crossings, all at one junction.
- A crosswalk lanelet appended to the map file (two two-node ways tagged `pedestrian_marking` and a relation tagged as the map's own crosswalks are) is enough for the planner to treat it as a crossing: it needs no regulatory element and no reference from the road lanelets it lies over. The car loads such a file when it is mounted over `/map/lanelet2_map.osm`; the taxi then reports `crosswalk` on approaching a pedestrian at a junction that had no crossing.
- Traffic light states go to `/simulator/input/traffic_signals` as a `TrafficLightGroupArray` keyed by the map's regulatory element ids; the simulator's dummy traffic light publisher relays them as if perceived. Sent five times a second, a red light stops the taxi with the planning factor `traffic-signal`. The sample map has ten signal heads at three junctions.
- The doors are driven through `/api/vehicle/doors/command`, one command per door index; the simulator's dummy doors take about four seconds to open or close. `/api/vehicle/doors/status` is latched.
- Each taxi is a compose project of its own, so its DDS traffic stays inside its own network namespace and the ROS domain ids need not differ. Two cars were ready 32 s after starting them one after the other. The taxis know of one another only because the server feeds each the others as perceived cars.
- Traffic is simulated on the server, not by Autoware: cars follow the lane graph and are fed to the simulator as moving dummy objects, the same way as pedestrians. The taxi follows them, and yields to them at junctions with the planning factor `intersection`. Fourteen cars updated five times a second add little load. The cars keep clear of what is in their own lane and obey the lights, but do not yet give way to each other where lanes cross without lights, so two can pass through one another there.
- One car uses about 2 GB of memory and 1 to 1.8 cores, idle or driving. The bridge adds 75 MB.

## Constraints

- Runs locally only. No hosting; step 4 is how runs get shown.
- No perception: simulators with virtual sensors need an Nvidia GPU.
- Costs are time and CPU only: no paid services.
