import type { Point } from "@steady-taxi/protocol";
import { distance, lengthOf, pointAlong, poseAlong } from "../map/geometry.ts";
import type { RoadLanelet } from "../map/lanelet2.ts";
import { laneAt } from "../map/roadPosition.ts";

const MIN_LANE_LENGTH = 30;
/** Spots keep clear of a lane's ends, where junctions begin. */
const END_MARGIN = 0.25;

/** Lanes a passenger could sensibly wait beside: long and not in a junction. */
export function kerbsideLanes(lanelets: RoadLanelet[]) {
  return lanelets.filter(
    (lanelet) => !lanelet.junction && lengthOf(lanelet.centerline) >= MIN_LANE_LENGTH,
  );
}

/** A random point along a random lane; random() returns numbers in [0, 1). */
export function randomSpot(lanes: RoadLanelet[], random: () => number): Point {
  const lane = lanes[Math.floor(random() * lanes.length)];
  if (!lane) throw new Error("no lane to put a spot on");
  const { x, y } = pointAlong(lane.centerline, END_MARGIN + random() * (1 - 2 * END_MARGIN));
  return { x, y };
}

/** A random spot at least minDistance from another, or the farthest found after a few tries. */
export function randomSpotAwayFrom(
  lanes: RoadLanelet[],
  from: Point,
  minDistance: number,
  random: () => number,
): Point {
  let farthest = randomSpot(lanes, random);
  for (let tries = 0; tries < 20 && distance(from, farthest) < minDistance; tries++) {
    const candidate = randomSpot(lanes, random);
    if (distance(from, candidate) > distance(from, farthest)) farthest = candidate;
  }
  return farthest;
}

/** The way, in radians, the lane nearest a spot runs there. */
export function laneHeadingAt(lanes: RoadLanelet[], spot: Point) {
  const position = laneAt(lanes, spot);
  const lane = lanes.find((candidate) => candidate.id === position?.laneId);
  if (!lane || !position) throw new Error("no lane to take a heading from");
  return poseAlong(lane.centerline, position.along).yaw;
}
