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
