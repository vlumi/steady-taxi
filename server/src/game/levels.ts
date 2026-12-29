import type { FootfallLevel, ShiftLevel, TrafficLevel } from "@steady-taxi/protocol";
import { DEFAULT_RULES, type ShiftRules } from "./shift.ts";

/** A shift's rules and the world it is driven in. */
export type Level = { rules: ShiftRules; traffic: TrafficLevel; footfall: FootfallLevel };

export const LEVELS: Record<ShiftLevel, Level> = {
  quiet: {
    rules: { ...DEFAULT_RULES, minutes: 5, patience: 60, maxWaiting: 2, spawnEvery: [30, 60] },
    traffic: "none",
    footfall: "none",
  },
  busy: { rules: DEFAULT_RULES, traffic: "light", footfall: "some" },
  rush: {
    rules: { ...DEFAULT_RULES, minutes: 10, patience: 30, maxWaiting: 5, spawnEvery: [8, 20] },
    traffic: "heavy",
    footfall: "many",
  },
};

export const LEVEL_RULES: Record<ShiftLevel, ShiftRules> = {
  quiet: LEVELS.quiet.rules,
  busy: LEVELS.busy.rules,
  rush: LEVELS.rush.rules,
};
