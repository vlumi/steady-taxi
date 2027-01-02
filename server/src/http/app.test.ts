import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { CarState, MapInfo, NewGame } from "@steady-taxi/protocol";
import { pino } from "pino";
import { expect, test, vi } from "vitest";
import { gameClock } from "../clock.ts";
import { parked } from "../car/carStates.ts";
import type { Bridge } from "../car/bridge.ts";
import { Fleet } from "../car/fleet.ts";
import { Journeys } from "../car/journeys.ts";
import { shiftBeginner } from "../game/beginShift.ts";
import { Dispatcher } from "../game/dispatcher.ts";
import { Round } from "../game/round.ts";
import { Shift } from "../game/shift.ts";
import { gameFrom } from "../games/game.ts";
import { UnknownGameError, type Games } from "../games/games.ts";
import type { Crosswalk } from "../map/crosswalks.ts";
import { distance } from "../map/geometry.ts";
import { laneGraphOf } from "../map/graph.ts";
import type { RoadLanelet } from "../map/lanelet2.ts";
import type { StopLine } from "../map/stopLines.ts";
import { Footfall } from "../world/footfall.ts";
import { idSource } from "../world/ids.ts";
import { Signals } from "../world/signals.ts";
import { Traffic } from "../world/traffic.ts";
import { World } from "../world/world.ts";
import { buildApp } from "./app.ts";

const road: RoadLanelet = {
  id: 7,
  left: [
    { x: 0, y: 1.004, z: 0 },
    { x: 10, y: 1, z: 0 },
  ],
  right: [
    { x: 0, y: -1, z: 0 },
    { x: 10, y: -1, z: 0 },
  ],
  centerline: [
    { x: 0, y: 0, z: 2 },
    { x: 10, y: 0, z: 2 },
  ],
  speedLimit: 10,
  turn: "straight",
  junction: false,
};

const stopLine: StopLine = {
  id: 30,
  line: [
    { x: 10, y: -1.004, z: 2 },
    { x: 10, y: 1, z: 2 },
  ],
  sign: { x: 9, y: -2.5, z: 3 },
};

const crossing: Crosswalk = {
  id: 20,
  left: [
    { x: 100, y: -3, z: 2 },
    { x: 100, y: 3, z: 2 },
  ],
  right: [
    { x: 102, y: -3, z: 2 },
    { x: 102, y: 3, z: 2 },
  ],
  centerline: [
    { x: 101, y: -3, z: 2 },
    { x: 101, y: 3, z: 2 },
  ],
};

const MAPS: MapInfo[] = [
  { name: "sample-map-planning", title: "Sample", present: true, problems: [] },
  { name: "broken", title: "Broken", present: true, problems: ["no lanes"] },
];
const GAME = "3f2b8c1e-5a4d-4e6f-9b7a-0c1d2e3f4a5b";
const G = `/api/games/${GAME}`;
const CITY = {
  map: "sample-map-planning",
  timeScale: 1,
  speedLimitFactor: 1.67,
  speedLimitFloor: 30,
  addedCrossings: "all" as const,
};

async function appWith(state: CarState | null) {
  const bridge = {
    initialize: vi.fn(async () => {}),
    setRoute: vi.fn(async () => {}),
    changeRoute: vi.fn(async () => {}),
    clearRoute: vi.fn(async () => {}),
    engage: vi.fn(async () => {}),
    stop: vi.fn(async () => {}),
    setDoors: vi.fn(async () => {}),
    syncObjects: vi.fn(async () => {}),
    showSignals: vi.fn(async () => {}),
  } satisfies Bridge;
  const fleet = new Fleet([bridge], idSource());
  fleet.car(1).state = state;
  const shift = new Shift([road], distance);
  const dispatcher = new Dispatcher(
    fleet,
    shift,
    () => undefined,
    distance,
    pino({ level: "silent" }),
  );
  const journeys = new Journeys(fleet, () => false, pino({ level: "silent" }));
  const world = new World();
  const footfall = new Footfall(world, [crossing]);
  const signals = new Signals([]);
  const traffic = new Traffic(laneGraphOf([road]), [], idSource());
  const round = new Round(
    {
      taxis: () => fleet.taxis.map((taxi) => taxi.id),
      isPlaced: (taxi) => fleet.car(taxi).state?.localization === "initialized",
      shift: () => shift.snapshot,
      beginShift: shiftBeginner(shift, traffic, footfall),
    },
    { countdown: 5000, results: 30_000, waitForUnready: 120_000 },
  );
  const game = gameFrom({
    id: GAME,
    name: "Test",
    settings: CITY,
    clock: gameClock(1),
    fleet,
    journeys,
    shift,
    round,
    dispatcher,
    world,
    footfall,
    signals,
    traffic,
    lanelets: [road],
    crosswalks: [crossing],
    trafficLights: [],
    stopLines: [stopLine],
    recordingsDir: await mkdtemp(join(tmpdir(), "steady-taxi-")),
  });
  const games = {
    create: vi.fn(async ({ name }: NewGame) => ({ id: GAME, name })),
    open: async (id: string) => {
      if (id !== GAME) throw new UnknownGameError("there is no such game");
      return game;
    },
    change: vi.fn(async () => {}),
  };
  const app = await buildApp({ games: games as unknown as Games, maps: async () => MAPS });
  return {
    app,
    bridge,
    fleet,
    journeys,
    shift,
    round,
    dispatcher,
    world,
    footfall,
    signals,
    traffic,
    games,
  };
}

