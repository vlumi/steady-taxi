import type { Point } from "@steady-taxi/protocol";
import { locateOn, poseAlong } from "./geometry.ts";
import type { RoadLanelet } from "./lanelet2.ts";

/** A place on the road; with a heading, the lane it is on is one that runs that way. */
export type RoadPosition = Point & { yaw?: number };

export type LanePosition = { laneId: number; along: number };

/** The nearest of the lanes to a place, and how many metres along it the place is. */
export function laneAt(
  lanes: RoadLanelet[],
  { yaw, ...point }: RoadPosition,
): LanePosition | undefined {
  let nearest: (LanePosition & { aside: number }) | undefined;
  for (const lane of lanes) {
    const { along, aside } = locateOn(lane.centerline, point);
    if (nearest && aside >= nearest.aside) continue;
    if (yaw !== undefined && Math.cos(poseAlong(lane.centerline, along).yaw - yaw) <= 0) continue;
    nearest = { laneId: lane.id, along, aside };
  }
  return nearest;
}
