import type { SignalState, WorldObject } from "@steady-taxi/protocol";
import type { FastifyBaseLogger } from "fastify";
import type { Fleet } from "../car/fleet.ts";

/**
 * Advances the world at a steady beat and tells every connected taxi what is
 * in it, the other taxis included, until the function it returns is called.
 */
export function keepFleetInformed(
  advance: () => { objects: WorldObject[]; signals: SignalState[] },
  fleet: Fleet,
  intervalMs: number,
  log: FastifyBaseLogger,
) {
  const failing = new Set<number>();
  const beat = setInterval(() => {
    const { objects, signals } = advance();
    for (const { id, car, bridge } of fleet.taxis) {
      if (!car.state) continue;
      Promise.all([
        bridge.syncObjects([...objects, ...fleet.seenBy(id)]),
        bridge.showSignals(signals),
      ]).then(
        () => failing.delete(id),
        (error: unknown) => {
          if (!failing.has(id))
            log.warn({ err: error, taxi: id }, "could not tell the taxi about the world");
          failing.add(id);
        },
      );
    }
  }, intervalMs);
  return () => clearInterval(beat);
}
