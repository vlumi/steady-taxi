import { distance, pointAlong, type Point3 } from "./geometry.ts";
import type { Relation } from "./osm.ts";

export type RoadLanelet = {
  id: number;
  left: Point3[];
  right: Point3[];
  centerline: Point3[];
  /** Metres per second. */
  speedLimit: number;
  turn: "left" | "right" | "straight";
  /** Whether the lane crosses a junction, where Lanelet2 tags the way it turns. */
  junction: boolean;
};

const KMH_PER_MS = 3.6;
const UNTAGGED_SPEED_LIMIT_KMH = 30;

/** The lanelets of one subtype, with both bounds running in the direction of travel. */
export function laneletsOf(relations: Relation[], subtype: string) {
  return relations.flatMap((relation) => {
    const { left, right } = relation.lines;
    if (relation.tags.type !== "lanelet" || relation.tags.subtype !== subtype) return [];
    if (!left || !right || left.length < 2 || right.length < 2) return [];
    const bounds = alongTravel(left, right);
    return {
      id: relation.id,
      tags: relation.tags,
      ...bounds,
      centerline: centerlineOf(bounds.left, bounds.right),
    };
  });
}

export function roadLaneletsOf(relations: Relation[]): RoadLanelet[] {
  return laneletsOf(relations, "road").map(({ tags, ...lanelet }) => ({
    ...lanelet,
    speedLimit: Number(tags.speed_limit ?? UNTAGGED_SPEED_LIMIT_KMH) / KMH_PER_MS,
    turn:
      tags.turn_direction === "left" || tags.turn_direction === "right"
        ? tags.turn_direction
        : "straight",
    junction: tags.turn_direction !== undefined,
  }));
}

/**
 * Lanelet2 lets a bound be stored in either direction. Travel is the direction
 * that keeps the left bound on the left, so both are returned running that way.
 */
function alongTravel(left: Point3[], right: Point3[]) {
  const [leftStart, leftEnd] = [left[0]!, left.at(-1)!];
  const [rightStart, rightEnd] = [right[0]!, right.at(-1)!];
  const opposed =
    distance(leftStart, rightStart) + distance(leftEnd, rightEnd) >
    distance(leftStart, rightEnd) + distance(leftEnd, rightStart);
  const rightBesideLeftStart = opposed ? rightEnd : rightStart;

  const leftIsOnTheLeft =
    (leftEnd.x - leftStart.x) * (leftStart.y - rightBesideLeftStart.y) -
      (leftEnd.y - leftStart.y) * (leftStart.x - rightBesideLeftStart.x) >
    0;
  return {
    left: leftIsOnTheLeft ? left : left.toReversed(),
    right: leftIsOnTheLeft !== opposed ? right : right.toReversed(),
  };
}

function centerlineOf(left: Point3[], right: Point3[]): Point3[] {
  const steps = Math.max(left.length, right.length) - 1;
  return Array.from({ length: steps + 1 }, (_, i) => {
    const l = pointAlong(left, i / steps);
    const r = pointAlong(right, i / steps);
    return { x: (l.x + r.x) / 2, y: (l.y + r.y) / 2, z: (l.z + r.z) / 2 };
  });
}
