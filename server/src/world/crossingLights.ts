import type { Crosswalk } from "../map/crosswalks.ts";
import { lengthOf } from "../map/geometry.ts";
import type { RoadLanelet } from "../map/lanelet2.ts";
import { lightsOver } from "../map/lightsOver.ts";
import type { TrafficLight } from "../map/trafficLights.ts";
import type { MayCross } from "./footfall.ts";
import type { Signals } from "./signals.ts";
import { WALKING_SPEED } from "./world.ts";

/**
 * Pedestrians cross while the traffic driving in over their crossing has a red light that
 * will last them across, or as long as any red can be counted on. A crossing with no
 * lights is crossed at any time.
 */
export function crossingOnRed(
  crosswalks: Crosswalk[],
  lights: TrafficLight[],
  lanelets: RoadLanelet[],
  signals: Signals,
): MayCross {
  const heldBack = new Map(
    crosswalks.map((crosswalk) => [crosswalk.id, lightsOver(crosswalk, lights, lanelets)]),
  );
  return (crosswalk) => {
    const needed = Math.min(lengthOf(crosswalk.centerline) / WALKING_SPEED, signals.longestSureRed);
    return (heldBack.get(crosswalk.id) ?? []).every((id) => signals.sureRedFor(id) >= needed);
  };
}
