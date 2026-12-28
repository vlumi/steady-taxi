import { expect, test } from "vitest";
import { crosswalksOf } from "./crosswalks.ts";
import { readRelations } from "./osm.ts";
import { firstCoordinate, highestId, withCrosswalks } from "./osmCrosswalks.ts";
import { mgrsProjector, unprojectorNear } from "./projection.ts";

const xml = `<?xml version='1.0' encoding='UTF-8'?>
<osm version='0.6'>
  <node id='1' visible='true' version='1' lat='35.90204788913' lon='139.93223216702'>
    <tag k='ele' v='19.5' />
  </node>
  <node id='2' visible='true' version='1' lat='35.90203772221' lon='139.93220925051' />
  <way id='40' visible='true' version='1'>
    <nd ref='1' />
    <nd ref='2' />
  </way>
  <relation id='7' visible='true' version='1'>
    <tag k='type' v='lanelet' />
  </relation>
</osm>
`;

test("finds the highest id of any element", () => {
  expect(highestId(xml)).toBe(40);
});

test("finds the first node's coordinate", () => {
  expect(firstCoordinate(xml)).toEqual({ latitude: 35.90204788913, longitude: 139.93223216702 });
});

test("an added crossing reads back as a crosswalk in the same place", () => {
  const project = mgrsProjector("54SVE");
  const origin = project(35.90204788913, 139.93223216702);
  const at = (dx: number, dy: number) => ({ x: origin.x + dx, y: origin.y + dy, z: 19.5 });
  const crossing = {
    id: 100,
    left: [at(10, 0), at(10, 6)],
    right: [at(13, 0), at(13, 6)],
    centerline: [at(11.5, 0), at(11.5, 6)],
  };

  const written = withCrosswalks(xml, [crossing], unprojectorNear(project, firstCoordinate(xml)));

  const [read] = crosswalksOf(readRelations(written, project));
  expect(read?.id).toBe(100);
  for (const side of ["left", "right", "centerline"] as const) {
    read![side].forEach((point, i) => {
      expect(point.x).toBeCloseTo(crossing[side][i]!.x, 3);
      expect(point.y).toBeCloseTo(crossing[side][i]!.y, 3);
      expect(point.z).toBe(19.5);
    });
  }
  expect(highestId(written)).toBe(106);
  expect(written.endsWith("</osm>\n")).toBe(true);
});
