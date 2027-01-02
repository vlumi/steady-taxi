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
10. **Quick enough to play.** _Done._ Patience and fares that follow the drive to the pickup, shorter light cycles that favour the taxis, speed limits raised to 50 km/h with brisker acceleration and cornering, and `TIME_SCALE` to run everything faster than real time.
11. **A believable world.** _Done._ Pedestrians wait behind the kerb for a red that will last them across; traffic takes turns at junctions and merges; `ADDED_CROSSINGS` chooses which junctions get an added crossing; stop lines and speed limits are marked on the map.
12. **A shift that is a game.** _Done._ Shifts of a fixed length with a score and a best score, three levels, no moving a taxi during a shift, a dispatcher that can drive any taxi, passengers in a hurry and ones who mind the side of the road.
13. **The city's own page.** _Done._ A page that shows everything and drives no taxi, with the traffic, pedestrians and lights on it, and the settings the cars start with: applying them starts the cars and the server again.
14. **Rounds run by the city.** _Done._ Players join a lobby from the taxi page, get a colour and a taxi, place it and say they are ready; when all are, a countdown starts the shift, and after it the results stand before the next lobby. The city chooses the level and can take each step by hand.
15. **A library of maps.** _Done._ Maps are directories in a library, listed and checked by the server and chosen on the city's page; an Autoware map directory dropped in is found by itself. The server draws three of its own: a grid of blocks for left- and for right-hand traffic, and a two-lane loop track.
16. **Stops in a row.** _Done._ Each click adds a stop after the ones the taxi already has; it sets off by itself, waits at each stop for boarding to finish and goes on to the next. Stop holds it until Resume.
17. **Cars that come to the city.** _Done._ The city and the cars are separate programs: a car agent on each player's machine fetches the city's map, starts its cars and links them to the city over one WebSocket it opens itself. Taxis join and leave while the city runs, and a taxi brought for a player by name is theirs.
18. **Many games on one server.** _Done._ A server holds any number of games, each with a city, taxis, players and recordings of its own, reached by a link that carries its id. A game is made on the page with its city's settings, which nothing in the environment sets any more; changing them starts that game's city and cars again and leaves the others alone. A car is brought with the game's link and opens its page.
19. **A real place.** A Lanelet2 map of a few blocks of a well-known public area, with faster roads, made from OpenStreetMap data or drawn by hand.

Smaller ideas, done: a camera that follows the taxi, a trail behind it, doors at pickup, a day and night look, sound, a zebra crossing at every junction.

## Next

In rough order.

1. **A real place** (step 19 above), and what a wider range of maps needs:
   - Left- and right-hand traffic according to the map. The sample map drives on the left; lane direction is read from the map, so much of it may already follow, but nothing has been tried on a right-hand map and the kerb side is nowhere worked out.
   - Roads with several lanes each way. Autoware changes lanes itself, but the server's lane graph only knows which lane leads into which: traffic cars never change lane, and a lane reachable only by a lane change counts as unreachable for passengers.
2. **More maps, and more of each.**
   - Drawn maps have no traffic lights, stop lines or speed differences yet, and the grid is the same every time: size, block length and lanes per road could be chosen on the page.
   - A preview of a map before it is chosen, and its attribution and licence shown with it.
   - More projections than MGRS, which is all an imported map may use today.
   - Existing public Autoware maps have not been looked at, and conversion from OpenStreetMap wants research first.
   - The server's lane graph still knows nothing of lane changes: on the loop track passengers wait beside one ring of lanes only, though Autoware changes lane to reach the other.
   - The kerb side is still assumed, not worked out: on the right-hand grid the taxi drives correctly but nothing has been checked about which doors or which side passengers wait on.
3. **More of the city on its page.**
   - The speed of time could change without a restart if the cars always ran on the clock container and the clock took its rate from the server.
   - Light timings and the shift's levels as settings.
4. **More of games.**
   - Nothing lists or removes games: one that is no longer wanted stays in `data/games` until its file is deleted by hand.
   - A game's link is the only key to it, and it opens everything: joining, bringing a car, the settings. A second link for the one who made the game, or a word to say on entering, would let an invitation be for playing only.
   - Anybody who reaches a server can make games on it without limit.
   - The car is brought from a terminal with a copied command. A client that is started once and then told from the page which game to join would do without that; the API under `/api/games/<id>` is all such a client needs.
   - Opening the browser from the car agent is written for macOS, Windows and Linux but has been run on none of them: every run so far was with `--no-open`.
5. **More of the split between server and cars.**
   - Seen only with city, agent and browser on one machine: a second machine wants trying, and so does a link over the internet.
   - The car's state still speaks in Autoware's terms (localization, routing and operation mode states, lanelet ids on the route). The link itself does not care, but a car that is not Autoware would have to imitate them; plainer terms want choosing once a second kind of car exists.
   - Nothing checks who is who: any machine that reaches the city can link a car under any name. A taken taxi obeys only the page of the player who has it, but a page is believed about which player it is.
   - The agent needs this repository checked out beside it for the car's Compose file and tuning. It could carry them itself, or fetch them from the city.
   - Each car's sped-up clock runs by itself at the city's rate; whether cars on different machines drift apart enough to matter has not been looked at.
   - A passenger aboard a taxi whose car goes away for good is counted as missed.
