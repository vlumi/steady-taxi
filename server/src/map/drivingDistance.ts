import type { LaneGraph } from "./graph.ts";
import { laneAt, type RoadPosition } from "./roadPosition.ts";

/**
 * Metres of driving from one place to another, following the lanes in their
 * direction of travel; Infinity when there is no way.
 */
export function drivingDistance(graph: LaneGraph, from: RoadPosition, to: RoadPosition) {
  const [start, goal] = [laneAt(graph.lanes, from), laneAt(graph.lanes, to)];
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
