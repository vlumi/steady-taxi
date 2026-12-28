import { homedir } from "node:os";
import { join } from "node:path";

export type Config = {
  port: number;
  host: string;
  logLevel: string;
  bridgeUrl: string;
  mapPath: string;
  webRoot: string;
  maxSnapDistance: number;
  worldSyncMs: number;
  recordingsDir: string;
};

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  return {
    port: Number(env.PORT ?? 3000),
    host: env.HOST ?? "127.0.0.1",
    logLevel: env.LOG_LEVEL ?? "info",
    bridgeUrl: env.BRIDGE_URL ?? "http://127.0.0.1:8765",
    mapPath: env.MAP_PATH ?? join(homedir(), "autoware_data/maps/sample-map-planning"),
    webRoot: env.WEB_ROOT ?? join(import.meta.dirname, "../../web/dist"),
    maxSnapDistance: Number(env.MAX_SNAP_DISTANCE ?? 10),
    worldSyncMs: Number(env.WORLD_SYNC_MS ?? 200),
    recordingsDir: env.RECORDINGS_DIR ?? join(import.meta.dirname, "../../recordings"),
  };
}
