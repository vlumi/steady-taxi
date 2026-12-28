import { XMLParser } from "fast-xml-parser";
import { distance, pointAlong, type Point3 } from "./geometry.ts";
import type { Projector } from "./projection.ts";

export type RoadLanelet = {
  id: number;
  left: Point3[];
  right: Point3[];
  centerline: Point3[];
  /** Metres per second. */
  speedLimit: number;
  turn: "left" | "right" | "straight";
};

const KMH_PER_MS = 3.6;
const UNTAGGED_SPEED_LIMIT_KMH = 30;

type Tag = { k: string; v: string };
type OsmNode = { id: string; lat: string; lon: string; tag?: Tag[] };
type OsmWay = { id: string; nd?: { ref: string }[] };
type OsmMember = { type: string; role: string; ref: string };
type OsmRelation = { id: string; member?: OsmMember[]; tag?: Tag[] };
type Osm = { osm?: { node?: OsmNode[]; way?: OsmWay[]; relation?: OsmRelation[] } };

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "",
  parseAttributeValue: false,
  isArray: (name) => ["node", "way", "relation", "nd", "member", "tag"].includes(name),
});

export function parseRoadLanelets(xml: string, project: Projector): RoadLanelet[] {
  const osm = (parser.parse(xml) as Osm).osm ?? {};

  const points = new Map<string, Point3>();
  for (const node of osm.node ?? []) {
    const { x, y } = project(Number(node.lat), Number(node.lon));
    points.set(node.id, { x, y, z: Number(tagsOf(node).ele ?? 0) });
  }

  const lines = new Map<string, Point3[]>();
  for (const way of osm.way ?? []) {
    lines.set(
      way.id,
      (way.nd ?? []).flatMap((nd) => points.get(nd.ref) ?? []),
    );
  }

  return (osm.relation ?? []).flatMap((relation) => {
    const tags = tagsOf(relation);
    if (tags.type !== "lanelet" || tags.subtype !== "road") return [];
    const stored = {
      left: boundOf(relation, "left", lines),
      right: boundOf(relation, "right", lines),
    };
    if (!stored.left || !stored.right) return [];
    const { left, right } = alongTravel(stored.left, stored.right);
    return {
      id: Number(relation.id),
      left,
      right,
      centerline: centerlineOf(left, right),
      speedLimit: Number(tags.speed_limit ?? UNTAGGED_SPEED_LIMIT_KMH) / KMH_PER_MS,
      turn:
        tags.turn_direction === "left" || tags.turn_direction === "right"
          ? tags.turn_direction
          : "straight",
    };
  });
}

function tagsOf(element: { tag?: Tag[] }): Record<string, string | undefined> {
  return Object.fromEntries((element.tag ?? []).map((tag) => [tag.k, tag.v]));
}

function boundOf(relation: OsmRelation, role: string, lines: Map<string, Point3[]>) {
  const member = relation.member?.find((m) => m.type === "way" && m.role === role);
  const line = member && lines.get(member.ref);
  return line && line.length >= 2 ? line : undefined;
}

/**
 * Lanelet2 lets a bound be stored in either direction. Travel is the direction
 * that keeps the left bound on the left, so both are returned running that way.
 */
function alongTravel(left: Point3[], right: Point3[]) {
  const [leftStart, leftEnd] = [left[0]!, left.at(-1)!];
  const [rightStart, rightEnd] = [right[0]!, right.at(-1)!];
  const opposed =
    distance(leftStart, rightStart) + distance(leftEnd, rightEnd) >
    distance(leftStart, rightEnd) + distance(leftEnd, rightStart);
  const rightBesideLeftStart = opposed ? rightEnd : rightStart;

  const leftIsOnTheLeft =
    (leftEnd.x - leftStart.x) * (leftStart.y - rightBesideLeftStart.y) -
      (leftEnd.y - leftStart.y) * (leftStart.x - rightBesideLeftStart.x) >
    0;
  return {
    left: leftIsOnTheLeft ? left : left.toReversed(),
    right: leftIsOnTheLeft !== opposed ? right : right.toReversed(),
  };
}

function centerlineOf(left: Point3[], right: Point3[]): Point3[] {
  const steps = Math.max(left.length, right.length) - 1;
  return Array.from({ length: steps + 1 }, (_, i) => {
    const l = pointAlong(left, i / steps);
    const r = pointAlong(right, i / steps);
    return { x: (l.x + r.x) / 2, y: (l.y + r.y) / 2, z: (l.z + r.z) / 2 };
  });
}
