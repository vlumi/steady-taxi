import { pino } from "pino";
import { connectBridge, followState } from "./car/bridge.ts";
import { Car } from "./car/car.ts";
import { loadConfig } from "./config.ts";
import { doorkeeper } from "./game/doors.ts";
import { Shift } from "./game/shift.ts";
import { buildApp } from "./http/app.ts";
import { laneGraphOf } from "./map/graph.ts";
import { loadMap } from "./map/load.ts";
import { Footfall } from "./world/footfall.ts";
import { idSource } from "./world/ids.ts";
import { Signals } from "./world/signals.ts";
import { keepCarInformed } from "./world/sync.ts";
import { Traffic } from "./world/traffic.ts";
import { World } from "./world/world.ts";

const config = loadConfig();
const log = pino({ level: config.logLevel });

const { lanelets, crosswalks, trafficLights } = await loadMap(config.mapPath);
log.info(
  {
    mapPath: config.mapPath,
    lanelets: lanelets.length,
    crosswalks: crosswalks.length,
    trafficLights: trafficLights.length,
  },
  "map loaded",
);

const bridge = connectBridge(config.bridgeUrl);
const car = new Car(bridge);
const shift = new Shift(lanelets);
const nextId = idSource();
const world = new World(nextId);
const traffic = new Traffic(laneGraphOf(lanelets), trafficLights, nextId);
const footfall = new Footfall(world, crosswalks);
const signals = new Signals(trafficLights);
const { app, broadcast } = await buildApp({
  car,
  shift,
  world,
  footfall,
  signals,
  traffic,
  lanelets,
  crosswalks,
  trafficLights,
  maxSnapDistance: config.maxSnapDistance,
  recordingsDir: config.recordingsDir,
  webRoot: config.webRoot,
  logger: log,
});

const keepDoors = doorkeeper(shift, car, log);
followState(config.bridgeUrl, log, (state) => {
  if (!state) log.warn("bridge disconnected");
  car.state = state;
  if (state) {
    shift.tick(state, Date.now());
    keepDoors();
  }
  broadcast();
});

const advanceWorld = () => {
  const now = Date.now();
  const shown = signals.at(now);
  footfall.tick(now);
  world.tick(now);
  traffic.tick(now, shown, [...world.objects, ...(car.state?.pose ? [car.state.pose] : [])]);
  return { objects: [...world.objects, ...traffic.objects], signals: shown };
};
keepCarInformed(advanceWorld, bridge, () => car.state !== null, config.worldSyncMs, log);

await app.listen({ port: config.port, host: config.host });