test("serves stop lines with where their signs stand", async () => {
  const { app } = await appWith(parked);

  const response = await app.inject({ method: "GET", url: `${G}/map` });

  expect(response.json().stopLines).toEqual([
    {
      id: 30,
      line: [
        { x: 10, y: -1 },
        { x: 10, y: 1 },
      ],
      sign: { x: 9, y: -2.5 },
    },
  ]);
});

test("serves lane bounds in two dimensions, rounded to centimetres", async () => {
  const { app } = await appWith(parked);

  const response = await app.inject({ method: "GET", url: `${G}/map` });

  expect(response.json().crossings).toHaveLength(1);
  expect(response.json().lanelets[0]).toEqual({
    id: 7,
    junction: false,
    speedLimit: 36,
    left: [
      { x: 0, y: 1 },
      { x: 10, y: 1 },
    ],
    right: [
      { x: 0, y: -1 },
      { x: 10, y: -1 },
    ],
  });
});

test("a stop click adds the nearest lane pose to the taxi's stops", async () => {
  const { app, journeys } = await appWith(parked);

  const response = await app.inject({
    method: "POST",
    url: `${G}/taxis/1/stops`,
    payload: { x: 6, y: 0.8 },
  });

  expect(response.statusCode).toBe(200);
  expect(journeys.of(1).stops).toEqual([{ x: 6, y: 0, z: 2, yaw: 0 }]);
});

test("the last stop is taken back over HTTP", async () => {
  const { app, journeys } = await appWith(parked);
  const click = (x: number) =>
    app.inject({ method: "POST", url: `${G}/taxis/1/stops`, payload: { x, y: 0 } });
  await click(4);
  await click(9);

  const response = await app.inject({ method: "DELETE", url: `${G}/taxis/1/stops/last` });

  expect(response.statusCode).toBe(204);
  expect(journeys.of(1).stops).toEqual([{ x: 4, y: 0, z: 2, yaw: 0 }]);
});

test("a waypoint click reroutes through it", async () => {
  const { app, bridge, fleet } = await appWith({ ...parked, routing: "set" });
  await fleet.car(1).setDestination({ x: 9, y: 0, z: 2, yaw: 0 });

  const response = await app.inject({
    method: "POST",
    url: `${G}/taxis/1/waypoints`,
    payload: { x: 4, y: 0 },
  });

  expect(response.statusCode).toBe(200);
  expect(bridge.changeRoute).toHaveBeenLastCalledWith({
    goal: { x: 9, y: 0, z: 2, yaw: 0 },
    waypoints: [{ x: 4, y: 0, z: 2, yaw: 0 }],
  });
});

test("stop holds the taxi, go lets it on, and clearing the route drops its stops", async () => {
  const { app, bridge, journeys } = await appWith({ ...parked, routing: "set" });
  await app.inject({ method: "POST", url: `${G}/taxis/1/stops`, payload: { x: 4, y: 0 } });

  const stop = await app.inject({ method: "POST", url: `${G}/taxis/1/stop` });
  expect(journeys.of(1).held).toBe(true);
  const go = await app.inject({ method: "POST", url: `${G}/taxis/1/go` });
  expect(journeys.of(1).held).toBe(false);
  const clear = await app.inject({ method: "DELETE", url: `${G}/taxis/1/route` });

  expect([go.statusCode, stop.statusCode, clear.statusCode]).toEqual([204, 204, 204]);
  expect(bridge.stop).toHaveBeenCalled();
  expect(bridge.clearRoute).toHaveBeenCalled();
  expect(journeys.of(1).stops).toEqual([]);
});