6. **More of the round.**
   - Seen only with one browser and one player joined through the API: two browsers, on two machines, wants trying.
   - Nothing stops a player from ending up with no taxi when all are taken; watching without joining works.
   - Stops are places, not passengers: when a passenger gives up, the stops queued for them stay, and the taxi drives to both for nothing unless they are taken back. Stops could remember the ride they were added for and go when it does.
   - Players and their taxis are forgotten when a game's city starts again, or the game is put away. A browser offers its last name to join again.
   - A player's own score is their taxis' earnings; passengers nobody reached count against no one.
   - Depots, below, as the places taxis start a round from, instead of anywhere.
   - The results could stay until the city is told to go on, and show a history of rounds.
7. **Places for the taxis.** A depot or several where taxis start and end a shift, and fuel or charging stations a taxi must visit before it runs out.
8. **Polish.**
   - The levels are untuned guesses: with one taxi a rush shift scores below zero. They want playing, and the best scores want keeping between runs.
   - A taxi stuck at a dead end during a shift cannot be rescued without ending the shift. One that has run off its route is put back by the server.
   - Traffic cars still overlap now and then where one follows another over the map's very short lanes, and they take no notice of stop lines.
   - Not yet seen working, only tested: two dispatched taxis sharing out passengers, a kerb-side drop-off and its arrow, and a drive with added crossings chosen other than at every junction.
   - The arrival estimate runs 15–20% short, and still reckons with the turn speeds from before the tuning.
   - Whether twice the speed of time should be the usual choice, once it has been played with on more than one machine.
   - The taxi still takes junction turns at 11 to 14 km/h and comes to a full stop at the map's stop line.
   - Only the kerb-side doors should open.
   - Refusals show the planner's raw text.
   - The route highlight colours whole lanes past the goal.
   - The control panel has grown and wants tidying.
   - Hazards placed to trick the taxi: road works, a double-parked van.
   - A short way to publish a recording as a static page.

## Long run

Not planned yet; written down so that nearer work does not close the door on them.

- **Taxi companies in a shared city.** Several players on a local network, each a company with its own dispatcher and its own colour of taxis, competing for the same passengers. The city already owns the map, traffic, lights, pedestrians and passengers and hands the map out, and each player's cars already run on their own machine and link to it. What it still needs:
  - Commands accepted only from a taxi's owner.
  - A dispatcher, earnings and score per company.
  - Unknown: two Autowares meeting at a narrow spot or a junction without lights may both wait for ever. Only one taxi queueing behind another has been seen.
- **A race track instead of the city.** Companies race to finish a number of laps first. Every car runs the same careful driver, so an untouched race is a procession; the game would be in each company's planner tuning (already patched per car at start), a track with several lanes so that lane changes give overtaking, and when to stop for charging. A single loop without junctions is also the easiest map to draw by hand.

What this asks of nearer work: the speed of time has to be one setting for the whole city, handed to every company with the map; roads with several lanes and right-hand traffic gain value; and a taxi's owner is cheap to carry in the data from early on.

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

Found on 2026-12-29:

- Speed limits come from the map file's `speed_limit` tags, so the generated copy the cars load can raise them: multiplied by 1.67 and floored at 30 km/h, the sample map's 30 km/h lanes become 50 and its 5 to 10 km/h lanes 30. The server reads its lanes from the same raised file.
- What held the taxi to a crawl in junctions was the velocity smoother: 1 m/s² of sideways acceleration and 11.5 degrees of steering a second. At 2.5 m/s² and 30 degrees it turns at 11 to 14 km/h instead of 6 to 8 and stays within 0.5 m of the lane's centreline. The trajectory follower allows at most 3 m/s² of acceleration and 2 m/s³ of jerk, whatever the planner asks; changing that would mean patching the control parameters too.
- With all of that, a 484 m trip on open road went from 79 s to 57 s, and a 316 m trip through three lights, slow lanes and a stop line from 84 s to 60 to 65 s.
- The planning simulator runs faster than real time. `use_sim_time:=true` is a launch argument, but the image has nothing that publishes `/clock` for the planning simulator; a 20-line rclpy publisher in a container sharing the car's network does. At twice the rate the same trips take half the time with the same lane keeping, and at three times a third. The bridge must use the same clock (`--ros-args -p use_sim_time:=true`): stamped with real time, its traffic light messages count as stale and the taxi waits at every light for ever.
- One car uses about 1.7 cores at real time, 4.5 to 5 at twice the rate and 6.3 at three times.
- The lights no longer cost a taxi much: asked for 150 m ahead, with 4 s of least green for the other street, every light on a three-light trip was green on arrival. The old fixed cycle happened to cost nothing on that trip either, so the gain is not measured, only seen.
- When the machine is overloaded by other work, Autoware's watchdogs time out (`/planning/trajectory topic is timeout`, `system_emergency heartbeat is timeout`), the MRM handler makes an emergency stop, and the taxi can stay stopped with its route set until it is placed again.

