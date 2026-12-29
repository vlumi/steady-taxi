import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { readdir } from "node:fs/promises";
import { join } from "node:path";
import type { MapInfo } from "@steady-taxi/protocol";
import { kerbsideLanes } from "../game/spots.ts";
import { GENERATED_MAPS, writeGeneratedMap } from "./generate/write.ts";
import { laneGraphOf, roundTripLanes } from "./graph.ts";
import { loadMap } from "./load.ts";

/** The map fetched from Autoware's own files the first time it is wanted. */
export const SAMPLE_MAP = "sample-map-planning";
const SAMPLE_TITLE = "Autoware's sample map";
/** Fewer lanes to wait beside than this leave a shift nowhere to put its passengers. */
const FEWEST_KERBSIDE_LANES = 2;

const hasLanes = (directory: string) => existsSync(join(directory, "lanelet2_map.osm"));

/**
 * The maps to choose from: the sample, the ones this project draws, and every other
 * directory in the maps directory that holds a Lanelet2 file. Dropping an Autoware map
 * directory there is how one is added.
 */
export async function listMaps(mapsDir: string): Promise<MapInfo[]> {
  const builtIn = new Map([
    [SAMPLE_MAP, SAMPLE_TITLE],
    ...Object.entries(GENERATED_MAPS).map(([name, { title }]) => [name, title] as const),
  ]);
  const found = existsSync(mapsDir)
    ? (await readdir(mapsDir, { withFileTypes: true }))
        .filter((entry) => entry.isDirectory() && hasLanes(join(mapsDir, entry.name)))
        .map((entry) => entry.name)
    : [];
  const names = [...new Set([...builtIn.keys(), ...found])];

  return Promise.all(
    names.map(async (name) => {
      const directory = join(mapsDir, name);
      const base = { name, title: builtIn.get(name) ?? name };
      if (!hasLanes(directory)) return { ...base, present: false, problems: [] };
      return { ...base, present: true, ...(await checkMap(directory)) };
    }),
  );
}

/** What a map holds, and whatever stands in the way of playing on it. */
export async function checkMap(directory: string): Promise<Pick<MapInfo, "summary" | "problems">> {
  try {
    const { lanelets, crosswalks, trafficLights } = await loadMap(directory);
    const drivable = roundTripLanes(laneGraphOf(lanelets));
    const kerbside = kerbsideLanes(drivable).length;
    return {
      summary: {
        lanes: lanelets.length,
        junctionLanes: lanelets.filter((lanelet) => lanelet.junction).length,
        kerbsideLanes: kerbside,
        trafficLights: trafficLights.length,
        crossings: crosswalks.length,
      },
      problems:
        kerbside < FEWEST_KERBSIDE_LANES
          ? ["too few lanes that can be driven round to for passengers to wait beside"]
          : [],
    };
  } catch (error) {
    return { problems: [(error as Error).message] };
  }
}

/** Makes sure a map is in the maps directory: draws it, or fetches the sample, as its name asks. */
export async function prepareMap(name: string, mapsDir: string, fetchScript: string) {
  const directory = join(mapsDir, name);
  if (name in GENERATED_MAPS) await writeGeneratedMap(name, directory);
  else if (name === SAMPLE_MAP && !hasLanes(directory)) {
    // What the script says goes to the error stream: the output is for the map's directory.
    const fetched = spawnSync(fetchScript, {
      env: { ...process.env, MAPS_DIR: mapsDir },
      stdio: ["ignore", 2, 2],
    });
    if (fetched.status !== 0) throw new Error("the sample map could not be fetched");
  }
  if (!hasLanes(directory)) throw new Error(`there is no map at ${directory}`);
  return directory;
}
