import type { Point } from "@steady-taxi/protocol";

export type Heading = { x: number; y: number };

/** The unit vector a quarter turn to the left of a heading. */
export const leftOf = ({ x, y }: Heading): Heading => ({ x: -y, y: x });

export const along = (from: Point, heading: Heading, metres: number): Point => ({
  x: from.x + heading.x * metres,
  y: from.y + heading.y * metres,
});

/**
 * A polyline moved sideways, to the left by a positive number of metres. Given the headings
 * the line starts and ends on, its ends are moved squarely to those, so that it meets
 * exactly the lines of whatever it leads from and into.
 */
export function offset(line: Point[], metres: number, ends?: [Heading, Heading]): Point[] {
  return line.map((point, i) => {
    const [before, after] = [line[Math.max(0, i - 1)]!, line[Math.min(line.length - 1, i + 1)]!];
    const length = Math.hypot(after.x - before.x, after.y - before.y);
    const run = { x: (after.x - before.x) / length, y: (after.y - before.y) / length };
    const heading = (i === 0 ? ends?.[0] : i === line.length - 1 ? ends?.[1] : undefined) ?? run;
    return along(point, leftOf(heading), metres);
  });
}

/**
 * A smooth curve from one point and heading to another, as a polyline: a cubic Bézier
 * whose handles lie along the headings.
 */
export function curveBetween(
  from: Point,
  fromHeading: Heading,
  to: Point,
  toHeading: Heading,
  steps: number,
): Point[] {
  const reach = Math.hypot(to.x - from.x, to.y - from.y) * 0.4;
  const [a, b] = [along(from, fromHeading, reach), along(to, toHeading, -reach)];
  const inner = Array.from({ length: steps - 1 }, (_, i) => {
    const t = (i + 1) / steps;
    const u = 1 - t;
    return {
      x: u ** 3 * from.x + 3 * u * u * t * a.x + 3 * u * t * t * b.x + t ** 3 * to.x,
      y: u ** 3 * from.y + 3 * u * u * t * a.y + 3 * u * t * t * b.y + t ** 3 * to.y,
    };
  });
  return [from, ...inner, to];
}

/** Points on a circle's arc, from one angle to another in radians, both ends included. */
export function arc(centre: Point, radius: number, from: number, to: number, steps: number) {
  return Array.from({ length: steps + 1 }, (_, i) => {
    const angle = from + ((to - from) * i) / steps;
    return { x: centre.x + radius * Math.cos(angle), y: centre.y + radius * Math.sin(angle) };
  });
}

/** Points along a straight line, both ends included. */
export function straight(from: Point, to: Point, steps: number): Point[] {
  return Array.from({ length: steps + 1 }, (_, i) => ({
    x: from.x + ((to.x - from.x) * i) / steps,
    y: from.y + ((to.y - from.y) * i) / steps,
  }));
}
