import { expect, test } from "vitest";
import { mgrsProjector, unprojectorNear } from "./projection.ts";

test("projects into the MGRS square the map's own mgrs_code names", () => {
  const project = mgrsProjector("54SVE");

  const { x, y } = project(35.90204788913, 139.93223216702);

  // The node is tagged mgrs_code 54SVE036736: the 100 m cell at x 3600, y 73600.
  expect(Math.floor(x / 100)).toBe(36);
  expect(Math.floor(y / 100)).toBe(736);
});

test("rejects a grid without a UTM zone", () => {
  expect(() => mgrsProjector("SVE")).toThrow("not an MGRS grid");
});

test("unprojects a point back to the coordinate it was projected from", () => {
  const project = mgrsProjector("54SVE");
  const unproject = unprojectorNear(project, { latitude: 35.9, longitude: 139.93 });
  const { x, y } = project(35.90204788913, 139.93223216702);

  const { latitude, longitude } = unproject(x + 250, y - 400);

  const back = project(latitude, longitude);
  expect(back.x).toBeCloseTo(x + 250, 4);
  expect(back.y).toBeCloseTo(y - 400, 4);
});
