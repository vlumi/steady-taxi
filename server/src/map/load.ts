import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { crosswalksOf, type Crosswalk } from "./crosswalks.ts";
import { roadLaneletsOf, type RoadLanelet } from "./lanelet2.ts";
import { readRelations } from "./osm.ts";
import { mgrsProjector } from "./projection.ts";
import { trafficLightsOf, type TrafficLight } from "./trafficLights.ts";

export type MapData = {
  lanelets: RoadLanelet[];
  crosswalks: Crosswalk[];
  trafficLights: TrafficLight[];
};

/** Loads an Autoware map directory: lanelet2_map.osm plus map_projector_info.yaml. */
export async function loadMap(mapPath: string): Promise<MapData> {
  const projectorInfo = await readFile(join(mapPath, "map_projector_info.yaml"), "utf8");
  const projectorType = yamlValue(projectorInfo, "projector_type");
  if (projectorType !== "MGRS") {
    throw new Error(`unsupported map projector: ${projectorType}`);
  }
  const grid = yamlValue(projectorInfo, "mgrs_grid");
  if (!grid) throw new Error("map_projector_info.yaml has no mgrs_grid");

  const xml = await readFile(join(mapPath, "lanelet2_map.osm"), "utf8");
  const relations = readRelations(xml, mgrsProjector(grid));
  const lanelets = roadLaneletsOf(relations);
  return {
    lanelets,
    crosswalks: crosswalksOf(relations),
    trafficLights: trafficLightsOf(relations, lanelets),
  };
}

function yamlValue(yaml: string, key: string) {
  return new RegExp(`^${key}:\\s*(\\S+)`, "m").exec(yaml)?.[1];
}
