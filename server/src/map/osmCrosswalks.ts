import type { Crosswalk } from "./crosswalks.ts";
import type { Point3 } from "./geometry.ts";
import type { Unprojector } from "./projection.ts";

/** The highest id of any node, way or relation in a Lanelet2 OSM file. */
export function highestId(xml: string) {
  let highest = 0;
  for (const [, id] of xml.matchAll(/<(?:node|way|relation) id=['"](\d+)['"]/g)) {
    highest = Math.max(highest, Number(id));
  }
  return highest;
}

/** The coordinate of the file's first node. */
export function firstCoordinate(xml: string) {
  const node = /<node [^>]*lat=['"]([-\d.]+)['"] lon=['"]([-\d.]+)['"]/.exec(xml);
  if (!node) throw new Error("the map has no nodes");
  return { latitude: Number(node[1]), longitude: Number(node[2]) };
}

/**
 * The file with crossings added as crosswalk lanelets, tagged as Autoware's sample map
 * tags its own. Each crossing's ways and nodes take the ids that follow the crossing's.
 */
export function withCrosswalks(xml: string, crosswalks: Crosswalk[], unproject: Unprojector) {
  const end = xml.lastIndexOf("</osm>");
  if (end < 0) throw new Error("not an OSM file");

  const nodes: string[] = [];
  const ways: string[] = [];
  const relations: string[] = [];
  for (const { id, left, right } of crosswalks) {
    const edges = [left, right].map((edge) => [edge[0]!, edge.at(-1)!]);
    edges.flat().forEach((point, i) => nodes.push(nodeOf(id + 3 + i, point, unproject)));
    edges.forEach((_, i) => ways.push(wayOf(id + 1 + i, [id + 3 + 2 * i, id + 4 + 2 * i])));
    relations.push(crosswalkOf(id, id + 1, id + 2));
  }
  return xml.slice(0, end) + [...nodes, ...ways, ...relations].join("") + xml.slice(end);
}

function nodeOf(id: number, { x, y, z }: Point3, unproject: Unprojector) {
  const { latitude, longitude } = unproject(x, y);
  return `  <node id='${id}' visible='true' version='1' lat='${latitude.toFixed(11)}' lon='${longitude.toFixed(11)}'>
    <tag k='ele' v='${z.toFixed(3)}' />
  </node>
`;
}

function wayOf(id: number, nodes: number[]) {
  return `  <way id='${id}' visible='true' version='1'>
${nodes.map((node) => `    <nd ref='${node}' />`).join("\n")}
    <tag k='type' v='pedestrian_marking' />
  </way>
`;
}

function crosswalkOf(id: number, left: number, right: number) {
  return `  <relation id='${id}' visible='true' version='1'>
    <member type='way' ref='${left}' role='left' />
    <member type='way' ref='${right}' role='right' />
    <tag k='location' v='urban' />
    <tag k='one_way' v='yes' />
    <tag k='participant:pedestrian' v='yes' />
    <tag k='speed_limit' v='30' />
    <tag k='subtype' v='crosswalk' />
    <tag k='type' v='lanelet' />
  </relation>
`;
}
