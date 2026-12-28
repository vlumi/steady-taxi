import { expect, test } from "vitest";
import type { Crosswalk } from "./crosswalks.ts";
import { junctionCrosswalks } from "./junctionCrosswalks.ts";
import type { RoadLanelet } from "./lanelet2.ts";

const WIDTH = 3;

/** A lane along x from one end to the other, WIDTH wide, with its right edge at y. */
const lane = (id: number, from: number, to: number, y: number, junction = false): RoadLanelet => {
  const eastbound = to > from;
  const [left, right] = eastbound ? [y + WIDTH, y] : [y, y + WIDTH];
  const line = (edge: number) => [
    { x: from, y: edge, z: 5 },
    { x: to, y: edge, z: 5 },
  ];
  return {
    id,
    left: line(left),
    right: line(right),
    centerline: line(y + WIDTH / 2),
    speedLimit: 10,
    turn: "straight",
    junction,
  };
};

// A two-way road from the west meets a junction at x = 0.
const eastbound = lane(1, -50, 0, 0);
const westbound = lane(2, 0, -50, WIDTH);
const through = [lane(3, 0, 20, 0, true), lane(4, 20, 0, WIDTH, true)];
const road = [eastbound, westbound, ...through];

test("an arm gets one crossing over all its lanes, just inside the junction", () => {
  const [crossing, ...others] = junctionCrosswalks(road, [], 100);

  expect(others).toEqual([]);
  expect(crossing).toMatchObject({
    id: 100,
    left: [
      { x: 0.5, y: 0, z: 5 },
      { x: 0.5, y: 6, z: 5 },
    ],
    right: [
      { x: 3.5, y: 0, z: 5 },
      { x: 3.5, y: 6, z: 5 },
    ],
    centerline: [
      { x: 2, y: 0, z: 5 },
      { x: 2, y: 6, z: 5 },
    ],
  });
});

test("crossings take ids a run apart, leaving room for their ways and nodes", () => {
  const eastArm = [lane(5, 20, 70, 0), lane(6, 70, 20, WIDTH)];

  const ids = junctionCrosswalks([...road, ...eastArm], [], 100).map((crossing) => crossing.id);

  expect(ids).toEqual([100, 107]);
});

test("an arm that already has a crossing gets no other", () => {
  const flat = (x: number, y: number) => ({ x, y, z: 5 });
  const painted: Crosswalk = {
    id: 9,
    left: [flat(1, 0), flat(1, 6)],
    right: [flat(4, 0), flat(4, 6)],
    centerline: [flat(2.5, 0), flat(2.5, 6)],
  };

  expect(junctionCrosswalks(road, [painted], 100)).toEqual([]);
});

test("a lane split beside one that runs on gets no crossing over half the road", () => {
  const unbroken = lane(2, 20, -50, WIDTH);

  expect(junctionCrosswalks([eastbound, unbroken, through[0]!], [], 100)).toEqual([]);
});

test("lanes away from any junction get no crossing", () => {
  expect(junctionCrosswalks([eastbound, westbound], [], 100)).toEqual([]);
});