test("previews the lane pose a click would use", async () => {
  const { app } = await appWith(parked);

  const response = await app.inject({ method: "GET", url: `${G}/map/lane-pose?x=6&y=0.8` });

  expect(response.json()).toEqual({ x: 6, y: 0, z: 2, yaw: 0 });
});

test("places the car on the lane nearest the click", async () => {
  const { app, bridge } = await appWith({ ...parked, localization: "uninitialized" });

  const response = await app.inject({
    method: "POST",
    url: `${G}/taxis/1/position`,
    payload: { x: 3, y: -0.5 },
  });

  expect(response.statusCode).toBe(200);
  expect(bridge.initialize).toHaveBeenCalledWith({ x: 3, y: 0, z: 2, yaw: 0 });
});

test("refuses a click too far from any lane", async () => {
  const { app } = await appWith(parked);

  const response = await app.inject({
    method: "POST",
    url: `${G}/taxis/1/stops`,
    payload: { x: 5, y: 40 },
  });

  expect(response.statusCode).toBe(422);
  expect(response.json()).toEqual({ error: "no lane near that point" });
});

test("refuses to drive while the car is disconnected", async () => {
  const { app } = await appWith(null);

  const response = await app.inject({
    method: "POST",
    url: `${G}/taxis/1/stops`,
    payload: { x: 5, y: 0 },
  });

  expect(response.statusCode).toBe(409);
});

test("rejects a click without coordinates", async () => {
  const { app } = await appWith(parked);

  const response = await app.inject({
    method: "POST",
    url: `${G}/taxis/1/stops`,
    payload: {},
  });

  expect(response.statusCode).toBe(400);
});

test("a shift is started and ended over HTTP", async () => {
  const { app, shift } = await appWith(parked);

  await app.inject({ method: "POST", url: `${G}/round/shift` });
  expect(shift.snapshot.running).toBe(true);
  await app.inject({ method: "DELETE", url: `${G}/shift` });
  expect(shift.snapshot.running).toBe(false);
});

test("an obstacle is placed exactly where clicked, at the lane's height and heading", async () => {
  const { app, world } = await appWith(parked);

  await app.inject({ method: "POST", url: `${G}/world/cars`, payload: { x: 4, y: 0.9 } });

  expect(world.objects).toMatchObject([{ kind: "car", x: 4, y: 0.9, z: 2, yaw: 0 }]);
});

test("obstacles are removed one at a click or all at once", async () => {
  const { app, world } = await appWith(parked);
  const click = (x: number) =>
    app.inject({ method: "POST", url: `${G}/world/pedestrians`, payload: { x, y: 0 } });
  await click(1);
  await click(8);
  await click(9);

  await app.inject({ method: "DELETE", url: `${G}/world/objects?x=1.5&y=0` });
  expect(world.objects.map((object) => object.x)).toEqual([8, 9]);

  await app.inject({ method: "DELETE", url: `${G}/world/objects` });
  expect(world.objects).toEqual([]);
});

test("a pedestrian put down at a crossing walks across from the nearer kerb", async () => {
  const { app, world } = await appWith(parked);

  await app.inject({ method: "POST", url: `${G}/world/pedestrians`, payload: { x: 101, y: 2 } });

  expect(world.objects).toMatchObject([{ kind: "pedestrian", x: 101, y: 5, speed: 1.3 }]);
  expect(world.objects[0]?.yaw).toBeCloseTo(-Math.PI / 2);
});

test("the footfall level is set over HTTP and refuses unknown levels", async () => {
  const { app, footfall } = await appWith(parked);
  const set = (level: string) =>
    app.inject({ method: "PUT", url: `${G}/world/footfall`, payload: { level } });

  expect((await set("many")).statusCode).toBe(204);
  expect(footfall.level).toBe("many");
  expect((await set("crowds")).statusCode).toBe(400);
});

