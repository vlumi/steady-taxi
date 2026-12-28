import { expect, test } from "vitest";
import { roadLaneletsOf } from "./lanelet2.ts";
import { readRelations } from "./osm.ts";
import type { Projector } from "./projection.ts";

const degreesAsMetres: Projector = (latitude, longitude) => ({ x: longitude, y: latitude });
const parseRoadLanelets = (xml: string, project: Projector) =>
  roadLaneletsOf(readRelations(xml, project));

const node = (id: number, x: number, y: number, ele = 0) =>
  `<node id="${id}" lat="${y}" lon="${x}"><tag k="ele" v="${ele}"/></node>`;
const way = (id: number, ...refs: number[]) =>
  `<way id="${id}">${refs.map((ref) => `<nd ref="${ref}"/>`).join("")}</way>`;
const lanelet = (id: number, left: number, right: number, subtype = "road", tags = "") =>
  `<relation id="${id}">${tags}
     <member type="way" role="left" ref="${left}"/>
     <member type="way" role="right" ref="${right}"/>
     <tag k="type" v="lanelet"/><tag k="subtype" v="${subtype}"/>
   </relation>`;

const xml = `<osm>
  ${node(1, 0, 2, 10)}${node(2, 10, 2, 10)}
  ${node(3, 0, 0, 12)}${node(4, 5, 0, 12)}${node(5, 10, 0, 12)}
  ${way(10, 1, 2)}${way(11, 3, 4, 5)}
  ${lanelet(100, 10, 11)}
  ${lanelet(101, 10, 11, "crosswalk")}
</osm>`;

test("reads road lanelets with their bounds in map coordinates", () => {
  const lanelets = parseRoadLanelets(xml, degreesAsMetres);

  expect(lanelets.map((l) => l.id)).toEqual([100]);
  expect(lanelets[0]?.left).toEqual([
    { x: 0, y: 2, z: 10 },
    { x: 10, y: 2, z: 10 },
  ]);
});

test("builds the centreline midway between bounds of different point counts", () => {
  const [road] = parseRoadLanelets(xml, degreesAsMetres);

  expect(road?.centerline).toEqual([
    { x: 0, y: 1, z: 11 },
    { x: 5, y: 1, z: 11 },
    { x: 10, y: 1, z: 11 },
  ]);
});

test("skips a lanelet whose bound is missing", () => {
  const broken = `<osm>${node(1, 0, 0)}${node(2, 1, 0)}${way(10, 1, 2)}${lanelet(100, 10, 99)}</osm>`;

  expect(parseRoadLanelets(broken, degreesAsMetres)).toEqual([]);
});

test("a bound stored against the direction of travel is turned round", () => {
  const rightReversed = `<osm>
    ${node(1, 0, 2)}${node(2, 10, 2)}${node(3, 0, 0)}${node(4, 10, 0)}
    ${way(10, 1, 2)}${way(11, 4, 3)}
    ${lanelet(100, 10, 11)}
  </osm>`;

  const [road] = parseRoadLanelets(rightReversed, degreesAsMetres);

  expect(road?.right.map((p) => p.x)).toEqual([0, 10]);
  expect(road?.centerline.map((p) => [p.x, p.y])).toEqual([
    [0, 1],
    [10, 1],
  ]);
});

test("travel keeps the left bound on the left even when it is the one stored backwards", () => {
  const leftReversed = `<osm>
    ${node(1, 0, 2)}${node(2, 10, 2)}${node(3, 0, 0)}${node(4, 10, 0)}
    ${way(10, 2, 1)}${way(11, 3, 4)}
    ${lanelet(100, 10, 11)}
  </osm>`;

  const [road] = parseRoadLanelets(leftReversed, degreesAsMetres);

  expect(road?.left.map((p) => p.x)).toEqual([0, 10]);
  expect(road?.centerline.map((p) => p.x)).toEqual([0, 10]);
});

test("reads the speed limit in metres per second and the turn direction", () => {
  const tagged = `<osm>
    ${node(1, 0, 2)}${node(2, 10, 2)}${node(3, 0, 0)}${node(4, 10, 0)}
    ${way(10, 1, 2)}${way(11, 3, 4)}
    ${lanelet(100, 10, 11, "road", '<tag k="speed_limit" v="18"/><tag k="turn_direction" v="left"/>')}
    ${lanelet(101, 10, 11)}
  </osm>`;

  const [slowTurn, untagged] = parseRoadLanelets(tagged, degreesAsMetres);

  expect(slowTurn).toMatchObject({ speedLimit: 5, turn: "left", junction: true });
  expect(untagged?.turn).toBe("straight");
  expect(untagged?.speedLimit).toBeCloseTo(30 / 3.6);
});
