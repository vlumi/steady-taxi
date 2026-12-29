import type { Point } from "@steady-taxi/protocol";
import type { Unprojector } from "../projection.ts";

/** How a line along a lane is painted: a dashed one may be crossed to change lane, a virtual one is not painted at all. */
export type LineKind = "solid" | "dashed" | "virtual";

export type LaneSpec = {
  left: Point[];
  right: Point[];
  leftKind: LineKind;
  rightKind: LineKind;
  /** Kilometres per hour. */
  speedLimit: number;
  /** The way the lane turns through a junction; absent on a lane that is not in one. */
  turn?: "left" | "right" | "straight";
};

const FIRST_WAY = 100_000;
const FIRST_LANE = 200_000;

/**
 * A Lanelet2 map being drawn, in metres. Points that coincide become one node and lines
 * over the same nodes one way, in whichever direction, which is what makes lanes that
 * meet end to end follow one another and lanes side by side neighbours.
 */
export class MapDraft {
  private readonly nodes: Point[] = [];
  private readonly nodeAt = new Map<string, number>();
  private readonly ways: { nodes: number[]; kind: LineKind }[] = [];
  private readonly wayOver = new Map<string, number>();
  private readonly lanes: { left: number; right: number; spec: LaneSpec }[] = [];

  lane(spec: LaneSpec) {
    this.lanes.push({
      left: this.line(spec.left, spec.leftKind),
      right: this.line(spec.right, spec.rightKind),
      spec,
    });
  }

  /** The map as a Lanelet2 OSM file, with its points placed on the earth by `unproject`. */
  xml(unproject: Unprojector) {
    const nodes = this.nodes.map(({ x, y }, i) => {
      const { latitude, longitude } = unproject(x, y);
      return `  <node id='${i + 1}' visible='true' version='1' lat='${latitude.toFixed(11)}' lon='${longitude.toFixed(11)}'>
    <tag k='ele' v='0.000' />
  </node>`;
    });
    const ways = this.ways.map(
      ({ nodes: refs, kind }, i) => `  <way id='${FIRST_WAY + i}' visible='true' version='1'>
${refs.map((ref) => `    <nd ref='${ref + 1}' />`).join("\n")}
${tagsOfLine(kind)}
  </way>`,
    );
    const lanes = this.lanes.map(
      ({ left, right, spec }, i) => `  <relation id='${FIRST_LANE + i}' visible='true' version='1'>
    <member type='way' ref='${FIRST_WAY + left}' role='left' />
    <member type='way' ref='${FIRST_WAY + right}' role='right' />
    <tag k='location' v='urban' />
    <tag k='one_way' v='yes' />
    <tag k='speed_limit' v='${spec.speedLimit}' />
    <tag k='subtype' v='road' />${spec.turn ? `\n    <tag k='turn_direction' v='${spec.turn}' />` : ""}
    <tag k='type' v='lanelet' />
  </relation>`,
    );
    return `<?xml version='1.0' encoding='UTF-8'?>
<osm version='0.6' generator='steady-taxi'>
${[...nodes, ...ways, ...lanes].join("\n")}
</osm>
`;
  }

  private line(points: Point[], kind: LineKind) {
    const nodes = points.map((point) => this.node(point));
    const key = nodes.join(" ");
    const existing = this.wayOver.get(key) ?? this.wayOver.get(nodes.toReversed().join(" "));
    if (existing !== undefined) return existing;
    this.wayOver.set(key, this.ways.length);
    return this.ways.push({ nodes, kind }) - 1;
  }

  private node({ x, y }: Point) {
    const key = `${x.toFixed(3)} ${y.toFixed(3)}`;
    const existing = this.nodeAt.get(key);
    if (existing !== undefined) return existing;
    this.nodeAt.set(key, this.nodes.length);
    return this.nodes.push({ x, y }) - 1;
  }
}

function tagsOfLine(kind: LineKind) {
  if (kind === "virtual") return "    <tag k='type' v='virtual' />";
  return [
    ...(kind === "dashed" ? ["    <tag k='lane_change' v='yes' />"] : []),
    `    <tag k='subtype' v='${kind}' />`,
    "    <tag k='type' v='line_thin' />",
  ].join("\n");
}
