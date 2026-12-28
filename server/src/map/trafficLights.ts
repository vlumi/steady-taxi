import type { Point3 } from "./geometry.ts";
import type { RoadLanelet } from "./lanelet2.ts";
import type { Relation } from "./osm.ts";

/** One signal head and the lanes it governs. Its id is what Autoware knows the signal by. */
export type TrafficLight = {
  id: number;
  stopLine: Point3[];
  /** Where the lamps hang. */
  lamp: Point3;
  laneletIds: number[];
  /** The direction, in radians, of traffic passing the stop line. */
  heading: number;
};

export function trafficLightsOf(relations: Relation[], lanelets: RoadLanelet[]): TrafficLight[] {
  const roads = new Map(lanelets.map((lanelet) => [lanelet.id, lanelet]));

  return relations.flatMap((relation) => {
    if (relation.tags.type !== "regulatory_element" || relation.tags.subtype !== "traffic_light") {
      return [];
    }
    const governed = relations
      .filter((other) => other.refers.includes(relation.id))
      .flatMap((other) => roads.get(other.id) ?? []);
    const { ref_line: stopLine, refers: lamps } = relation.lines;
    const [entry, next] = governed[0]?.centerline ?? [];
    if (!stopLine || !lamps || !entry || !next) return [];

    return {
      id: relation.id,
      stopLine,
      lamp: middleOf(lamps),
      laneletIds: governed.map((lanelet) => lanelet.id),
      heading: Math.atan2(next.y - entry.y, next.x - entry.x),
    };
  });
}

function middleOf(line: Point3[]): Point3 {
  const [first, last] = [line[0]!, line.at(-1)!];
  return { x: (first.x + last.x) / 2, y: (first.y + last.y) / 2, z: (first.z + last.z) / 2 };
}
