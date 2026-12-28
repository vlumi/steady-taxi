import { XMLParser } from "fast-xml-parser";
import type { Point3 } from "./geometry.ts";
import type { Projector } from "./projection.ts";

export type Tags = Record<string, string | undefined>;

export type Relation = {
  id: number;
  tags: Tags;
  /** Way members by role, as lines in map coordinates. */
  lines: Record<string, Point3[] | undefined>;
  /** Ids of the relations this one refers to, such as a lanelet's regulatory elements. */
  refers: number[];
};

type Tag = { k: string; v: string };
type RawNode = { id: string; lat: string; lon: string; tag?: Tag[] };
type RawWay = { id: string; nd?: { ref: string }[] };
type RawMember = { type: string; role: string; ref: string };
type RawRelation = { id: string; member?: RawMember[]; tag?: Tag[] };
type Raw = { osm?: { node?: RawNode[]; way?: RawWay[]; relation?: RawRelation[] } };

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "",
  parseAttributeValue: false,
  isArray: (name) => ["node", "way", "relation", "nd", "member", "tag"].includes(name),
});

/** Reads a Lanelet2 OSM file's relations, with their member ways resolved to projected lines. */
export function readRelations(xml: string, project: Projector): Relation[] {
  const osm = (parser.parse(xml) as Raw).osm ?? {};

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

  return (osm.relation ?? []).map((relation) => ({
    id: Number(relation.id),
    tags: tagsOf(relation),
    lines: Object.fromEntries(
      (relation.member ?? [])
        .filter((member) => member.type === "way")
        .map((member) => [member.role, lines.get(member.ref)]),
    ),
    refers: (relation.member ?? [])
      .filter((member) => member.type === "relation")
      .map((member) => Number(member.ref)),
  }));
}

function tagsOf(element: { tag?: Tag[] }): Tags {
  return Object.fromEntries((element.tag ?? []).map((tag) => [tag.k, tag.v]));
}
