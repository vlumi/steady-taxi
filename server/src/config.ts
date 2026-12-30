import { homedir } from "node:os";
import { join } from "node:path";
import type { AddedCrossings } from "./map/load.ts";
import type { SpeedLimits } from "./map/osmSpeedLimits.ts";

export type Config = {
  port: number;
  host: string;
  logLevel: string;
  /** The library of maps and the name of the one in use. */
  mapsDir: string;
  map: string;
  /** A map directory to use whatever the library holds, if one is given. */
  mapPath: string | undefined;
  /** How the map's speed limits are raised, for the taxis and the traffic alike. */
  speedLimits: SpeedLimits;
  /** Which junctions get a zebra crossing the map does not have. */
  addedCrossings: AddedCrossings;
  /** How many times faster than real time the game runs, the cars too. */
  timeScale: number;
  webRoot: string;
  maxSnapDistance: number;
  worldSyncMs: number;
  /** How long a taxi whose car has lost its link is kept for it to come back. */
  carGraceMs: number;
  recordingsDir: string;
  /** Where the settings changed from the page are kept. */
  settingsFile: string;
  /** Whether start.ts runs this server, and starts it again when it exits asking for that. */
  supervised: boolean;
};

/** The server exits with this code to be started again with the saved settings. */
export const RESTART_EXIT_CODE = 75;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const mapsDir = env.MAPS_DIR ?? join(homedir(), "autoware_data/maps");
  const map = env.MAP ?? "sample-map-planning";
  return {
    port: Number(env.PORT ?? 3000),
    host: env.HOST ?? "127.0.0.1",
    logLevel: env.LOG_LEVEL ?? "info",
    mapsDir,
    map,
    mapPath: env.MAP_PATH,
    speedLimits: {
      factor: Number(env.SPEED_LIMIT_FACTOR ?? 1.67),
      atLeast: Number(env.SPEED_LIMIT_FLOOR ?? 30),
    },
    addedCrossings: addedCrossingsOf(env.ADDED_CROSSINGS ?? "all"),
    timeScale: Number(env.TIME_SCALE ?? 1),
    webRoot: env.WEB_ROOT ?? join(import.meta.dirname, "../../web/dist"),
    maxSnapDistance: Number(env.MAX_SNAP_DISTANCE ?? 10),
    worldSyncMs: Number(env.WORLD_SYNC_MS ?? 200),
    carGraceMs: Number(env.CAR_GRACE_S ?? 30) * 1000,
    recordingsDir: env.RECORDINGS_DIR ?? join(import.meta.dirname, "../../recordings"),
    settingsFile: env.SETTINGS_FILE ?? join(import.meta.dirname, "../../settings.json"),
    supervised: env.STEADY_TAXI_SUPERVISED === "1",
  };
}

function addedCrossingsOf(value: string): AddedCrossings {
  if (value === "all" || value === "unsignalled" || value === "none") return value;
  throw new Error(`ADDED_CROSSINGS must be all, unsignalled or none, not ${value}`);
}
