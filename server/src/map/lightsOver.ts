import type { Crosswalk } from "./crosswalks.ts";
import { projectOntoSegment } from "./geometry.ts";
import type { RoadLanelet } from "./lanelet2.ts";
import type { TrafficLight } from "./trafficLights.ts";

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
