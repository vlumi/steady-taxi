import type { Point } from "@steady-taxi/protocol";
import { locateOn, poseAlong } from "./geometry.ts";
import type { LaneGraph } from "./graph.ts";

/** A place on the road; with a heading, the lane it is on is one that runs that way. */
export type RoadPosition = Point & { yaw?: number };

type LanePosition = { laneId: number; along: number };

/**
 * Metres of driving from one place to another, following the lanes in their
 * direction of travel; Infinity when there is no way.
 */
export function drivingDistance(graph: LaneGraph, from: RoadPosition, to: RoadPosition) {
  const [start, goal] = [laneAt(graph, from), laneAt(graph, to)];
  if (!start || !goal) return Infinity;
  if (start.laneId === goal.laneId && goal.along >= start.along) return goal.along - start.along;

  const toLaneStart = new Map<number, number>();
  const pending = [{ laneId: start.laneId, travelled: -start.along }];
  for (let here = pending.shift(); here; here = pending.shift()) {
    const atEnd = here.travelled + graph.lengths.get(here.laneId)!;
    for (const next of graph.successors.get(here.laneId) ?? []) {
      if (atEnd >= (toLaneStart.get(next.id) ?? Infinity)) continue;
      toLaneStart.set(next.id, atEnd);
      pending.push({ laneId: next.id, travelled: atEnd });
    }
  }
  return (toLaneStart.get(goal.laneId) ?? Infinity) + goal.along;
}

function laneAt(graph: LaneGraph, { yaw, ...point }: RoadPosition): LanePosition | undefined {
  let nearest: (LanePosition & { aside: number }) | undefined;
  for (const lane of graph.lanes) {
    const { along, aside } = locateOn(lane.centerline, point);
    if (nearest && aside >= nearest.aside) continue;
    if (yaw !== undefined && Math.cos(poseAlong(lane.centerline, along).yaw - yaw) <= 0) continue;
    nearest = { laneId: lane.id, along, aside };
  }
  return nearest;
}
