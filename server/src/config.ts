import { homedir } from "node:os";
import { join } from "node:path";
import type { AddedCrossings } from "./map/load.ts";
import type { SpeedLimits } from "./map/osmSpeedLimits.ts";

export type Config = {
  port: number;
  host: string;
  logLevel: string;
  /** One bridge per taxi. */
  bridgeUrls: string[];
  /** The library of maps, the name of the one in use, and where that one is. */
  mapsDir: string;
  map: string;
  mapPath: string;
  /** How the map's speed limits are raised, for the taxis and the traffic alike. */
  speedLimits: SpeedLimits;
  /** Which junctions get a zebra crossing the map does not have. */
  addedCrossings: AddedCrossings;
  /** How many times faster than real time the game runs; the cars must be started with the same. */
  timeScale: number;
  webRoot: string;
  maxSnapDistance: number;
  worldSyncMs: number;
  recordingsDir: string;
  /** Where the settings changed from the page are kept. */
  settingsFile: string;
  /** Whether start.ts runs this server, and starts it again when it exits asking for that. */
  supervised: boolean;
};

/** The server exits with this code to be started again, cars and all, with the saved settings. */
export const RESTART_EXIT_CODE = 75;

/** Taxi n's bridge listens on this port plus n - 1, as sim/up.sh starts them. */
const FIRST_BRIDGE_PORT = 8765;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const mapsDir = env.MAPS_DIR ?? join(homedir(), "autoware_data/maps");
  const map = env.MAP ?? "sample-map-planning";
  return {
    port: Number(env.PORT ?? 3000),
    host: env.HOST ?? "127.0.0.1",
    logLevel: env.LOG_LEVEL ?? "info",
    bridgeUrls:
      env.BRIDGE_URLS?.split(",") ??
      Array.from(
        { length: Number(env.TAXIS ?? 1) },
        (_, i) => `http://127.0.0.1:${FIRST_BRIDGE_PORT + i}`,
      ),
    mapsDir,
    map,
    mapPath: env.MAP_PATH ?? join(mapsDir, map),
    speedLimits: {
      factor: Number(env.SPEED_LIMIT_FACTOR ?? 1.67),
      atLeast: Number(env.SPEED_LIMIT_FLOOR ?? 30),
    },
    addedCrossings: addedCrossingsOf(env.ADDED_CROSSINGS ?? "all"),
    timeScale: Number(env.TIME_SCALE ?? 1),
    webRoot: env.WEB_ROOT ?? join(import.meta.dirname, "../../web/dist"),
    maxSnapDistance: Number(env.MAX_SNAP_DISTANCE ?? 10),
    worldSyncMs: Number(env.WORLD_SYNC_MS ?? 200),
    recordingsDir: env.RECORDINGS_DIR ?? join(import.meta.dirname, "../../recordings"),
    settingsFile: env.SETTINGS_FILE ?? join(import.meta.dirname, "../../settings.json"),
    supervised: env.STEADY_TAXI_SUPERVISED === "1",
  };
}

function addedCrossingsOf(value: string): AddedCrossings {
  if (value === "all" || value === "unsignalled" || value === "none") return value;
  throw new Error(`ADDED_CROSSINGS must be all, unsignalled or none, not ${value}`);
}
