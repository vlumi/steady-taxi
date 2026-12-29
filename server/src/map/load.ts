import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { crosswalksOf, type Crosswalk } from "./crosswalks.ts";
import { junctionCrosswalks } from "./junctionCrosswalks.ts";
import { roadLaneletsOf, type RoadLanelet } from "./lanelet2.ts";
import { readRelations } from "./osm.ts";
import { firstCoordinate, highestId, withCrosswalks } from "./osmCrosswalks.ts";
import { AS_MAPPED, withSpeedLimits, type SpeedLimits } from "./osmSpeedLimits.ts";
import { mgrsProjector, unprojectorNear } from "./projection.ts";
import { stopLinesOf, type StopLine } from "./stopLines.ts";
import { trafficLightsOf, type TrafficLight } from "./trafficLights.ts";

export type MapData = {
  lanelets: RoadLanelet[];
  /** The map's own crossings and the ones added at its junctions. */
  crosswalks: Crosswalk[];
  trafficLights: TrafficLight[];
  stopLines: StopLine[];
};

/**
 * Loads an Autoware map directory: lanelet2_map.osm plus map_projector_info.yaml.
 * The lanes' speed limits are the map's own, raised as asked.
 */
export async function loadMap(mapPath: string, speedLimits = AS_MAPPED): Promise<MapData> {
  const { lanelets, crosswalks, added, relations } = await read(mapPath, speedLimits);
  return {
    lanelets,
    crosswalks: [...crosswalks, ...added],
    trafficLights: trafficLightsOf(relations, lanelets),
    stopLines: stopLinesOf(relations),
  };
}

/**
 * The map's Lanelet2 file as the cars should load it: with the speed limits raised
 * and the added crossings in it.
 */
export async function carLaneletMap(mapPath: string, speedLimits = AS_MAPPED) {
  const { xml, project, added } = await read(mapPath, speedLimits);
  return withCrosswalks(xml, added, unprojectorNear(project, firstCoordinate(xml)));
}

async function read(mapPath: string, speedLimits: SpeedLimits) {
  const projectorInfo = await readFile(join(mapPath, "map_projector_info.yaml"), "utf8");
  const projectorType = yamlValue(projectorInfo, "projector_type");
  if (projectorType !== "MGRS") {
    throw new Error(`unsupported map projector: ${projectorType}`);
  }
  const grid = yamlValue(projectorInfo, "mgrs_grid");
  if (!grid) throw new Error("map_projector_info.yaml has no mgrs_grid");

  const xml = withSpeedLimits(
    await readFile(join(mapPath, "lanelet2_map.osm"), "utf8"),
    speedLimits,
  );
  const project = mgrsProjector(grid);
  const relations = readRelations(xml, project);
  const lanelets = roadLaneletsOf(relations);
  const crosswalks = crosswalksOf(relations);
  const added = junctionCrosswalks(lanelets, crosswalks, highestId(xml) + 1);
  return { xml, project, relations, lanelets, crosswalks, added };
}

function yamlValue(yaml: string, key: string) {
  return new RegExp(`^${key}:\\s*(\\S+)`, "m").exec(yaml)?.[1];
}
