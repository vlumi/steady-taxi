import type { Point3 } from "./geometry.ts";
import type { Relation } from "./osm.ts";

/** A line the map's stop sign makes every car stop at, and where the sign stands. */
export type StopLine = { id: number; line: Point3[]; sign: Point3 };

export function stopLinesOf(relations: Relation[]): StopLine[] {
  return relations.flatMap((relation) => {
    const { ref_line: line, refers: sign } = relation.lines;
    const isStopSign =
      relation.tags.type === "regulatory_element" &&
      relation.tags.subtype === "traffic_sign" &&
      relation.lineSubtypes.refers === "stop_sign";
    if (!isStopSign || !line || line.length < 2 || !sign?.[0]) return [];
    return { id: relation.id, line, sign: middleOf(sign) };
  });
}

function middleOf(line: Point3[]): Point3 {
  const [first, last] = [line[0]!, line.at(-1)!];
  return { x: (first.x + last.x) / 2, y: (first.y + last.y) / 2, z: (first.z + last.z) / 2 };
}
