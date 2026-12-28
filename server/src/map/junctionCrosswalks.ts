import type { Point } from "@steady-taxi/protocol";
import type { Crosswalk } from "./crosswalks.ts";
import { distance, insidePolygon, type Point3 } from "./geometry.ts";
import type { RoadLanelet } from "./lanelet2.ts";

/** Lanes join when one's centreline ends within this many metres of where another's starts. */
const JOIN_TOLERANCE = 1;
/** Lanes lie side by side when their corners at the junction are this close. */
const SHARED_CORNER = 0.5;
/** Metres from the lanes' ends to the crossing's near edge, into the junction. */
const SET_IN = 0.5;
const DEPTH = 3;
const MIN_LENGTH = 2.5;
/** An arm already has a crossing when one is centred this close to where a new one would be. */
const TAKEN_WITHIN = 8;
/** Metres beyond a crossing's end, and back from the junction, at which a kerb is looked for. */
const KERB_PROBE = 1;
/** Each crossing takes a run of ids: the lanelet's own, then its two ways and four nodes. */
export const IDS_PER_CROSSWALK = 7;

/** Where one lane meets a junction: its two corners there and the direction into the junction. */
type Mouth = { corners: [Point3, Point3]; inward: Point };

/**
 * A zebra crossing over every arm of every junction that has none. An arm is the
 * lanes that meet the junction side by side; its crossing lies just inside the
 * junction, as the map's own crossings do, and spans all of the arm's lanes.
 * An arm that is only part of a road's width, with more lanes beside it, gets none.
 */
export function junctionCrosswalks(
  lanelets: RoadLanelet[],
  existing: Crosswalk[],
  firstId: number,
): Crosswalk[] {
  const taken = existing.map(({ centerline }) => middle(centerline[0]!, centerline.at(-1)!));
  const roads = lanelets.map(({ left, right }) => [...left, ...right.toReversed()]);
  const onRoad = (point: Point) => roads.some((road) => insidePolygon(point, road));

  return armsOf(mouthsOf(lanelets))
    .flatMap((arm) => crossingOver(arm, onRoad) ?? [])
    .filter(({ centerline }) => {
      const centre = middle(centerline[0]!, centerline[1]!);
      return taken.every((other) => distance(other, centre) > TAKEN_WITHIN);
    })
    .map((crossing, i) => ({ id: firstId + i * IDS_PER_CROSSWALK, ...crossing }));
}

function mouthsOf(lanelets: RoadLanelet[]): Mouth[] {
  const junctionLanes = lanelets.filter((lanelet) => lanelet.junction);
  const meets = (point: Point3, end: (lanelet: RoadLanelet) => Point3) =>
    junctionLanes.some((lanelet) => distance(point, end(lanelet)) <= JOIN_TOLERANCE);

  return lanelets
    .filter((lanelet) => !lanelet.junction)
    .flatMap((lanelet) => {
      const { left, right, centerline } = lanelet;
      const mouths: Mouth[] = [];
      if (meets(centerline.at(-1)!, (next) => next.centerline[0]!)) {
        mouths.push({
          corners: [left.at(-1)!, right.at(-1)!],
          inward: direction(centerline.at(-2)!, centerline.at(-1)!),
        });
      }
      if (meets(centerline[0]!, (previous) => previous.centerline.at(-1)!)) {
        mouths.push({
          corners: [left[0]!, right[0]!],
          inward: direction(centerline[1]!, centerline[0]!),
        });
      }
      return mouths;
    });
}

/** Groups mouths that share a corner and face the same way. */
function armsOf(mouths: Mouth[]): Mouth[][] {
  const arms: Mouth[][] = [];
  const beside = (a: Mouth, b: Mouth) =>
    dot(a.inward, b.inward) > 0.7 &&
    a.corners.some((corner) => b.corners.some((other) => distance(corner, other) <= SHARED_CORNER));

  for (const mouth of mouths) {
    const joined = arms.filter((arm) => arm.some((other) => beside(mouth, other)));
    const merged = [mouth, ...joined.flat()];
    arms.splice(0, arms.length, ...arms.filter((arm) => !joined.includes(arm)), merged);
  }
  return arms;
}

function crossingOver(
  arm: Mouth[],
  onRoad: (point: Point) => boolean,
): Omit<Crosswalk, "id"> | undefined {
  const inward = unit({
    x: arm.reduce((sum, mouth) => sum + mouth.inward.x, 0),
    y: arm.reduce((sum, mouth) => sum + mouth.inward.y, 0),
  });
  const across = { x: -inward.y, y: inward.x };
  const corners = arm.flatMap((mouth) => mouth.corners);
  const byAcross = corners.toSorted((a, b) => dot(a, across) - dot(b, across));
  const [from, to] = [byAcross[0]!, byAcross.at(-1)!];
  if (dot(to, across) - dot(from, across) < MIN_LENGTH) return undefined;

  const beyond = (corner: Point3, sideways: number) => ({
    x: corner.x + across.x * sideways - inward.x * KERB_PROBE,
    y: corner.y + across.y * sideways - inward.y * KERB_PROBE,
  });
  if (onRoad(beyond(from, -KERB_PROBE)) || onRoad(beyond(to, KERB_PROBE))) return undefined;

  const front = Math.max(...corners.map((corner) => dot(corner, inward)));
  const set = (corner: Point3, depth: number): Point3 => {
    const forward = front - dot(corner, inward) + depth;
    return { x: corner.x + inward.x * forward, y: corner.y + inward.y * forward, z: corner.z };
  };
  // Walking from `from` to `to` runs along `across`, which has `inward` on its right.
  const right = [set(from, SET_IN + DEPTH), set(to, SET_IN + DEPTH)];
  const left = [set(from, SET_IN), set(to, SET_IN)];
  return {
    left,
    right,
    centerline: [middle(left[0]!, right[0]!), middle(left[1]!, right[1]!)],
  };
}

function direction(from: Point, to: Point): Point {
  return unit({ x: to.x - from.x, y: to.y - from.y });
}

function unit({ x, y }: Point): Point {
  const length = Math.hypot(x, y) || 1;
  return { x: x / length, y: y / length };
}

function dot(a: Point, b: Point) {
  return a.x * b.x + a.y * b.y;
}

function middle(a: Point3, b: Point3): Point3 {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2 };
}
