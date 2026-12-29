import { expect, test } from "vitest";
import { AS_MAPPED, withSpeedLimits } from "./osmSpeedLimits.ts";

const xml = `<osm>
  <relation id='1'>
    <tag k='speed_limit' v='30' />
    <tag k='subtype' v='road' />
  </relation>
  <relation id="2">
    <tag k="speed_limit" v="8 km/h"/>
    <tag k="width" v="30"/>
  </relation>
</osm>`;

test("every speed limit is multiplied and rounded, whatever the quotes", () => {
  const faster = withSpeedLimits(xml, { factor: 1.6, atLeast: 0 });

  expect(faster).toContain(`<tag k='speed_limit' v='48' />`);
  expect(faster).toContain(`<tag k="speed_limit" v="13 km/h"/>`);
});

test("a limit that is still below the floor is raised to it", () => {
  const faster = withSpeedLimits(xml, { factor: 1.6, atLeast: 20 });

  expect(faster).toContain(`<tag k='speed_limit' v='48' />`);
  expect(faster).toContain(`<tag k="speed_limit" v="20 km/h"/>`);
});

test("other tags are left alone", () => {
  expect(withSpeedLimits(xml, { factor: 2, atLeast: 0 })).toContain(`<tag k="width" v="30"/>`);
});

test("as mapped, nothing changes", () => {
  expect(withSpeedLimits(xml, AS_MAPPED)).toBe(xml);
});