test("the traffic lights are switched off and on over HTTP", async () => {
  const { app, signals } = await appWith(parked);

  await app.inject({ method: "PUT", url: `${G}/world/signals`, payload: { enabled: false } });

  expect(signals.enabled).toBe(false);
});

test("the traffic level is set over HTTP", async () => {
  const { app, traffic } = await appWith(parked);

  await app.inject({ method: "PUT", url: `${G}/world/traffic`, payload: { level: "heavy" } });

  expect(traffic.level).toBe("heavy");
});

test("a recording is started, listed, served and stopped over HTTP", async () => {
  const { app } = await appWith(parked);

  await app.inject({ method: "POST", url: `${G}/recording` });
  const [name] = (await app.inject({ method: "GET", url: `${G}/recordings` })).json();
  await app.inject({ method: "DELETE", url: `${G}/recording` });
  const file = await app.inject({ method: "GET", url: `${G}/recordings/${name}` });

  expect(name).toMatch(/^\d{4}-\d\d-\d\dT/);
  expect(JSON.parse(file.body.split("\n")[0]!)).toHaveProperty("map.lanelets");
});

test("a recording's name cannot reach outside the recordings directory", async () => {
  const { app } = await appWith(parked);

  const response = await app.inject({ method: "GET", url: `${G}/recordings/..%2Fpackage` });

  expect(response.statusCode).toBe(400);
});

test("a command for a taxi that does not exist is not found", async () => {
  const { app } = await appWith(parked);

  const response = await app.inject({ method: "POST", url: `${G}/taxis/7/go` });

  expect(response.statusCode).toBe(404);
  expect(response.json()).toEqual({ error: "there is no taxi 7" });
});

test("a placed taxi cannot be moved during a shift, but one not yet placed can be put down", async () => {
  const { app, bridge } = await appWith(parked);
  await app.inject({ method: "POST", url: `${G}/round/shift` });

  const moved = await app.inject({
    method: "POST",
    url: `${G}/taxis/1/position`,
    payload: { x: 5, y: 0 },
  });

  expect(moved.statusCode).toBe(409);
  expect(moved.json()).toEqual({ error: "a taxi cannot be moved during a shift" });
  expect(bridge.initialize).not.toHaveBeenCalled();

  const unplaced = await appWith({ ...parked, localization: "uninitialized" });
  await unplaced.app.inject({ method: "POST", url: `${G}/round/shift` });
  const put = await unplaced.app.inject({
    method: "POST",
    url: `${G}/taxis/1/position`,
    payload: { x: 5, y: 0 },
  });
  expect(put.statusCode).toBe(200);
});

test("the city starts a shift by hand at the level it has chosen, with that level's traffic", async () => {
  const { app, shift, traffic, footfall } = await appWith(parked);

  await app.inject({ method: "PUT", url: `${G}/round/level`, payload: { level: "rush" } });
  const response = await app.inject({ method: "POST", url: `${G}/round/shift` });

  expect(response.statusCode).toBe(204);
  expect(shift.snapshot).toMatchObject({ running: true, level: "rush" });
  expect(traffic.level).toBe("heavy");
  expect(footfall.level).toBe("many");
  expect((await app.inject({ method: "POST", url: `${G}/round/shift` })).statusCode).toBe(409);
});

test("an unknown level is refused", async () => {
  const { app } = await appWith(parked);

  const response = await app.inject({
    method: "PUT",
    url: `${G}/round/level`,
    payload: { level: "easy" },
  });

  expect(response.statusCode).toBe(400);
});

test("a player joins, takes another taxi, gets ready and leaves over HTTP", async () => {
  const { app, round } = await appWith(parked);
  const call = (method: "POST" | "PUT" | "DELETE", url: string, payload?: object) =>
    app.inject({ method, url, payload });

  const joined = await call("POST", `${G}/round/players`, { name: " Ann " });
  expect(joined.statusCode).toBe(201);
  expect(joined.json()).toMatchObject({ id: 1, name: "Ann", taxis: [1] });

  expect((await call("PUT", `${G}/round/players/1/ready`, { ready: true })).statusCode).toBe(204);
  expect(round.snapshot.players[0]?.ready).toBe(true);
  expect((await call("DELETE", `${G}/round/players/1/taxis/1`)).statusCode).toBe(204);
  expect((await call("PUT", `${G}/round/players/1/taxis/9`)).statusCode).toBe(409);
  expect((await call("PUT", `${G}/round/players/7/ready`, { ready: true })).statusCode).toBe(404);

  await call("DELETE", `${G}/round/players/1`);
  expect(round.snapshot.players).toEqual([]);
});

