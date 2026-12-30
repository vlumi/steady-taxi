import { parseArgs } from "node:util";
import { pino } from "pino";
import { localBridge } from "./bridge.ts";
import { keepLinked } from "./cityLink.ts";
import { bridgeUrlOf, ensureCar, keyOf } from "./simulator.ts";

/**
 * Runs this machine's cars and links each to a city as a taxi.
 *
 *   node agent/src/main.ts --city http://192.168.1.20:3000 --name Ann --taxis 2
 */
const { values } = parseArgs({
  options: {
    city: { type: "string", default: process.env.CITY ?? "http://127.0.0.1:3000" },
    name: { type: "string", default: process.env.PLAYER },
    taxis: { type: "string", default: process.env.TAXIS ?? "1" },
    /** The first of the slots the cars take on this machine, for when other cars already run on it. */
    slot: { type: "string", default: process.env.SLOT ?? "1" },
  },
});
const log = pino({ level: process.env.LOG_LEVEL ?? "info" });

/** The cars start one after another: each needs most of the machine while it does. */
let starting = Promise.resolve();
const first = Number(values.slot);
for (let slot = first; slot < first + Number(values.taxis); slot++) {
  keepLinked({
    city: values.city,
    key: await keyOf(slot),
    owner: values.name,
    bridge: localBridge(bridgeUrlOf(slot)),
    ensureCar: (setup) => {
      const started = starting.then(() => ensureCar(slot, setup, values.city));
      starting = started.catch(() => {});
      return started;
    },
    log: log.child({ slot }),
  });
}
