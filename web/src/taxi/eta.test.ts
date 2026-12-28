import { expect, test } from "vitest";
import { formatDistance, formatDuration } from "./eta.ts";

test("distances read in tens of metres, then kilometres", () => {
  expect(formatDistance(217)).toBe("220 m");
  expect(formatDistance(1840)).toBe("1.8 km");
});

test("durations read as minutes and seconds", () => {
  expect(formatDuration(52.04)).toBe("0:52");
  expect(formatDuration(125)).toBe("2:05");
  expect(formatDuration(-3)).toBe("0:00");
});
