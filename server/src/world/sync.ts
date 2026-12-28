import type { FastifyBaseLogger } from "fastify";
import type { Bridge } from "../car/bridge.ts";
import type { World } from "./world.ts";

/** Keeps telling the car what is in the world, for as long as the process lives. */
export function keepCarInformed(
  world: World,
  bridge: Bridge,
  carConnected: () => boolean,
  intervalMs: number,
  log: FastifyBaseLogger,
) {
  let failing = false;
  setInterval(async () => {
    if (!carConnected()) return;
    try {
      await bridge.syncObjects(world.objects);
      failing = false;
    } catch (error) {
      if (!failing) log.warn({ err: error }, "could not tell the car about the world");
      failing = true;
    }
  }, intervalMs);
}
