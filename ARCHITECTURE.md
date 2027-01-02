# Architecture

This is a tour of how Steady Taxi is put together, for someone meeting it for the first time. It starts from far away and moves closer; it stops before the code. [README.md](README.md) says how to run it and what every control does, and [PLAN.md](PLAN.md) records what was learned about Autoware along the way.

## The idea in one paragraph

Each taxi is a complete [Autoware](https://autoware.org) self-driving stack running in a container, driving a simulated vehicle. Nothing in this project plans a path or steers: it only tells Autoware where the taxi is and where it should go, tells it what is on the road, and draws what Autoware reports back. Everything around the taxi (other traffic, pedestrians, traffic lights, passengers) is a small simulation of this project's own, fed to Autoware as if its sensors had seen it.

## From far away

There are three layers: web pages, one server, and the cars. They can all be on one machine, or the server on one and each player's cars on their own. The server holds any number of games; each game has a city of its own, and a page or a car is always in one game.

```mermaid
flowchart LR
  subgraph Browsers
    page["Web pages<br/>(React)"]
  end

  subgraph CityHost["The server's machine"]
    server["Server: the games,<br/>a city in each (Node)"]
    map[("Map library<br/>Lanelet2 files")]
  end

  subgraph Player1["A player's machine"]
    agent1["Car agent<br/>(Node)"]
    bridge1["Bridge"]
    autoware1["Autoware<br/>planning simulator"]
  end

  subgraph Player2["Another player's machine"]
    agent2["Car agent"]
    car2["Bridge and Autoware"]
  end

  page -- "clicks and buttons (HTTP)" --> server
  server -- "everything to draw (WebSocket)" --> page
  agent1 -- "opens the link, reports state (WebSocket)" --> server
  server -- "commands, world" --> agent1
  agent1 -- "fetches the map (HTTP)" --> server
  agent1 <-- "JSON over HTTP and WebSocket" --> bridge1
  bridge1 <-- "ROS 2" --> autoware1
  agent2 <--> server
  agent2 <--> car2
  map --> server
```

| Layer    | What it is                                        | What it is responsible for                                                               |
| -------- | ------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Web page | A React app, in `web/`                            | Drawing the map and everything on it; turning clicks into requests                       |
| Server   | One Node process, in `server/`                    | Holding the games; in each, the map, the taxis' commands, the world and the round        |
| Agent    | One Node process per machine with cars, `agent/`  | Fetching the map of a game's city, starting the cars on it, linking each to the game     |
| Car      | Two containers from the Autoware image, in `sim/` | Autoware decides how to drive; the bridge translates between Autoware and plain JSON     |
| Protocol | Shared TypeScript types, in `protocol/`           | The shapes of the messages between the pages and the city, and between cars and the city |

Five facts shape the rest:

- **Games share nothing.** Each has its own map, clock, taxis, players and recordings, under its own path on the server. What follows describes one game; "the city" is that game's.
- **The city is the only thing that knows about everything.** The page never talks to a taxi, and taxis never talk to each other.
- **A taxi is a whole Autoware of its own**, on the machine of whoever brings it. Two taxis are two separate simulators that do not share anything; the city tells each one where the other is.
- **Cars come to the city, not the other way round.** A car opens the connection, so the city needs to know nobody's address and a player's machine needs no open port.
- **The map is the city's.** Every car fetches the files it loads from the city it links to, so that all of them drive on the same roads.

## The API

Everything a client does goes through one HTTP API, in JSON, whose shapes are the types in `protocol/`. The web page is one client of it and the car agent another; neither has any other way in, so a different page, a desktop program or a car that is not Autoware can take either's place.

| Path                                 | What it is for                                                                   |
| ------------------------------------ | -------------------------------------------------------------------------------- |
| `POST /api/games`                    | Makes a game from a name and, optionally, its city's settings; answers its id    |
| `GET /api/maps`                      | The maps a city can be started on                                                |
| `GET /api/games/<id>`                | What the game is called; 404 when there is none                                  |
| `GET /api/games/<id>/stream`         | A WebSocket on which the game says how everything stands, many times a second    |
| `GET /api/games/<id>/map`            | The roads of the game's city, for drawing                                        |
| `…/round/…`                          | Joining and leaving, taking a taxi, being ready, and the city's steps of a round |
| `…/taxis/<n>/…`                      | One taxi: place it, add a stop or waypoint, hold, resume, skip, clear            |
| `…/world/…`, `…/shift`               | Obstacles, pedestrians, traffic, lights, and ending a shift                      |
| `PUT …/city/settings`                | What the city starts with; the game's city and cars start again                  |
| `…/recording`, `…/recordings`        | Recording the game's stream, and the recordings made                             |
| `GET …/cars`, `GET …/car/map/<file>` | For cars: the link described next, and the files of the map a car is to load     |

A game's id is a random UUID and the only thing that guards it. A page says which player it acts for in an `x-player` header, and a taken taxi obeys only its player; nothing proves either.

## The link between a car and the city

The link is one WebSocket, opened by the car's side on the game's path, carrying JSON (`protocol/src/carLink.ts`). It is the whole of what the city knows about a car, and it says nothing of Autoware: anything that can keep its end of it can be a taxi.

```mermaid
sequenceDiagram
  participant Agent as Car agent
  participant City

  Agent->>City: hello: link version, the car's own key, its player's name
  City-->>Agent: welcome: taxi number, map version, speed of time
  Agent->>City: fetch the map's files, if the car has another version
  Agent->>Agent: start the car, or start it afresh
  loop many times a second
    Agent->>City: state
  end
  City->>Agent: command (place, route, engage, stop, doors, world, lights)
  Agent-->>City: done, or the reason it was refused
```

- **The key** is a name the car makes up for itself once and keeps. By it the city knows a car again when its link has dropped, and gives it the same taxi; a taxi whose car stays away for half a minute is taken out of the fleet.
- **The player's name** is optional. A taxi brought for a name goes to the player who joins with it; one brought for nobody goes to the first player without a taxi.
- **The setup** in the welcome is what the car must be started with. When the city starts again with other settings the link drops, the agent links again, sees another map version or speed of time, and starts its car afresh.
- **Commands** are the same few whatever the car is: put yourself here, take this route, drive, stop, open the doors, and "this is what is around you" several times a second.

## How Autoware is used

Autoware is normally fed by sensors on a real car. Here it runs as its _planning simulator_: localization, perception and the vehicle itself are replaced by simple stand-ins, and the planning and control parts are the real ones. It runs headless, from the project's published container image, unmodified.

```mermaid
flowchart TB
  subgraph car["car container"]
    direction TB
    adapi["AD API<br/>(Autoware's public interface)"]
    planning["Planning and control<br/>(the real thing)"]
    vehicle["Simulated vehicle"]
    dummy["Dummy perception<br/>(objects on request)"]
    lights["Traffic light input"]
    maploader["Map loader"]
    adapi --> planning
    planning --> vehicle
    vehicle --> planning
    dummy --> planning
    lights --> planning
    maploader --> planning
  end

  subgraph bridgec["bridge container (same network)"]
    bridge["Bridge<br/>(Python, ROS 2 node + web server)"]
  end

  agent["Car agent"]

  agent -- "JSON over HTTP and WebSocket" --> bridge
  bridge -- "place, route, go, stop, doors" --> adapi
  adapi -- "pose, speed, state, reasons" --> bridge
  bridge -- "cars and pedestrians" --> dummy
  bridge -- "light colours" --> lights
```

The project touches Autoware through four doors, and nothing else:

1. **The AD API**, Autoware's stable interface for applications. It is used to put the taxi somewhere, give it a route (a goal and optional waypoints), switch between driving and stopped, and open the doors. The same API reports the pose, speed, indicators, the state of the route, and _why_ the taxi is slowing (a crossing, a light, something in its way).
2. **The simulator's object input.** The taxi has no sensors, so the only things it can see are the ones announced here: each parked car, pedestrian and traffic car is published as an object with a position, size and speed.
3. **The simulator's traffic light input.** The colour of every light is published by its identifier in the map.
4. **Files given to the container at start**: the map, and a short list of planning parameters to change (see below).

The **bridge** exists because Autoware speaks ROS 2, which does not travel well out of a container on a desktop machine. It is one Python file that runs inside a second container sharing the car's network, speaks ROS 2 on one side and plain JSON on the other, and holds no logic of its own: it forwards commands and streams the taxi's state. The **agent** beside it carries the same commands and state between the bridge and the city, and looks after the containers.

Two things are adjusted when a car starts, without changing the image:

- **Planning parameters** (`sim/car/tuning.yaml`): the speed cap is lifted so the lanes' own limits apply, acceleration and cornering are livelier, and the tolerance for "arrived" is wider.
- **The map file**: the car loads the city's copy of the map, with higher speed limits and extra zebra crossings in it (see [The map](#the-map)).

Time can also be sped up. With a game's speed of time above 1, a third small container publishes a clock that runs that many times faster, and Autoware and the bridge take their time from it instead of from the machine. The server keeps a clock of its own at the same rate for the traffic, the lights and the shift, and tells the page the rate so that it can show durations in real seconds.

## What happens when you click

The page shows tools; a click on the map goes to the server as a point, and the server works out what it means. Driving is always a conversation between the server and Autoware, never a single command.

```mermaid
sequenceDiagram
  actor You
  participant Page as Web page
  participant Server
  participant Bridge
  participant Autoware

  You->>Page: click with "Next stop"
  Page->>Server: point on the map
  Server->>Server: snap to the nearest lane,<br/>facing the lane's direction,<br/>and add it to the taxi's stops
  Server->>Server: the taxi stands free:<br/>take its first stop
  Server->>Bridge: set route to that pose
  Bridge->>Autoware: AD API: set route
  Autoware-->>Bridge: route accepted
  Server->>Server: wait until Autoware says<br/>autonomous mode is available
  Server->>Bridge: engage
  Bridge->>Autoware: AD API: change to autonomous
  loop many times a second
    Autoware-->>Bridge: pose, speed, state, reasons
    Bridge-->>Server: taxi state
    Server-->>Page: everything to draw
  end
  Autoware-->>Server: route state: arrived
  Server->>Server: nobody boarding any more:<br/>take the next stop
```

The stops still to come are the server's, not Autoware's: Autoware only ever has the route to the one being driven to. A taxi that is held is stopped and given nothing new until it is let go on.

Two details are worth knowing:

- **Clicks are snapped to lanes.** Autoware needs a pose on a lane, facing along it. The server finds the nearest lane and its direction, and the page shows the result as a faint marker under the pointer before you click.
- **The server knows the sequences.** Placing a taxi that is driving means stopping it, waiting until it has stopped, clearing its route and only then moving it. Those sequences live in the server's `car` module, so the page only ever asks for outcomes.

## Inside the server

The server is grouped by subject. Each group knows one thing. `games` holds the games and brings each to life from the other groups; `http` finds the game a request is for and hands it on.

```mermaid
flowchart TB
  http["http<br/>routes and the stream to the page"]

  subgraph domains[" "]
    direction LR
    mapd["map<br/>lanes, crossings, lights,<br/>snapping, lane graph"]
    card["car<br/>one taxi's commands and state,<br/>the fleet, arrival estimates"]
    world["world<br/>obstacles, pedestrians,<br/>traffic, light cycles"]
    game["game<br/>the shift: rides, fares, doors"]
    rec["recording<br/>sessions saved to files"]
  end

  bridges["Bridges (one per taxi)"]

  http --> card
  http --> world
  http --> game
  http --> rec
  http --> mapd
  card --> bridges
  world --> bridges
  world --> mapd
  game --> mapd
  card --> mapd
```

| Group       | What it holds                                                                                                                                                            |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `map`       | Reading the Lanelet2 map: lanes with their direction and speed limit, zebra crossings, traffic lights, which lane leads into which, and finding the lane nearest a point |
| `car`       | One taxi: the latest state from its bridge and the command sequences. The fleet of taxis. An arrival estimate from the route's lanes and their limits                    |
| `world`     | Everything around the taxis that this project simulates itself                                                                                                           |
| `game`      | The shift: where passengers wait, boarding, fares and tips, and when doors should be open                                                                                |
| `recording` | Writing the stream of a session to a file that the page can replay                                                                                                       |
| `games`     | The games: keeping each in a file, assembling one from the groups above when somebody first asks for it, and putting it away when it is left alone                       |
| `http`      | The routes the page calls and the single stream it listens to, each under the path of a game                                                                             |

### The world around the taxi

Autoware simulates one car. Everything else is this project's own small simulation, advanced a few times a second:

- **Obstacles**: parked cars and standing pedestrians, exactly where they were clicked.
- **Pedestrians** walking over zebra crossings, by hand or of their own accord.
- **Traffic**: cars that enter at the map's edges, follow lanes at the limit, queue at red lights and behind whatever is ahead, and leave where the map ends. They follow simple rules; they are not Autoware.
- **Traffic lights**: a fixed cycle per junction, worked out from which lights stand together.

```mermaid
flowchart LR
  subgraph serverw["Server, every tick"]
    direction TB
    signals["Light cycles"]
    walkers["Pedestrians"]
    traffic["Traffic cars"]
    placed["Placed obstacles"]
    others["Positions of<br/>the other taxis"]
  end

  merge(("the world<br/>as one list"))

  signals --> merge
  walkers --> merge
  traffic --> merge
  placed --> merge
  others --> merge

  merge -- "objects and light colours" --> a1["Autoware of taxi 1"]
  merge -- "objects and light colours" --> a2["Autoware of taxi 2"]
  merge -- "same list, to draw" --> page["Web page"]
```

The same list goes to every Autoware and to the page, so what you see is what each taxi has been told. A taxi's view differs from the others' in one way only: it is told about every taxi except itself.

Autoware then does what it would do on a real road. It stops for a pedestrian on a crossing, waits at a red light, queues behind a car, or steers round one parked at the kerb, and it reports the reason, which the page shows as the taxi's status line.

### The shift

The shift is a game laid over the driving, and Autoware knows nothing about it. The server puts ride requests on lanes a taxi can reach, watches each taxi's pose and speed, and counts a pickup or drop-off when a taxi stands inside the right circle for a few seconds. The only thing it asks of Autoware is to open and close the doors.

### The round

Above the shift sits the round, which is how the city runs the game. It has four phases: a lobby, a countdown, the shift and the results. Players join in the lobby, take taxis and say when they are ready; the round starts the shift when all are, notes who earned what when it ends, and opens the lobby again. A player is only a name, a colour and a list of taxis: there are no accounts and nothing is enforced.

## The map

Maps live in a library outside the repository: a directory with one Autoware map directory in it per map. The server lists what is there, checks each can be read and played on, and the city's page chooses among them. Besides Autoware's sample map, which is fetched, the server can draw a few maps of its own (`server/src/map/generate`) and write them into the library in the same form.

The map is an Autoware map directory. Its road network is a [Lanelet2](https://github.com/fzi-forschungszentrum-informatik/Lanelet2) file: lanes as pairs of left and right bounds, with crossings, traffic lights and speed limits attached.

```mermaid
flowchart LR
  original[("Map directory<br/>lanelet2_map.osm")]
  reader["Server's map reader"]
  extra["Extra zebra crossings<br/>worked out from the junctions"]
  generated[("Generated copy<br/>sim/generated/")]
  server["Server<br/>(snapping, traffic, shift)"]
  page["Web page<br/>(drawing)"]
  autoware["Every Autoware"]

  original --> reader
  reader --> extra
  reader --> server
  extra --> server
  extra --> generated
  original --> generated
  generated --> autoware
  server -- "lanes, crossings, lights" --> page
```

- **The server reads the file itself**, in TypeScript, and projects it into the same metric coordinates Autoware uses. Every position anywhere in the system, in the page included, is in those map coordinates, so nothing is ever converted between the server and Autoware.
- **The page gets the map from the server** as plain outlines. It knows nothing about Lanelet2.
- **Extra crossings.** The sample map has few zebra crossings, so the server works out one for every junction arm that has none. For Autoware to yield at them they must be in _its_ map too, so a copy of the file with the crossings appended is written when the simulator starts and mounted over the original inside the car's container.

## The page

The page is deliberately thin. It keeps almost no state of its own: the server streams one message with everything to draw (every taxi, the world, the lights, the shift), and the page redraws from the latest one. The map is a single SVG in map coordinates, with layers for lanes, crossings, lights, objects, rides and taxis.

There are two live pages over the same stream. One is for driving a taxi. The other is the city's own: it shows every taxi and commands none, and it holds the settings. Since every page redraws from the stream, a change made in one browser shows in all the others.

Because one stream holds everything, **recording** is simply saving that stream, together with the map, to a file. **Replay** feeds a saved file to the same drawing code in place of the live stream, which is why a recording plays from any static web host with no server and no simulator.

## Starting and stopping

`npm start` builds the page and then hands over to a small starter (`server/src/start.ts`), which starts two programs:

- **The server.** It holds no game until one is asked for. The starter asks it for the game kept for this machine, and makes one the first time.
- **This machine's car agent**, given that game's link. It links to the game, fetches the map, starts the containers of each of its cars and waits until each bridge answers, then passes state and commands along and opens the game's page. Each car is its own Compose project with its bridge on its own local port and its map in its own directory.

`npm run server` starts only the first and `npm run car` only the second, which is all that differs when they are on different machines.

A game is brought to life when somebody first asks for anything under its path: the server reads what is kept of it, makes sure its map is in the library (downloading Autoware's sample map the first time, or drawing one of its own), works out the copy of the map the cars are to load, and sets its world going. A game no page watches and no car is linked to is put away after ten minutes, and comes to life again the same way.

Some settings are part of what a car is started with: the clock it runs on, and the speed limits and crossings in the map file it loads. When one of these is changed on the city's page, the server keeps the new settings, tells the game's pages, and closes the game, dropping its pages and its cars' links. The pages reconnect, which brings the game to life with the new settings, and read the map afresh; each agent links again, finds that the city now wants another setup, and starts its car afresh. Other games are not touched.

`npm stop` stops a machine's car containers, which otherwise keep running between runs so that the next start is quick. The server keeps, under `data/`, each game's name and settings and its recordings; players, taxis and scores are not kept.

## Where to look next

| To understand…                        | Read                                        |
| ------------------------------------- | ------------------------------------------- |
| What a control does, and the settings | [README.md](README.md)                      |
| What Autoware was found to need       | [PLAN.md](PLAN.md), "What is known to work" |
| The messages between page and server  | `protocol/src/index.ts`                     |
| How a game is put together            | `server/src/games/open.ts`                  |
| The messages between a car and a city | `protocol/src/carLink.ts`                   |
| What is said to Autoware              | `sim/bridge/bridge.py`                      |
| How the pieces are wired              | `server/src/main.ts`                        |
