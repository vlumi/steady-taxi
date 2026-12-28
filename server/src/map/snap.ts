import type { Point, Pose } from "@steady-taxi/protocol";
import { projectOntoSegment } from "./geometry.ts";
import type { RoadLanelet } from "./lanelet2.ts";

export type LanePose = { pose: Pose; laneletId: number; distance: number };

/**
 * For each lane within reach of the target, the nearest point on its centreline
 * facing the lane's direction of travel; nearest lane first.
 */
export function lanePosesNear(lanelets: RoadLanelet[], target: Point, reach: number): LanePose[] {
  return lanelets
    .flatMap((lanelet) => nearestOn(lanelet, target) ?? [])
    .filter((lanePose) => lanePose.distance <= reach)
    .sort((a, b) => a.distance - b.distance);
}

function nearestOn(lanelet: RoadLanelet, target: Point): LanePose | undefined {
  let best: LanePose | undefined;
  for (let i = 1; i < lanelet.centerline.length; i++) {
    const hit = projectOntoSegment(target, lanelet.centerline[i - 1]!, lanelet.centerline[i]!);
    if (!best || hit.distance < best.distance) {
      best = {
        pose: { ...hit.point, yaw: hit.yaw },
        laneletId: lanelet.id,
        distance: hit.distance,
      };
    }
  }
  return best;
}
