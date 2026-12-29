import { expect, test } from "vitest";
import { loadConfig } from "./config.ts";

test("every junction gets a crossing unless told otherwise", () => {
  expect(loadConfig({}).addedCrossings).toBe("all");
  expect(loadConfig({ ADDED_CROSSINGS: "unsignalled" }).addedCrossings).toBe("unsignalled");
});

test("an unknown choice of added crossings is refused", () => {
  expect(() => loadConfig({ ADDED_CROSSINGS: "some" })).toThrow(
    "ADDED_CROSSINGS must be all, unsignalled or none, not some",
  );
});
