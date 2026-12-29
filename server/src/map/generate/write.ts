import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { mgrsProjector, unprojectorNear } from "../projection.ts";
import type { MapDraft } from "./draft.ts";
import { DEFAULT_GRID, gridCity } from "./grid.ts";
import { loopTrack } from "./loop.ts";

/** The maps this project can draw for itself, by the name of the directory each is written to. */
export const GENERATED_MAPS: Record<string, { title: string; draw: () => MapDraft }> = {
  "grid-city": { title: "Grid city: twelve junctions, driving on the left", draw: gridCity },
  "grid-city-right": {
    title: "Grid city: twelve junctions, driving on the right",
    draw: () => gridCity({ ...DEFAULT_GRID, drivesOn: "right" }),
  },
  "loop-track": { title: "Loop track: two lanes, one way round", draw: loopTrack },
};

/** Where on the earth a drawn map's origin is put. It is nowhere in particular: only the grid square matters. */
const MGRS_GRID = "54SVE";
const ORIGIN = { latitude: 35.85, longitude: 140.3 };

/** Writes a drawn map as an Autoware map directory: the lanes and how they are projected. */
export async function writeGeneratedMap(name: string, directory: string) {
  const generated = GENERATED_MAPS[name];
  if (!generated) throw new Error(`no map is drawn under the name ${name}`);
  const project = mgrsProjector(MGRS_GRID);
  const origin = project(ORIGIN.latitude, ORIGIN.longitude);
  const unproject = unprojectorNear(project, ORIGIN);

  await mkdir(directory, { recursive: true });
  await writeFile(
    join(directory, "lanelet2_map.osm"),
    generated.draw().xml((x, y) => unproject(origin.x + x, origin.y + y)),
  );
  await writeFile(
    join(directory, "map_projector_info.yaml"),
    `projector_type: MGRS\nvertical_datum: WGS84\nmgrs_grid: ${MGRS_GRID}\n`,
  );
  await writeFile(
    join(directory, "map_config.yaml"),
    `/**:
  ros__parameters:
    map_origin:
      latitude: ${ORIGIN.latitude}
      longitude: ${ORIGIN.longitude}
      elevation: 0.0
      roll: 0.0
      pitch: 0.0
      yaw: 0.0
`,
  );
}
