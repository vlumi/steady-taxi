import { homedir } from "node:os";
import { join } from "node:path";

/** What the server is started with. Everything about a game is chosen on its pages instead. */
export type Config = {
  port: number;
  host: string;
  logLevel: string;
  /** The library of maps: one directory per map. */
  mapsDir: string;
  /** Where the games and their recordings are kept. */
  dataDir: string;
};

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  return {
    port: Number(env.PORT ?? 3000),
    host: env.HOST ?? "127.0.0.1",
    logLevel: env.LOG_LEVEL ?? "info",
    mapsDir: env.MAPS_DIR ?? join(homedir(), "autoware_data/maps"),
    dataDir: env.DATA_DIR ?? join(import.meta.dirname, "../../data"),
  };
}