- A pedestrian standing 3 m behind the kerb of a crossing does not slow the taxi: it reports `crosswalk` as approaching and drives through at the same speed. So pedestrians can wait in plain sight for their light.
- Each of the sample map's ten lights holds back the traffic over exactly one crossing: the one where a lane governed by the light starts.
- Lanes through a junction can lead into one another (six of the sample map's 114 do). Treating such a pair as conflicting jams the whole map within minutes, each car waiting for itself.
- Twenty minutes of heavy traffic with the give-way rules: two cars within 2 m of each other 1.1% of the time with the lights on and 0.5% with them off, down from 11.7% and 5.6%, with as many cars getting through.
- A route set through the AD API is not "set" at once: setting off straight after `set_route_points` is refused, so the dispatcher sets off on the next state that shows the route.

- Several players can share one host's taxis from their browsers today: the page needs only `HOST=0.0.0.0`. One taxi each at normal speed is about 1.7 cores a player.

- The planning simulator needs no point cloud: without `pointcloud_map.pcd` the point cloud loader dies at start and everything else carries on, and the same trip takes the same time.
- A Lanelet2 file written by hand works if lanes that follow one another share the very nodes where they meet: bounds that end a hair apart load without complaint and then no route can be planned (`The planned route is empty`). A way may be shared by two lanes running opposite ways; the loader sorts out which way round each needs it.
- Lanes with `location=urban`, `one_way=yes`, `subtype=road` and a `speed_limit`, bounded by `line_thin` ways (`virtual` through junctions), with `turn_direction` on the lanes through junctions of three or more arms, are enough to drive a grid of crossroads and T-junctions without lights or right-of-way rules, on the left or on the right. A dashed line tagged `lane_change=yes` between two lanes is enough for a lane change.

- What strands a taxi on a busy machine: while Autoware cannot keep up, the simulated car coasts on and leaves its lane; the emergency stop then leaves it metres off the road, where the planner reports `Ego is out of route` and no command moves it. Freezing the car's container for four seconds mid-drive (`docker pause`) reproduces it every time. Stopping and engaging again does nothing; putting the taxi back at the nearest point of its route and planning again does, and the server now does that by itself after three seconds.
- With stops queued by the server the taxi goes on 2 s after arriving: three stops in a row, a hold and a resume on the way, and a stop added while it stood at the first, driven without another command. Clearing everything at 30 km/h stops it in 6 s and it stays stopped.
- One turn of the sample map cannot be driven: from lane 115 round to lane 118 the taxi stops for good 31 m short, with nothing reported as slowing it. The lanes meet at a kink there, the planned path asks for 1.05 rad at the front wheels where the car has 0.70, and the velocity smoother plans a standstill before it. Autoware's default cornering limits, no added crossings and no stop before a lane departure all change nothing. Putting the taxi 8 m further along its route does: it drives on and arrives, and the server now does that for any taxi that stands on its route for 20 s with nothing near that it says it waits for.
- The sample map has three virtual traffic lights. At one the taxi stops for good, its module `REQUESTING` leave from roadside infrastructure that is not there, and reports `virtual-traffic-light` as what it is stopped for. Started with `launch_virtual_traffic_light_module:=false` the taxi drives through.
- A quiet shift played by queueing each ride's pickup and drop-off together as it appeared: the taxi stood at the pickup while the passenger boarded, went on 3.6 s after, set them down and was paid, and went straight on to the next ride's stops.
- With the car linked to the city by an agent instead of dialled by the server, the same three-stop trip with a hold and a resume took the same time (108 s against 106 s). A car on a machine that had run it before is linked and reporting 17 s after the agent starts.
- Changing the map and the speed of time on the city's page, with a car linked: the city starts again, the agent links again, sees the new setup, stops its car, fetches the new map and starts it with the clock, and the taxi drove the new map at twice the speed without anything being done on the car's side.
- An agent stopped and started again within half a minute comes back as the same taxi, by the key it keeps; a player who joined under the name the car was brought for has it without doing anything.
- Two games on one server at once, on different maps: a car brought to one with its link became that game's taxi, was Ann's by name, refused a stranger's command and drove to a stop in 56 s, while the other game's stream showed no taxi and nothing of it. Changing the first game's map started it again in 1.5 s and its car was back 23 s later on the new map; the other game's stream never dropped.
- `npm start` on a machine with no games made one called Home, brought a car to it, and used the same game on the next start.
- A game with no car shows its map and its lights from the first moment: its pages are told five times a second while no taxi reports.

## Constraints

- Runs locally only. No hosting; step 4 is how runs get shown.
- No perception: simulators with virtual sensors need an Nvidia GPU.
- Costs are time and CPU only: no paid services.
