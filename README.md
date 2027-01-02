# Steady Taxi

A sandbox for playing with self-driving taxis in simulation. Each taxi is a real [Autoware](https://autoware.org) planning stack running in a container; a web page shows the map, and you click where a taxi should go or drop an obstacle in its way.

These taxis are steady: they keep to the speed limit, stop for everything and never cut a corner.

## Status

One taxi drives the sample map at its speed limits, and a shift of passengers gives it something to do. [PLAN.md](PLAN.md) has what is done and what is next. [ARCHITECTURE.md](ARCHITECTURE.md) explains how the pieces fit together and how Autoware is used.

## Running it

There are three parts, and only one of them listens for the others:

| Part       | What it is                                                                                      | Started with     | Listens on          |
| ---------- | ----------------------------------------------------------------------------------------------- | ---------------- | ------------------- |
| The server | Holds the games, each with a city of its own, passes data between the players, serves the pages | `npm run server` | Port 3000           |
| A car      | One Autoware stack in Docker for each taxi. It connects to a game; nothing connects to it       | `npm run car`    | Nothing others need |
| A page     | A browser tab, opened at the server's address, wherever the cars are                            | A browser        | Nothing             |

`npm start` is the server, a game and one car together, for the usual case of everything on one machine.

It needs Node.js 26, and Docker wherever a car runs. The first game on Autoware's sample map downloads it (16 MB, copyright TIER IV) into `~/autoware_data/maps/sample-map-planning`, and Docker pulls the Autoware image, which is large.

### Everything on one machine

Once, to fetch what it is built from:

```sh
npm install
```

Then, each time:

```sh
npm start
```

This starts the server, makes a game called Home the first time and keeps it for later, starts a car in it, and opens the game's page in the browser. The car becomes a taxi once its Autoware stack answers, which takes about half a minute. Ctrl-C stops the server and leaves the car's containers running for a quicker start next time; `npm stop` shuts down every car on the machine.

For two cars:

```sh
npm start -- --taxis 2
```

Run only one `npm start` or `npm run server` on a machine: a second one fails with `EADDRINUSE`, because the first already has port 3000. To add a car to a game that is already running, use `npm run car`.

### A server on one machine, cars on the others

On the machine that hosts the games:

```sh
npm run server
```

It listens on every network interface, so that others can reach it, and needs no Docker. Open `http://SERVER-ADDRESS:3000` in a browser, with the host name or IP address of that machine, and make a game there. In the game, **Invite players, bring a car** shows two things to copy and pass on:

- **The game's link**, which is all a browser needs to join.
- **The command that brings a car**, to run on each player's machine in a checkout of this repository. It is the link again, handed to `npm run car`:

```sh
npm run car -- "http://SERVER-ADDRESS:3000/?game=…"
```

The car fetches the map of the game's city, starts on it, links itself to the game and opens the game's page in the browser. Some things it can be told besides:

- `--name Ann` brings the car for the player who joins as Ann: the taxi is theirs when they do, and the page opens with the name filled in. A car brought for nobody goes to the first player without a taxi.
- `--taxis 2` brings two.
- `--slot 2` is for a machine where a car already runs: each needs slots of its own.
- `--no-open` leaves the browser alone.

A car whose link drops stays in the game for half a minute, and is the same taxi when it comes back.

### The same split on one machine

The two commands also work side by side on one machine, in two terminals, which is the way to try the split out. In one terminal:

```sh
npm run server
```

Make a game at <http://127.0.0.1:3000>, copy its car command, and run it in another terminal.

### Games

A server holds any number of games at once. Each has its own city, with its own map and settings, and its own taxis, players, round and recordings; nothing in one is seen from another.

- A game is reached by its link, which carries its id. Nothing lists the games, so the link is the invitation, and anybody who has it can join the game, bring a car to it and change its settings. Nothing checks who is who.
- The page the server's address opens is where a game is made, with a name and the choices for its city, or entered by a pasted link. It also lists the games that browser has been in.
- Games are kept in `data/games` and come back when the server is started again, with their settings; players and taxis are not kept. A game nobody watches and no car is linked to is put away after ten minutes and opens again when somebody comes.

### What each machine needs

A machine with cars needs Docker, the Autoware image, and about two processor cores and 2 GB of memory for each taxi; the server's needs next to nothing. At twice the speed of time everything in a game runs twice as fast, the cars, the traffic, the lights and the shift, and each of its cars needs four to five cores.

A taxi somebody has taken obeys only that player's page, which guards against mistakes, not against anybody who means to.

## The pages

A game has two pages, and any number of browsers can have them open at once; each sees what the others change.

- `http://SERVER-ADDRESS:3000/?game=…` is where a taxi is driven from.
- The same address with `&city` added is the page of the game's city, linked from the first. It shows everything that goes on, drives no taxi, and has the settings.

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

The second group, under **What the cars start with**, is the map, the speed of time, the speed limits and the added zebra crossings, the same choices a game is made with. The cars take these in when they start, so applying a change starts the game's city and its cars again and brings the pages back by themselves, about half a minute per taxi; players join again afterwards. Other games on the server carry on. Besides the map's own crossings there can be one over every arm of every junction that had none; the cars load a copy of the map with those added, which they fetch from the city.

Everything chosen here is kept with the game, and so is the round's level, so the game goes on the way it was left.

## Recording and replaying

**Record** saves the session to a file in the game's directory under `data/recordings/`, about a megabyte a minute, until it is pressed again. The panel then lists the latest recordings; a link plays one back with a scrubber and speeds up to 8×.

A recording holds the map as well as the session, so it plays without the simulator or the server. To show one on a web page, publish the contents of `web/dist` with the recording beside them and open `index.html?replay=<the recording's file name>`.

For development, `npm run dev --workspace server` and `npm run dev --workspace web` restart on change, and `npm run check` runs the linter, formatter, type checker and tests.

## Maps

The city's page lists the maps to choose from:

- **Autoware's sample map**, fetched the first time it is wanted.
- **Maps this project draws itself**: a grid of city blocks, for driving on the left or on the right, and a two-lane loop track. They are written into the maps directory when first chosen.
- **Any other Autoware map**: put its directory, with `lanelet2_map.osm` and `map_projector_info.yaml` in it, into `~/autoware_data/maps`, and it appears in the list under the directory's name. A map that cannot be played on is listed with the reason. The cars need no point cloud file.

## Settings

Everything about a game is chosen on its pages. The environment sets only where the server listens and where it keeps things:

| Variable       | Default                | Meaning                                                                                                |
| -------------- | ---------------------- | ------------------------------------------------------------------------------------------------------ |
| `PORT`, `HOST` | `3000`, `127.0.0.1`    | Where the server listens; `npm run server` listens on every interface (`0.0.0.0`) unless `HOST` is set |
| `MAPS_DIR`     | `~/autoware_data/maps` | The library: one directory per map                                                                     |
| `DATA_DIR`     | `data`                 | Where the games and their recordings are kept                                                          |
| `LOG_LEVEL`    | `info`                 | Log level of the server and of the car agent                                                           |

## Layout

```
sim/compose.yaml      one car: the planning simulator, headless, and its bridge
sim/down.sh           stops every car on the machine
sim/cyclonedds.xml    DDS config that works inside Docker Desktop's VM
sim/car/              changes to Autoware's planning parameters, applied when the car starts
sim/bridge/           exposes the car's AD API as JSON over HTTP and WebSocket
sim/clock/            the clock the car runs on when time is sped up
protocol/             types shared by the server, its pages and the cars
agent/                runs a machine's cars and links them to a game
server/               Node back end: holds the games; in each reads the map, drives the cars, runs the shift and the world
web/                  React page: draws the map, the taxi and its route
tools/poses.py        reads a Lanelet2 map and prints lanelets in the map's local coordinates
```

## Limits

This is a toy for learning how Autoware behaves. Nothing checks who connects to a server, and anybody who reaches it can make games on it, so it belongs on a network you trust. Nothing here is a safety or quality claim about Autoware.
