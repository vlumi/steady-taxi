# Steady Taxi

A sandbox for playing with self-driving taxis in simulation. Each taxi is a real [Autoware](https://autoware.org) planning stack running in a container; a web page shows the map, and you click where a taxi should go or drop an obstacle in its way.

These taxis are steady: they keep to the speed limit, stop for everything and never cut a corner.

## Status

One taxi drives the sample map at its speed limits, and a shift of passengers gives it something to do. [PLAN.md](PLAN.md) has what is done and what is next. [ARCHITECTURE.md](ARCHITECTURE.md) explains how the pieces fit together and how Autoware is used.

## Running it

There are three parts, and only one of them listens for the others:

| Part     | What it is                                                                                 | Started with   | Listens on          |
| -------- | ------------------------------------------------------------------------------------------ | -------------- | ------------------- |
| The city | Holds the map, the traffic, the lights, the passengers and the round, and serves the pages | `npm run city` | Port 3000           |
| A car    | One Autoware stack in Docker for each taxi. It connects to a city; nothing connects to it  | `npm run car`  | Nothing others need |
| A page   | A browser tab, opened at the city's address, wherever the cars are                         | A browser      | Nothing             |

`npm start` is the city and one car together, for the usual case of everything on one machine.

It needs Node.js 26, and Docker wherever a car runs. The first start downloads Autoware's sample map (16 MB, copyright TIER IV) into `~/autoware_data/maps/sample-map-planning`, and Docker pulls the Autoware image, which is large; set `MAP_PATH` to use another map directory.

### Everything on one machine

Once, to fetch what it is built from:

```sh
npm install
```

Then, each time:

```sh
npm start
```

Then open <http://127.0.0.1:3000>. The car links itself to the city as a taxi once its Autoware stack answers, which takes about half a minute. Ctrl-C stops the city and leaves the car's containers running for a quicker start next time; `npm stop` shuts down every car on the machine.

For two cars:

```sh
TAXIS=2 npm start
```

Run only one `npm start` or `npm run city` on a machine: a second one fails with `EADDRINUSE`, because the first already has port 3000. To add a car to a city that is already running, use `npm run car`.

### A city on one machine, cars on the others

On the machine that hosts the city:

```sh
npm run city
```

On each player's machine, say first where the city is, with the host name or IP address of its machine in place of this one:

```sh
export CITY=http://192.168.1.20:3000
```

Then bring a car, with the player's own name:

```sh
npm run car -- --name Ann
```

Each player then opens the same address in a browser and joins as Ann. The page always comes from the city, never from the machine the car is on.

- `npm run city` starts the city alone and listens on every network interface, so that others can reach it. It needs no Docker.
- `npm run car` fetches the city's map, starts a car on it and links it to the city. `--name` is the name its player joins with: the taxi is theirs when they do. `--taxis 2` brings two.
- When the city starts again with another map or speed of time, every linked car fetches the new map and starts again by itself.
- A car whose link drops stays in the fleet for half a minute, and is the same taxi when it comes back.

### The same split on one machine

The two commands also work side by side on one machine, in two terminals, which is the way to try the split out:

In one terminal:

```sh
npm run city
```

In another, with `CITY` not set, so that the car looks for the city at `http://127.0.0.1:3000`:

```sh
npm run car -- --name Ann
```

The page is at <http://127.0.0.1:3000> as before. A second car on the same machine, whether beside `npm start` or beside another `npm run car`, needs slots of its own:

```sh
npm run car -- --name Bo --slot 2
```

### What each machine needs

A machine with cars needs Docker, the Autoware image, and about two processor cores and 2 GB of memory for each taxi; the city's needs next to nothing. At twice the speed of time everything runs twice as fast, the cars, the traffic, the lights and the shift, and each car needs four to five cores.

A taxi somebody has taken obeys only that player's page, which guards against mistakes. Nothing checks who is who, though: anybody who can reach the city can join under any name, link a car and change the settings.

## The pages

There are two pages, both served by the city, and any number of browsers can have them open at once; each sees what the others change. With the city on another machine, put its address in place of `127.0.0.1`.

- <http://127.0.0.1:3000> is where a taxi is driven from.
- <http://127.0.0.1:3000/?city> is the city's own page. It shows everything that goes on, drives no taxi, and has the settings.

### Driving a taxi

The taxis see one another, and the panel chooses which one the tools act on. The car has no perception: it sees only the obstacles the sandbox places.

The panel says what a click on the map will do, and a faint marker under the pointer shows the exact lane and direction it would use:

- **Place taxi** puts the taxi on a lane, facing the way the lane runs. It works at any time, so a taxi on the wrong lane can be put somewhere else; its route is cleared.
- **Next stop** adds a stop. The taxi sets off by itself, and each further click adds a stop after the ones it already has, so a pickup, its drop-off and the next pickup can be clicked one after another. It stands at each stop until whoever is boarding or leaving is done, then goes on. Stops to come are numbered on the map.
- **Waypoint** adds a lane the taxi should pass through, without stopping, on the way to the stop it is heading for.
- **Parked car** and **Pedestrian** put an obstacle exactly where you click, and **Remove** takes one away. A pedestrian put on a zebra crossing walks across it. The taxi sees them and slows, waits or steers round; the panel says what it is waiting for.

**Stop** holds the taxi where it is, with its route and stops kept, until **Resume** lets it go on. **Undo stop** takes back the last stop added, and **Clear all** stops the taxi and forgets its route and stops. When a taxi is getting nowhere, because no way was found to its next stop or because it stands on its route with nothing in its way, the panel says so and offers **Skip this stop**. A taxi stuck on its route is also lifted a few metres along it by the city after a short while, which gets it past the few places where the lanes meet too sharply for the car.

Drag to pan, scroll to zoom; **Follow the taxi** keeps it in the middle of the view until you drag away. **Night** switches between a night and a day look, and **Sound** turns on the indicator's tick and the chimes of the shift.

### Rounds and shifts

The game is played in rounds, which the city runs. On the taxi page you join with a name and get a colour and a taxi; place it on the map and press **Ready**. When everyone who has joined is ready, a countdown starts the shift. After it the results stand for half a minute, and then the lobby opens for the next round. A player can take any taxi nobody has, give one up, and hand one to the dispatcher. On the city's page the level of the next shift is chosen, and the city can be told to take these steps by hand instead.

In a shift passengers ask for rides, each with a numbered pickup circle and a fainter drop-off circle. Stop the taxi inside a pickup circle to take the passenger aboard, then inside their drop-off circle to set them down and earn the fare. Any lane inside the circle will do, so it pays to arrive facing the way the next ride needs. The doors open while a passenger gets in or out. Passengers lose patience, tip for a prompt pickup, and give up if left waiting; the taxi carries one at a time.

### The city's settings

The city's page has two groups of settings.

The first group changes at once:

- **Other traffic** puts cars on the road, light or heavy. They enter at the map's edges, follow the lanes at the speed limit, queue at red lights and behind each other and the taxi, and leave where the map ends.
- **Pedestrians using the crossings** sends people over the zebra crossings of their own accord, a few or many.
- **Traffic lights** run on a fixed cycle at each junction, and the taxi obeys them; they can be switched off, and the taxi then treats the junctions as unsignalled.

The second group, under **What the cars start with**, is the map, the speed of time, the speed limits and the added zebra crossings. The cars take these in when they start, so applying a change stops everything, starts the cars again and brings the pages back by themselves, about half a minute per taxi. Besides the map's own crossings there can be one over every arm of every junction that had none; the cars load a copy of the map with those added, which they fetch from the city.

Everything chosen here is saved in `settings.json`, with the round's level, so the city starts the way it was left; what is saved wins over the environment variables below.

## Recording and replaying

**Record** saves the session to a file in `recordings/`, about a megabyte a minute, until it is pressed again. The panel then lists the latest recordings; a link plays one back with a scrubber and speeds up to 8×.

A recording holds the map as well as the session, so it plays without the simulator or the server. To show one on a web page, publish the contents of `web/dist` with the recording beside them and open `index.html?replay=<the recording's file name>`.

For development, `npm run dev --workspace server` and `npm run dev --workspace web` restart on change, and `npm run check` runs the linter, formatter, type checker and tests.

## Maps

The city's page lists the maps to choose from:

- **Autoware's sample map**, fetched the first time it is wanted.
- **Maps this project draws itself**: a grid of city blocks, for driving on the left or on the right, and a two-lane loop track. They are written into the maps directory when first chosen.
- **Any other Autoware map**: put its directory, with `lanelet2_map.osm` and `map_projector_info.yaml` in it, into `~/autoware_data/maps`, and it appears in the list under the directory's name. A map that cannot be played on is listed with the reason. The cars need no point cloud file.

## Settings

The environment sets what the city starts with the first time. `MAP`, `TIME_SCALE`, `SPEED_LIMIT_FACTOR`, `SPEED_LIMIT_FLOOR` and `ADDED_CROSSINGS` can be changed from the city's page afterwards, and what is saved there wins.

| Variable             | Default                | Meaning                                                                                                   |
| -------------------- | ---------------------- | --------------------------------------------------------------------------------------------------------- |
| `PORT`, `HOST`       | `3000`, `127.0.0.1`    | Where the city listens; `npm run city` listens on every interface (`0.0.0.0`) unless `HOST` is set        |
| `MAPS_DIR`           | `~/autoware_data/maps` | The library: one directory per map                                                                        |
| `MAP`                | `sample-map-planning`  | The name of the map in the library to start on                                                            |
| `MAP_PATH`           |                        | A map directory to use whatever the library holds                                                         |
| `ADDED_CROSSINGS`    | `all`                  | Which junctions get a zebra crossing the map lacks: `all`, `unsignalled` (those without lights) or `none` |
| `TIME_SCALE`         | `1`                    | How many times faster than real time everything runs                                                      |
| `SPEED_LIMIT_FACTOR` | `1.67`                 | What the map's speed limits are multiplied by                                                             |
| `SPEED_LIMIT_FLOOR`  | `30`                   | The lowest speed limit, in km/h, any lane is left with                                                    |
| `CAR_GRACE_S`        | `30`                   | How long a taxi whose car has lost its link is kept for it to come back                                   |
| `MAX_SNAP_DISTANCE`  | `10`                   | How far, in metres, a click may be from a lane                                                            |
| `SETTINGS_FILE`      | `settings.json`        | Where the settings changed from the city's page are kept                                                  |
| `RECORDINGS_DIR`     | `recordings`           | Where recordings are written                                                                              |
| `LOG_LEVEL`          | `info`                 | Log level of the city                                                                                     |

The car agent takes `--city` (or `CITY`, default `http://127.0.0.1:3000`), `--name` (`PLAYER`), `--taxis` (`TAXIS`, default 1) and `--slot` (`SLOT`, default 1), the first of the slots its cars take on the machine, for when other cars already run there. `npm start` passes `TAXIS` on to its own agent.

## Layout

```
sim/compose.yaml      one car: the planning simulator, headless, and its bridge
sim/down.sh           stops every car on the machine
sim/cyclonedds.xml    DDS config that works inside Docker Desktop's VM
sim/car/              changes to Autoware's planning parameters, applied when the car starts
sim/bridge/           exposes the car's AD API as JSON over HTTP and WebSocket
sim/clock/            the clock the car runs on when time is sped up
protocol/             types shared by the city, its pages and the cars
agent/                runs a machine's cars and links them to a city
server/               Node back end: reads the map, drives the car, runs the shift and the world around the taxi
web/                  React page: draws the map, the taxi and its route
tools/poses.py        reads a Lanelet2 map and prints lanelets in the map's local coordinates
```

## Limits

This is a toy for learning how Autoware behaves. Nothing checks who connects to a city, so it belongs on a network you trust. Nothing here is a safety or quality claim about Autoware.
