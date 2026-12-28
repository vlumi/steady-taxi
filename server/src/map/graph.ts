import { distance, lengthOf } from "./geometry.ts";
import type { RoadLanelet } from "./lanelet2.ts";

/** Lanes join when one's centreline ends within this many metres of where another's starts. */
const JOIN_TOLERANCE = 1;

/** How lanes lead into one another. */
export type LaneGraph = {
  lanes: RoadLanelet[];
  successors: Map<number, RoadLanelet[]>;
  /** Lanes nothing leads into: where traffic enters the map. */
  entrances: RoadLanelet[];
  lengths: Map<number, number>;
};

export function laneGraphOf(lanelets: RoadLanelet[]): LaneGraph {
  const successors = new Map(
    lanelets.map((lanelet) => [
      lanelet.id,
      lanelets.filter(
        (next) =>
          next !== lanelet &&
          distance(lanelet.centerline.at(-1)!, next.centerline[0]!) <= JOIN_TOLERANCE,
      ),
    ]),
  );
  const entered = new Set([...successors.values()].flat().map((lanelet) => lanelet.id));
  return {
    lanes: lanelets,
    successors,
    entrances: lanelets.filter(
      (lanelet) => !entered.has(lanelet.id) && successors.get(lanelet.id)!.length > 0,
    ),
    lengths: new Map(lanelets.map((lanelet) => [lanelet.id, lengthOf(lanelet.centerline)])),
  };
}

/** The largest set of lanes in which every lane can be driven to from every other. */
export function roundTripLanes({ lanes, successors }: LaneGraph): RoadLanelet[] {
  const reachable = new Map(lanes.map((lane) => [lane.id, reachableFrom(lane, successors)]));
  let largest: RoadLanelet[] = [];
  const grouped = new Set<number>();
  for (const lane of lanes) {
    if (grouped.has(lane.id)) continue;
    const group = lanes.filter(
      (other) => reachable.get(lane.id)!.has(other.id) && reachable.get(other.id)!.has(lane.id),
    );
    group.forEach((member) => grouped.add(member.id));
    if (group.length > largest.length) largest = group;
  }
  return largest;
}

function reachableFrom(start: RoadLanelet, successors: LaneGraph["successors"]) {
  const reached = new Set([start.id]);
  const pending = [start];
  for (let lane = pending.pop(); lane; lane = pending.pop()) {
    for (const next of successors.get(lane.id) ?? []) {
      if (reached.has(next.id)) continue;
      reached.add(next.id);
      pending.push(next);
    }
  }
  return reached;
}
