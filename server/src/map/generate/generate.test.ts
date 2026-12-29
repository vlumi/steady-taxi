import { expect, test } from "vitest";
import { distance } from "../geometry.ts";
import { laneGraphOf, roundTripLanes } from "../graph.ts";
import { roadLaneletsOf } from "../lanelet2.ts";
import { readRelations } from "../osm.ts";
import type { Projector } from "../projection.ts";
import type { MapDraft } from "./draft.ts";
import { DEFAULT_GRID, gridCity } from "./grid.ts";
import { DEFAULT_LOOP, loopTrack } from "./loop.ts";

// A flat earth of 100 km to the degree, so that what is drawn is read back as drawn.
const METRES_PER_DEGREE = 100_000;
const project: Projector = (latitude, longitude) => ({
  x: longitude * METRES_PER_DEGREE,
  y: latitude * METRES_PER_DEGREE,
});
const read = (draft: MapDraft) => {
  const xml = draft.xml((x, y) => ({
    latitude: y / METRES_PER_DEGREE,
    longitude: x / METRES_PER_DEGREE,
  }));
  return { xml, lanes: roadLaneletsOf(readRelations(xml, project)) };
};

test("every lane of the loop leads into the next of its own ring, all the way round", () => {
  const { lanes } = read(loopTrack());
  const graph = laneGraphOf(lanes);

  expect(lanes).toHaveLength(16);
  expect(lanes.every((lane) => graph.successors.get(lane.id)!.length === 1)).toBe(true);
  expect(roundTripLanes(graph)).toHaveLength(8);
});

test("the loop is as long as two straights and a full circle", () => {
  const { lanes } = read(loopTrack({ ...DEFAULT_LOOP, lanes: 1 }));
  const total = [...laneGraphOf(lanes).lengths.values()].reduce((sum, length) => sum + length, 0);

  expect(total).toBeCloseTo(2 * 240 + 2 * Math.PI * 45, -1);
});

test("lanes side by side on the loop share the dashed line between them", () => {
  const { xml } = read(loopTrack());

  expect(xml.match(/<tag k='subtype' v='dashed' \/>/g)).toHaveLength(8);
  expect(xml.match(/<tag k='lane_change' v='yes' \/>/g)).toHaveLength(8);
});

test("every lane of the grid can be driven to from every other", () => {
  const { lanes } = read(gridCity());
  const graph = laneGraphOf(lanes);

  expect(roundTripLanes(graph)).toHaveLength(lanes.length);
  expect(graph.entrances).toEqual([]);
});

test("the grid has a lane each way on every road and every turn at every junction", () => {
  const { lanes } = read(gridCity({ ...DEFAULT_GRID, columns: 3, rows: 3 }));
  const roads = lanes.filter((lane) => !lane.junction);
  const turns = lanes.filter((lane) => lane.junction);

  // 12 roads; 4 corners of 2 bends each count as road, as do the 24 road lanes.
  expect(roads).toHaveLength(24 + 8);
  // 4 T-junctions of 6 ways through and one crossroads of 12.
  expect(turns).toHaveLength(4 * 6 + 12);
  expect(turns.filter((lane) => lane.turn === "left")).toHaveLength(4 * 2 + 4);
});

test("on the left the lane lies to the left of the road's middle, and on the right to the right", () => {
  const eastbound = (drivesOn: "left" | "right") =>
    read(gridCity({ ...DEFAULT_GRID, drivesOn })).lanes.find(
      ({ centerline }) => centerline[0]!.x < centerline.at(-1)!.x && Math.abs(centerline[0]!.y) < 5,
    );

  expect(eastbound("left")?.centerline[0]?.y).toBeCloseTo(1.7);
  expect(eastbound("right")?.centerline[0]?.y).toBeCloseTo(-1.7);
});

test("a lane's edges end exactly where the edges of the lanes it leads into begin", () => {
  for (const draft of [gridCity(), loopTrack()]) {
    const { lanes } = read(draft);
    const graph = laneGraphOf(lanes);
    for (const lane of lanes) {
      for (const next of graph.successors.get(lane.id)!) {
        expect(distance(lane.left.at(-1)!, next.left[0]!)).toBeLessThan(1e-4);
        expect(distance(lane.right.at(-1)!, next.right[0]!)).toBeLessThan(1e-4);
      }
    }
  }
});

test("lanes that follow one another share the two nodes where they meet, in the file itself", () => {
  const { xml, lanes } = read(gridCity());
  const ways = new Map(
    [...xml.matchAll(/<way id='(\d+)'[^]*?<\/way>/g)].map(([way, id]) => [
      id!,
      [...way.matchAll(/<nd ref='(\d+)'/g)].map(([, ref]) => ref!),
    ]),
  );
  const nodesOf = new Map(
    [...xml.matchAll(/<relation id='(\d+)'[^]*?<\/relation>/g)].map(([relation, id]) => [
      Number(id),
      new Set(
        [...relation.matchAll(/type='way' ref='(\d+)'/g)].flatMap(([, ref]) => ways.get(ref!)!),
      ),
    ]),
  );
  const graph = laneGraphOf(lanes);

  for (const lane of lanes) {
    for (const next of graph.successors.get(lane.id)!) {
      const shared = [...nodesOf.get(lane.id)!].filter((node) => nodesOf.get(next.id)!.has(node));
      expect(shared.length).toBeGreaterThanOrEqual(2);
    }
  }
});
