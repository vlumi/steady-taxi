import { expect, test } from "vitest";
import {
  insidePolygon,
  linesCross,
  locateOn,
  pointAlong,
  poseAlong,
  projectOntoSegment,
} from "./geometry.ts";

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

const corner = [flat(0, 0), flat(10, 0), flat(10, 10)];

test("poseAlong measures in metres and faces along the segment it is on", () => {
  expect(poseAlong(corner, 4)).toEqual({ x: 4, y: 0, z: 0, yaw: 0 });
  expect(poseAlong(corner, 15)).toEqual({ x: 10, y: 5, z: 0, yaw: Math.PI / 2 });
});

test("poseAlong stops at the line's end", () => {
  expect(poseAlong(corner, 99)).toMatchObject({ x: 10, y: 10 });
});

test("locateOn gives the distance along the line and off to its side", () => {
  expect(locateOn(corner, { x: 12, y: 6 })).toEqual({ along: 16, aside: 2 });
});

test("tells whether a point is inside a polygon", () => {
  const square = [
    { x: 0, y: 0 },
    { x: 4, y: 0 },
    { x: 4, y: 4 },
    { x: 0, y: 4 },
  ];

  expect(insidePolygon({ x: 1, y: 3 }, square)).toBe(true);
  expect(insidePolygon({ x: 5, y: 3 }, square)).toBe(false);
});

test("lines cross where any of their segments do, and not where they only meet or run apart", () => {
  const eastward = [flat(0, 0), flat(5, 0), flat(10, 0)];

  expect(linesCross(eastward, [flat(7, -3), flat(7, 3)])).toBe(true);
  expect(linesCross(eastward, [flat(7, 1), flat(7, 3)])).toBe(false);
  expect(linesCross(eastward, [flat(10, 0), flat(10, 5)])).toBe(false);
  expect(linesCross(eastward, [flat(0, 2), flat(10, 2)])).toBe(false);
});
