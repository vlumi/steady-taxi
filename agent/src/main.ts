import { parseArgs } from "node:util";
import { pino } from "pino";
import { localBridge } from "./bridge.ts";
import { keepLinked } from "./cityLink.ts";
import { openInBrowser } from "./browser.ts";
import { bridgeUrlOf, ensureCar, keyOf } from "./simulator.ts";

/**
 * Runs this machine's cars and links each to a game as a taxi, then opens the game's page.
 * The game is given by its link, as its page shows it:
 *
 *   node agent/src/main.ts "http://CITY-ADDRESS:3000/?game=…" --name Ann --taxis 2
 */
const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    /** The name the cars' player joins with: the taxis are theirs when they do. */
    name: { type: "string" },
    taxis: { type: "string", default: "1" },
    /** The first of the slots the cars take on this machine, for when other cars already run on it. */
    slot: { type: "string", default: "1" },
    "no-open": { type: "boolean", default: false },
  },
});
const log = pino({ level: process.env.LOG_LEVEL ?? "info" });

const link = positionals[0] && URL.parse(positionals[0]);
const game = link && link.searchParams.get("game");
if (!link || !game) {
  log.error('give the link of the game to join, as its page shows it: npm run car -- "<link>"');
  process.exit(2);
}
const city = link.origin;

/** The cars start one after another: each needs most of the machine while it does. */
let starting = Promise.resolve();
const first = Number(values.slot);
for (let slot = first; slot < first + Number(values.taxis); slot++) {
  keepLinked({
    city,
    game,
    key: await keyOf(slot),
    owner: values.name,
    bridge: localBridge(bridgeUrlOf(slot)),
    ensureCar: (setup) => {
      const started = starting.then(() => ensureCar(slot, setup, city, game));
      starting = started.catch(() => {});
      return started;
    },
    log: log.child({ slot }),
  });
}

if (!values["no-open"]) {
  const page = new URL(link);
  if (values.name) page.searchParams.set("name", values.name);
  openInBrowser(page.href).catch((error: unknown) =>
    log.warn({ err: error, page: page.href }, "could not open the browser; open the page yourself"),
  );
}
