import type { SignalState, WorldObject } from "@steady-taxi/protocol";
import type { FastifyBaseLogger } from "fastify";
import type { Bridge } from "../car/bridge.ts";

/**
 * Advances the world at a steady beat and tells the car what is in it,
 * for as long as the process lives.
 */
export function keepCarInformed(
  advance: () => { objects: WorldObject[]; signals: SignalState[] },
  bridge: Bridge,
  carConnected: () => boolean,
  intervalMs: number,
  log: FastifyBaseLogger,
) {
  let failing = false;
  setInterval(async () => {
    const { objects, signals } = advance();
    if (!carConnected()) return;
    try {
      await Promise.all([bridge.syncObjects(objects), bridge.showSignals(signals)]);
      failing = false;
    } catch (error) {
      if (!failing) log.warn({ err: error }, "could not tell the car about the world");
      failing = true;
    }
  }, intervalMs);
}
