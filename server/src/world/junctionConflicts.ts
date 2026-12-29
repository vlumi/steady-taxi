import { distance, linesCross } from "../map/geometry.ts";
import type { RoadLanelet } from "../map/lanelet2.ts";

/** Lanes starting or ending within this many metres of each other start or end together. */
const TOGETHER = 1;

/**
 * For every lane through a junction, the lanes whose traffic it cannot share the junction
 * with: those that cross it or run into the same way out, having come from another way in.
 * A lane that leads into another is no conflict of it.
 */
export function junctionConflicts(lanes: RoadLanelet[]): Map<number, Set<number>> {
  const through = lanes.filter((lane) => lane.junction);
  const start = (lane: RoadLanelet) => lane.centerline[0]!;
  const end = (lane: RoadLanelet) => lane.centerline.at(-1)!;

  return new Map(
    through.map((lane) => [
      lane.id,
      new Set(
        through
          .filter(
            (other) =>
              other !== lane &&
              distance(start(lane), start(other)) > TOGETHER &&
              distance(end(lane), start(other)) > TOGETHER &&
              distance(start(lane), end(other)) > TOGETHER &&
              (distance(end(lane), end(other)) <= TOGETHER ||
                linesCross(lane.centerline, other.centerline)),
          )
          .map((other) => other.id),
      ),
    ]),
  );
}
