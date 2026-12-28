import type { FastifyBaseLogger } from "fastify";
import type { Car } from "../car/car.ts";
import type { Shift } from "./shift.ts";

/**
 * Returns a function to call whenever the shift has advanced: it opens one
 * taxi's doors when boarding begins there and closes them when it is over.
 */
export function doorkeeper(shift: Shift, taxi: number, car: Car, log: FastifyBaseLogger) {
  let open = false;
  return () => {
    const wanted = shift.snapshot.boarding.includes(taxi);
    if (wanted === open) return;
    open = wanted;
    car
      .setDoors(wanted)
      .catch((error: unknown) => log.warn({ err: error }, "doors did not respond"));
  };
}
