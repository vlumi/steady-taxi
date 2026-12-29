import type { Crosswalk } from "../map/crosswalks.ts";
import { lengthOf, projectOntoSegment } from "../map/geometry.ts";
import type { RoadLanelet } from "../map/lanelet2.ts";
import type { TrafficLight } from "../map/trafficLights.ts";
import type { MayCross } from "./footfall.ts";
import type { Signals } from "./signals.ts";
import { WALKING_SPEED } from "./world.ts";

/** A lane starting within this many metres of a crossing's walking line drives in over it. */
const REACH = 6;

/**
 * The lights that hold back the traffic driving into a junction over a crossing:
 * those with a lane that starts at the crossing.
 */
export function lightsOver(crosswalk: Crosswalk, lights: TrafficLight[], lanelets: RoadLanelet[]) {
  const [from, to] = [crosswalk.centerline[0]!, crosswalk.centerline.at(-1)!];
  const startsHere = new Set(
    lanelets
      .filter((lane) => projectOntoSegment(lane.centerline[0]!, from, to).distance <= REACH)
      .map((lane) => lane.id),
  );
  return lights
    .filter((light) => light.laneletIds.some((id) => startsHere.has(id)))
    .map((light) => light.id);
}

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
