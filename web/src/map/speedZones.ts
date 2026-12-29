import type { Lanelet } from "@steady-taxi/protocol";

/** A speed limit in km/h and the colour its lanes are tinted; the highest limit has none. */
export type SpeedZone = { limit: number; color: string | null };

const SLOWEST_HUE = 0;
const LEAST_SLOW_HUE = 48;

/**
 * The map's speed limits, highest first. Lanes at the highest are left as they are;
 * the others are tinted from amber for the least slow to red for the slowest.
 */
export function speedZonesOf(lanelets: Lanelet[]): SpeedZone[] {
  const limits = [...new Set(lanelets.map((lanelet) => lanelet.speedLimit))]
    .filter((limit) => Number.isFinite(limit))
    .sort((a, b) => b - a);
  const slower = limits.length - 1;
  return limits.map((limit, i) => ({
    limit,
    color:
      i === 0
        ? null
        : `hsl(${LEAST_SLOW_HUE + ((SLOWEST_HUE - LEAST_SLOW_HUE) * (i - 1)) / Math.max(1, slower - 1)} 85% 55%)`,
  }));
}
