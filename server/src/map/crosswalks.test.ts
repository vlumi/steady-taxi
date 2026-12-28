import { expect, test } from "vitest";
import { crosswalkNear, walkAcross, type Crosswalk } from "./crosswalks.ts";

const flat = (x: number, y: number) => ({ x, y, z: 0 });

const crossing = (id: number, x: number): Crosswalk => ({
  id,
  left: [flat(x - 1, 0), flat(x - 1, 8)],
  right: [flat(x + 1, 0), flat(x + 1, 8)],
  centerline: [flat(x, 0), flat(x, 8)],
});

const crossings = [crossing(1, 0), crossing(2, 5)];

test("finds the crossing whose walking line is nearest the point", () => {
  expect(crosswalkNear(crossings, { x: 3.5, y: 4 }, 3)?.id).toBe(2);
});

test("finds no crossing beyond reach", () => {
  expect(crosswalkNear(crossings, { x: 20, y: 4 }, 3)).toBeUndefined();
});

test("a walk across starts and ends set back from the kerbs", () => {
  expect(walkAcross(crossing(1, 0), 2)).toEqual([flat(0, -2), flat(0, 10)]);
});
