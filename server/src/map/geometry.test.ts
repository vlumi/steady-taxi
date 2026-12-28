import { expect, test } from "vitest";
import { pointAlong, projectOntoSegment } from "./geometry.ts";

const flat = (x: number, y: number) => ({ x, y, z: 0 });

test("pointAlong measures by arc length, not by vertex count", () => {
  const line = [flat(0, 0), flat(1, 0), flat(10, 0)];

  expect(pointAlong(line, 0.5)).toEqual(flat(5, 0));
  expect(pointAlong(line, 0)).toEqual(flat(0, 0));
  expect(pointAlong(line, 1)).toEqual(flat(10, 0));
});

test("projectOntoSegment clamps to the segment ends", () => {
  const beyond = projectOntoSegment({ x: 15, y: 3 }, flat(0, 0), flat(10, 0));

  expect(beyond.point).toEqual(flat(10, 0));
  expect(beyond.distance).toBeCloseTo(Math.hypot(5, 3));
});

test("projectOntoSegment reports the segment's heading and interpolated height", () => {
  const projection = projectOntoSegment(
    { x: 1, y: 5 },
    { x: 0, y: 0, z: 0 },
    { x: 0, y: 10, z: 2 },
  );

  expect(projection.point).toEqual({ x: 0, y: 5, z: 1 });
  expect(projection.yaw).toBeCloseTo(Math.PI / 2);
});
