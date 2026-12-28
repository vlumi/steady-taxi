import type { WorldObject } from "@steady-taxi/protocol";
import type { FastifyBaseLogger } from "fastify";
import type { Bridge } from "../car/bridge.ts";

/**
 * Advances the world at a steady beat and tells the car what is in it,
 * for as long as the process lives.
 */
export function keepCarInformed(
  advance: () => WorldObject[],
  bridge: Bridge,
  carConnected: () => boolean,
  intervalMs: number,
  log: FastifyBaseLogger,
) {
  let failing = false;
  setInterval(async () => {
    const objects = advance();
    if (!carConnected()) return;
    try {
      await bridge.syncObjects(objects);
      failing = false;
    } catch (error) {
      if (!failing) log.warn({ err: error }, "could not tell the car about the world");
      failing = true;
    }
  }, intervalMs);
}
