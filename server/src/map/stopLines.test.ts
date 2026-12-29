import { expect, test } from "vitest";
import { readRelations } from "./osm.ts";
import type { Projector } from "./projection.ts";
import { stopLinesOf } from "./stopLines.ts";

const degreesAsMetres: Projector = (latitude, longitude) => ({ x: longitude, y: latitude });

const node = (id: number, x: number, y: number) => `<node id="${id}" lat="${y}" lon="${x}"/>`;
const way = (id: number, refs: number[], subtype: string) =>
  `<way id="${id}">${refs.map((ref) => `<nd ref="${ref}"/>`).join("")}
     <tag k="subtype" v="${subtype}"/></way>`;
const sign = (id: number, signWay: number, line?: number) =>
  `<relation id="${id}">
     <member type="way" role="refers" ref="${signWay}"/>
     ${line ? `<member type="way" role="ref_line" ref="${line}"/>` : ""}
     <tag k="type" v="regulatory_element"/><tag k="subtype" v="traffic_sign"/>
   </relation>`;

const xml = `<osm>
  ${node(1, 0, 0)}${node(2, 0, 3)}${node(3, -1, 4)}${node(4, -1, 5)}
  ${way(10, [1, 2], "solid")}${way(11, [3, 4], "stop_sign")}${way(12, [3, 4], "unknown")}
  ${sign(100, 11, 10)}
  ${sign(101, 12, 10)}
  ${sign(102, 11)}
</osm>`;

test("a stop sign with a line gives the line and where the sign stands", () => {
  expect(stopLinesOf(readRelations(xml, degreesAsMetres))).toEqual([
    {
      id: 100,
      line: [
        { x: 0, y: 0, z: 0 },
        { x: 0, y: 3, z: 0 },
      ],
      sign: { x: -1, y: 4.5, z: 0 },
    },
  ]);
});
