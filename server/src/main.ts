import { pino } from "pino";
import { connectBridge, followState } from "./car/bridge.ts";
import { Car } from "./car/car.ts";
import { loadConfig } from "./config.ts";
import { buildApp } from "./http/app.ts";
import { loadRoadLanelets } from "./map/load.ts";

const config = loadConfig();
const log = pino({ level: config.logLevel });

const lanelets = await loadRoadLanelets(config.mapPath);
log.info({ mapPath: config.mapPath, lanelets: lanelets.length }, "map loaded");

const car = new Car(connectBridge(config.bridgeUrl));
const { app, broadcast } = await buildApp({
  car,
  lanelets,
  maxSnapDistance: config.maxSnapDistance,
  webRoot: config.webRoot,
  logger: log,
});

followState(config.bridgeUrl, log, (state) => {
  if (!state) log.warn("bridge disconnected");
  car.state = state;
  broadcast();
});

await app.listen({ port: config.port, host: config.host });
