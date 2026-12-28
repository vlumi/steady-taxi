import { pino } from "pino";
import { connectBridge, followState } from "./car/bridge.ts";
import { Car } from "./car/car.ts";
import { loadConfig } from "./config.ts";
import { Shift } from "./game/shift.ts";
import { buildApp } from "./http/app.ts";
import { loadMap } from "./map/load.ts";
import { Footfall } from "./world/footfall.ts";
import { Signals } from "./world/signals.ts";
import { keepCarInformed } from "./world/sync.ts";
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
const world = new World();
const footfall = new Footfall(world, crosswalks);
const signals = new Signals(trafficLights);
const { app, broadcast } = await buildApp({
  car,
  shift,
  world,
  footfall,
  signals,
  lanelets,
  crosswalks,
  trafficLights,
  maxSnapDistance: config.maxSnapDistance,
  webRoot: config.webRoot,
  logger: log,
});

followState(config.bridgeUrl, log, (state) => {
  if (!state) log.warn("bridge disconnected");
  car.state = state;
  if (state) shift.tick(state, Date.now());
  broadcast();
});

const advanceWorld = () => {
  const now = Date.now();
  footfall.tick(now);
  world.tick(now);
  return { objects: world.objects, signals: signals.at(now) };
};
keepCarInformed(advanceWorld, bridge, () => car.state !== null, config.worldSyncMs, log);

await app.listen({ port: config.port, host: config.host });
