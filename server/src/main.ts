import { pino } from "pino";
import { connectBridge, followState } from "./car/bridge.ts";
import { Car } from "./car/car.ts";
import { loadConfig } from "./config.ts";
import { Shift } from "./game/shift.ts";
import { buildApp } from "./http/app.ts";
import { loadRoadLanelets } from "./map/load.ts";
import { keepCarInformed } from "./world/sync.ts";
import { World } from "./world/world.ts";

const config = loadConfig();
const log = pino({ level: config.logLevel });

const lanelets = await loadRoadLanelets(config.mapPath);
log.info({ mapPath: config.mapPath, lanelets: lanelets.length }, "map loaded");

const bridge = connectBridge(config.bridgeUrl);
const car = new Car(bridge);
const shift = new Shift(lanelets);
const world = new World();
const { app, broadcast } = await buildApp({
  car,
  shift,
  world,
  lanelets,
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

keepCarInformed(world, bridge, () => car.state !== null, config.worldSyncMs, log);

await app.listen({ port: config.port, host: config.host });
