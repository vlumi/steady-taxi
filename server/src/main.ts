import { join } from "node:path";
import { pino } from "pino";
import { loadConfig } from "./config.ts";
import { Games } from "./games/games.ts";
import { openGame } from "./games/open.ts";
import { GameStore } from "./games/store.ts";
import { buildApp } from "./http/app.ts";
import { listMaps } from "./map/library.ts";

const IDLE_CHECK_MS = 60_000;

const config = loadConfig();
const log = pino({ level: config.logLevel });

const games = new Games(new GameStore(join(config.dataDir, "games")), (saved, keepLive) =>
  openGame(saved, {
    mapsDir: config.mapsDir,
    fetchMapScript: join(import.meta.dirname, "../../sim/fetch-map.sh"),
    recordingsDir: join(config.dataDir, "recordings"),
    keepLive,
    log,
  }),
);
setInterval(() => void games.putAwayIdle(Date.now()), IDLE_CHECK_MS).unref();

const app = await buildApp({
  games,
  maps: () => listMaps(config.mapsDir),
  webRoot: join(import.meta.dirname, "../../web/dist"),
  logger: log,
});
await app.listen({ port: config.port, host: config.host });
