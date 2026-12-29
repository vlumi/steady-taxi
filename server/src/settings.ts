import { readFileSync, writeFileSync } from "node:fs";
import type { CitySettings } from "@steady-taxi/protocol";
import type { Config } from "./config.ts";

/** The environment variable each of the city's settings is started with. */
const VARIABLES: Record<keyof CitySettings, string> = {
  taxis: "TAXIS",
  timeScale: "TIME_SCALE",
  speedLimitFactor: "SPEED_LIMIT_FACTOR",
  speedLimitFloor: "SPEED_LIMIT_FLOOR",
  addedCrossings: "ADDED_CROSSINGS",
};

/** The settings the city was started with. */
export function settingsOf(config: Config): CitySettings {
  return {
    taxis: config.bridgeUrls.length,
    timeScale: config.timeScale,
    speedLimitFactor: config.speedLimits.factor,
    speedLimitFloor: config.speedLimits.atLeast,
    addedCrossings: config.addedCrossings,
  };
}

/** The settings saved from the page, if any have been. */
export function savedSettings(file: string): Partial<CitySettings> {
  try {
    return JSON.parse(readFileSync(file, "utf8")) as Partial<CitySettings>;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return {};
    throw error;
  }
}

export function saveSettings(file: string, settings: CitySettings) {
  writeFileSync(file, JSON.stringify(settings, null, 2) + "\n");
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
