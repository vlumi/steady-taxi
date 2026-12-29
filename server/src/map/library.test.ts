import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { listMaps, prepareMap, SAMPLE_MAP } from "./library.ts";

const mapsDir = () => mkdtempSync(join(tmpdir(), "steady-taxi-maps-"));
const NO_FETCHING = "false";

test("the built-in maps are listed before any is there", async () => {
  const maps = await listMaps(mapsDir());

  expect(maps.map((map) => map.name)).toEqual([
    SAMPLE_MAP,
    "grid-city",
    "grid-city-right",
    "loop-track",
  ]);
  expect(maps.every((map) => !map.present && map.problems.length === 0)).toBe(true);
});

test("a map that is drawn is written when prepared, and then listed with what it holds", async () => {
  const directory = mapsDir();

  await prepareMap("grid-city", directory, NO_FETCHING);
  const grid = (await listMaps(directory)).find((map) => map.name === "grid-city");

  expect(grid).toMatchObject({
    present: true,
    title: "Grid city: twelve junctions, driving on the left",
    summary: { lanes: 102, junctionLanes: 60, kerbsideLanes: 34, trafficLights: 0, crossings: 26 },
    problems: [],
  });
});

test("a directory dropped in is listed under its own name, with what is wrong with it", async () => {
  const directory = mapsDir();
  mkdirSync(join(directory, "my-town"));
  writeFileSync(join(directory, "my-town", "lanelet2_map.osm"), "<osm></osm>");
  writeFileSync(join(directory, "my-town", "map_projector_info.yaml"), "projector_type: Local\n");
  mkdirSync(join(directory, "notes"));

  const maps = await listMaps(directory);

  expect(maps.map((map) => map.name)).toContain("my-town");
  expect(maps.map((map) => map.name)).not.toContain("notes");
  expect(maps.find((map) => map.name === "my-town")).toMatchObject({
    present: true,
    title: "my-town",
    problems: ["unsupported map projector: Local"],
  });
});

test("a map with nowhere for passengers to wait says so", async () => {
  const directory = mapsDir();
  mkdirSync(join(directory, "empty"));
  writeFileSync(join(directory, "empty", "lanelet2_map.osm"), "<osm></osm>");
  writeFileSync(
    join(directory, "empty", "map_projector_info.yaml"),
    "projector_type: MGRS\nmgrs_grid: 54SVE\n",
  );

  const [empty] = (await listMaps(directory)).filter((map) => map.name === "empty");

  expect(empty?.problems).toEqual([
    "too few lanes that can be driven round to for passengers to wait beside",
  ]);
});

test("a map that is neither drawn nor there cannot be prepared", async () => {
  await expect(prepareMap("nowhere", mapsDir(), NO_FETCHING)).rejects.toThrow("there is no map at");
  await expect(prepareMap(SAMPLE_MAP, mapsDir(), NO_FETCHING)).rejects.toThrow(
    "the sample map could not be fetched",
  );
});