test("the city can be told not to run itself, and to go back to the lobby", async () => {
  const { app, round } = await appWith(parked);

  await app.inject({ method: "PUT", url: `${G}/round/automatic`, payload: { enabled: false } });
  expect(round.automatic).toBe(false);
  expect((await app.inject({ method: "POST", url: `${G}/round/lobby` })).statusCode).toBe(204);
});

test("a taxi is handed to the dispatcher and taken back over HTTP", async () => {
  const { app, dispatcher } = await appWith(parked);
  const put = (enabled: boolean, taxi = 1) =>
    app.inject({ method: "PUT", url: `${G}/taxis/${taxi}/dispatcher`, payload: { enabled } });

  expect((await put(true)).statusCode).toBe(204);
  expect(dispatcher.drives(1)).toBe(true);
  await put(false);
  expect(dispatcher.drives(1)).toBe(false);
  expect((await put(true, 9)).statusCode).toBe(404);
});

test("changed city settings are handed on to start the game's city again", async () => {
  const { app, games } = await appWith(parked);
  const settings = { ...CITY, map: "sample-map-planning", timeScale: 2 };

  const response = await app.inject({
    method: "PUT",
    url: `${G}/city/settings`,
    payload: settings,
  });

  expect(response.statusCode).toBe(202);
  expect(games.change).toHaveBeenCalledWith(GAME, settings);
});

test("the library of maps is served, and a map that is not in it or has problems is not started on", async () => {
  const { app, games } = await appWith(parked);
  const put = (map: string) =>
    app.inject({ method: "PUT", url: `${G}/city/settings`, payload: { ...CITY, map } });

  expect((await app.inject({ method: "GET", url: "/api/maps" })).json()).toEqual(MAPS);
  expect((await put("nowhere")).json()).toEqual({ error: "there is no map called nowhere" });
  expect((await put("broken")).json()).toEqual({
    error: "Broken cannot be played on: no lanes",
  });
  expect((await put("../etc")).statusCode).toBe(400);
  expect(games.change).not.toHaveBeenCalled();
});

test("city settings out of range are refused", async () => {
  const { app, games } = await appWith(parked);

  const response = await app.inject({
    method: "PUT",
    url: `${G}/city/settings`,
    payload: { ...CITY, timeScale: 9 },
  });

  expect(response.statusCode).toBe(400);
  expect(games.change).not.toHaveBeenCalled();
});

test("a game is made with a name, and with settings only for a map that can be played on", async () => {
  const { app, games } = await appWith(parked);
  const make = (payload: object) => app.inject({ method: "POST", url: "/api/games", payload });

  const made = await make({ name: " Friday " });
  const refused = await make({ name: "Broken", settings: { ...CITY, map: "broken" } });

  expect(made.statusCode).toBe(201);
  expect(made.json()).toEqual({ id: GAME, name: "Friday" });
  expect(refused.statusCode).toBe(409);
  expect((await make({})).statusCode).toBe(400);
  expect(games.create).toHaveBeenCalledTimes(1);
});

test("a game says what it is called, and one that is not there is not found", async () => {
  const { app } = await appWith(parked);
  const other = "00000000-0000-4000-8000-000000000000";

  expect((await app.inject({ method: "GET", url: G })).json()).toEqual({ id: GAME, name: "Test" });
  const missing = await app.inject({ method: "GET", url: `/api/games/${other}/map` });
  expect(missing.statusCode).toBe(404);
  expect(missing.json()).toEqual({ error: "there is no such game" });
});

test("a taxi a player has taken is commanded by that player only, and one nobody has by anyone", async () => {
  const { app, round } = await appWith(parked);
  const stop = (player?: number) =>
    app.inject({
      method: "POST",
      url: `${G}/taxis/1/stop`,
      headers: player === undefined ? {} : { "x-player": String(player) },
    });

  expect((await stop()).statusCode).toBe(204);
  const ann = round.join("Ann");
  const bo = round.join("Bo");

  expect((await stop(ann.id)).statusCode).toBe(204);
  expect(await stop(bo.id).then((response) => response.json())).toEqual({
    error: "taxi 1 is Ann's",
  });
  expect((await stop()).statusCode).toBe(403);
});
