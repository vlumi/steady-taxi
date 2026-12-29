import type { Lanelet } from "@steady-taxi/protocol";
import { expect, test } from "vitest";
import { speedZonesOf } from "./speedZones.ts";

const lanes = (...limits: number[]): Lanelet[] =>
  limits.map((speedLimit, id) => ({ id, left: [], right: [], junction: false, speedLimit }));

test("the highest limit is left plain and the slower ones run from amber to red", () => {
  expect(speedZonesOf(lanes(30, 50, 10, 50, 30, 20))).toEqual([
    { limit: 50, color: null },
    { limit: 30, color: "hsl(48 85% 55%)" },
    { limit: 20, color: "hsl(24 85% 55%)" },
    { limit: 10, color: "hsl(0 85% 55%)" },
  ]);
});

test("a single slower limit is amber", () => {
  expect(speedZonesOf(lanes(50, 30))[1]).toEqual({ limit: 30, color: "hsl(48 85% 55%)" });
});

test("a map with one limit has no zones to tint", () => {
  expect(speedZonesOf(lanes(30, 30))).toEqual([{ limit: 30, color: null }]);
});

test("lanes of a map recorded without limits are left out", () => {
  const unmarked = [{ id: 1, left: [], right: [], junction: false } as unknown as Lanelet];

  expect(speedZonesOf(unmarked)).toEqual([]);
});
