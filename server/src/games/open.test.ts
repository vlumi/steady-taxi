import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { StreamMessage } from "@steady-taxi/protocol";
import { pino } from "pino";
import { expect, test, vi } from "vitest";
import { USUAL_SETTINGS } from "./games.ts";
import { openGame } from "./open.ts";

const directory = () => mkdtempSync(join(tmpdir(), "steady-taxi-"));

test("a saved game comes to life on its own map, the way it was left, and tells its pages", async () => {
  const keepLive = vi.fn();
  const game = await openGame(
    {
      id: "3f2b8c1e-5a4d-4e6f-9b7a-0c1d2e3f4a5b",
      name: "Friday",
      createdAt: 0,
      settings: { ...USUAL_SETTINGS, map: "loop-track", timeScale: 2 },
      live: { traffic: "heavy", level: "rush" },
    },
    {
      mapsDir: directory(),
      fetchMapScript: "/nowhere",
      recordingsDir: directory(),
      keepLive,
      log: pino({ level: "silent" }),
    },
  );
  const told: StreamMessage[] = [];
  game.watch({ send: (text) => told.push(JSON.parse(text)), close: () => {}, on: () => {} });

  try {
    await vi.waitFor(() => expect(told.length).toBeGreaterThan(0));
    expect(told[0]).toMatchObject({
      city: { name: "Friday", settings: { map: "loop-track" }, restarting: false },
      clock: { scale: 2 },
      taxis: [],
      traffic: "heavy",
      round: { level: "rush" },
    });
    expect(game.roadMap.lanelets.length).toBeGreaterThan(0);
    expect(game.cars?.mapFiles.has("lanelet2_map.osm")).toBe(true);
    expect(game.inUse()).toBe(true);
  } finally {
    await game.close();
  }
  expect(game.inUse()).toBe(false);
});
