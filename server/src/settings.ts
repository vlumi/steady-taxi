import { readFileSync, writeFileSync } from "node:fs";
import type { CitySettings, FootfallLevel, ShiftLevel, TrafficLevel } from "@steady-taxi/protocol";
import type { Config } from "./config.ts";

/** The environment variable each of the city's settings is started with. */
const VARIABLES: Record<keyof CitySettings, string> = {
  map: "MAP",
  taxis: "TAXIS",
  timeScale: "TIME_SCALE",
  speedLimitFactor: "SPEED_LIMIT_FACTOR",
  speedLimitFloor: "SPEED_LIMIT_FLOOR",
  addedCrossings: "ADDED_CROSSINGS",
};

/** What can be changed while the city runs, kept so that it starts the same way next time. */
export type LiveSettings = {
  traffic: TrafficLevel;
  footfall: FootfallLevel;
  signalsEnabled: boolean;
  level: ShiftLevel;
  automatic: boolean;
};

/** What the settings file holds: what the cars start with, and what was last chosen while running. */
type Saved = { start?: Partial<CitySettings>; live?: Partial<LiveSettings> };

/** The settings the city was started with. */
export function settingsOf(config: Config): CitySettings {
  return {
    map: config.map,
    taxis: config.bridgeUrls.length,
    timeScale: config.timeScale,
    speedLimitFactor: config.speedLimits.factor,
    speedLimitFloor: config.speedLimits.atLeast,
    addedCrossings: config.addedCrossings,
  };
}

/** The settings saved from the pages, if any have been. */
export function savedSettings(file: string): Saved {
  try {
    return JSON.parse(readFileSync(file, "utf8")) as Saved;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return {};
    throw error;
  }
}

/** Saves one part of the settings and keeps the other as it was. */
export function saveSettings(file: string, changed: Saved) {
  writeFileSync(file, JSON.stringify({ ...savedSettings(file), ...changed }, null, 2) + "\n");
}

/** Settings as the environment variables the cars and the server read them from. */
export function asEnvironment(settings: Partial<CitySettings>): Record<string, string> {
  return Object.fromEntries(
    Object.entries(settings).map(([name, value]) => [
      VARIABLES[name as keyof CitySettings],
      String(value),
    ]),
  );
}
