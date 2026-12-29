import type { ShiftLevel } from "@steady-taxi/protocol";
import type { Footfall } from "../world/footfall.ts";
import type { Traffic } from "../world/traffic.ts";
import { LEVELS } from "./levels.ts";
import type { Shift } from "./shift.ts";

/** Starts a shift at a level, with the traffic and pedestrians that go with the level. */
export function shiftBeginner(shift: Shift, traffic: Traffic, footfall: Footfall) {
  return (level: ShiftLevel, now: number) => {
    traffic.level = LEVELS[level].traffic;
    footfall.level = LEVELS[level].footfall;
    shift.start(now, level);
  };
}
