import type { Point } from "@steady-taxi/protocol";
import { lerp, projectOntoSegment, type Point3 } from "./geometry.ts";
import { laneletsOf } from "./lanelet2.ts";
import type { Relation } from "./osm.ts";

/** A zebra crossing: its two edges and the line a pedestrian walks, kerb to kerb. */
export type Crosswalk = { id: number; left: Point3[]; right: Point3[]; centerline: Point3[] };

export function crosswalksOf(relations: Relation[]): Crosswalk[] {
  return laneletsOf(relations, "crosswalk").map(({ id, left, right, centerline }) => ({
    id,
    left,
    right,
    centerline,
  }));
}

/** The crossing whose walking line passes within reach of the point, nearest first. */
export function crosswalkNear(crosswalks: Crosswalk[], point: Point, reach: number) {
  const distanceTo = (crosswalk: Crosswalk) =>
    Math.min(
      ...crosswalk.centerline
        .slice(1)
        .map((end, i) => projectOntoSegment(point, crosswalk.centerline[i]!, end).distance),
    );
  return crosswalks
    .map((crosswalk) => ({ crosswalk, distance: distanceTo(crosswalk) }))
    .filter((candidate) => candidate.distance <= reach)
    .sort((a, b) => a.distance - b.distance)[0]?.crosswalk;
}

/** The walk across, begun and ended a little way back from the kerbs. */
export function walkAcross(crosswalk: Crosswalk, setBack: number): [Point3, Point3] {
  const [start, end] = [crosswalk.centerline[0]!, crosswalk.centerline.at(-1)!];
  const beyond = setBack / Math.hypot(end.x - start.x, end.y - start.y);
  return [lerp(start, end, -beyond), lerp(start, end, 1 + beyond)];
}
