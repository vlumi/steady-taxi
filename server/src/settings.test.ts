import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { loadConfig } from "./config.ts";
import { asEnvironment, savedSettings, saveSettings, settingsOf } from "./settings.ts";

const file = () => join(mkdtempSync(join(tmpdir(), "steady-taxi-")), "settings.json");

test("nothing has been saved until something is", () => {
  expect(savedSettings(file())).toEqual({});
});

test("saved settings start the city the way they were saved", () => {
  const path = file();
  const settings = {
    map: "grid-city",
    taxis: 2,
    timeScale: 2,
    speedLimitFactor: 1.5,
    speedLimitFloor: 20,
    addedCrossings: "none" as const,
  };

  saveSettings(path, { start: settings });
  const started = loadConfig({ TAXIS: "1", ...asEnvironment(savedSettings(path).start ?? {}) });

  expect(settingsOf(started)).toEqual(settings);
});

test("saving what was chosen while running leaves what the cars start with as it was", () => {
  const path = file();
  const live = {
    traffic: "heavy" as const,
    footfall: "some" as const,
    signalsEnabled: false,
    level: "rush" as const,
    automatic: false,
  };

  saveSettings(path, { start: { taxis: 3 } });
  saveSettings(path, { live });

  expect(savedSettings(path)).toEqual({ start: { taxis: 3 }, live });
});
