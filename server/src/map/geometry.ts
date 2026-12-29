import type { Point } from "@steady-taxi/protocol";

export type Point3 = Point & { z: number };

export function distance(a: Point, b: Point) {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

export function lerp(a: Point3, b: Point3, t: number): Point3 {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t };
}

/** The point a given fraction (0..1) of the way along a polyline, by arc length. */
export function pointAlong(line: Point3[], fraction: number): Point3 {
  const first = line[0];
  if (!first) throw new Error("empty polyline");
  const lengths = line.slice(1).map((point, i) => distance(line[i]!, point));
  let remaining = fraction * lengths.reduce((sum, length) => sum + length, 0);
  for (const [i, length] of lengths.entries()) {
    if (remaining <= length && length > 0) return lerp(line[i]!, line[i + 1]!, remaining / length);
    remaining -= length;
  }
  return line.at(-1)!;
}

export type Projection = { point: Point3; distance: number; yaw: number };

/** The closest point on a segment, with the segment's heading. */
export function projectOntoSegment(target: Point, a: Point3, b: Point3): Projection {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lengthSquared = dx * dx + dy * dy;
  const t =
    lengthSquared === 0
      ? 0
      : Math.min(1, Math.max(0, ((target.x - a.x) * dx + (target.y - a.y) * dy) / lengthSquared));
  const point = lerp(a, b, t);
  return { point, distance: distance(target, point), yaw: Math.atan2(dy, dx) };
}

export function lengthOf(line: Point[]) {
  return line.slice(1).reduce((sum, point, i) => sum + distance(line[i]!, point), 0);
}

/** The point a given number of metres along a polyline, and the heading there. */
export function poseAlong(line: Point3[], metres: number): Point3 & { yaw: number } {
  let remaining = Math.max(0, metres);
  for (let i = 1; i < line.length; i++) {
    const [from, to] = [line[i - 1]!, line[i]!];
    const length = distance(from, to);
    if (remaining <= length || i === line.length - 1) {
      const along = length === 0 ? 0 : Math.min(1, remaining / length);
      return { ...lerp(from, to, along), yaw: Math.atan2(to.y - from.y, to.x - from.x) };
    }
    remaining -= length;
  }
  throw new Error("a polyline needs two points");
}

/** How far along a polyline the point nearest a target lies, and how far off to the side it is. */
export function locateOn(line: Point3[], target: Point) {
  let best = { along: 0, aside: Infinity };
  let travelled = 0;
  for (let i = 1; i < line.length; i++) {
    const [from, to] = [line[i - 1]!, line[i]!];
    const hit = projectOntoSegment(target, from, to);
    if (hit.distance < best.aside) {
      best = { along: travelled + distance(from, hit.point), aside: hit.distance };
    }
    travelled += distance(from, to);
  }
  return best;
}

/** Whether a point lies inside a polygon given by its corners in order. */
export function insidePolygon({ x, y }: Point, polygon: Point[]) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [a, b] = [polygon[i]!, polygon[j]!];
    if (a.y > y !== b.y > y && x < a.x + ((y - a.y) / (b.y - a.y)) * (b.x - a.x)) inside = !inside;
  }
  return inside;
}

/** Whether two polylines cross one another anywhere. */
export function linesCross(a: Point[], b: Point[]) {
  const side = (p: Point, q: Point, r: Point) =>
    (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  const segmentsCross = (p1: Point, p2: Point, q1: Point, q2: Point) =>
    side(p1, p2, q1) * side(p1, p2, q2) < 0 && side(q1, q2, p1) * side(q1, q2, p2) < 0;
  return a
    .slice(1)
    .some((end, i) => b.slice(1).some((other, j) => segmentsCross(a[i]!, end, b[j]!, other)));
}
