import type { Ride } from "@steady-taxi/protocol";
import { expect, test } from "vitest";
import { patienceLeft, patienceLevel } from "./patience.ts";

const ride: Ride = {
  id: 1,
  pickup: { x: 0, y: 0 },
  dropoff: { x: 0, y: 0 },
  status: "waiting",
  taxi: null,
  requestedAt: 1000,
  expiresAt: 5000,
  fare: 5,
  hurried: false,
  dropoffHeading: null,
};

test("patience runs from all to none over the wait", () => {
  expect(patienceLeft(ride, 1000)).toBe(1);
  expect(patienceLeft(ride, 4000)).toBe(0.25);
  expect(patienceLeft(ride, 9000)).toBe(0);
});

test("a passenger grows restless, then is about to leave", () => {
  expect(patienceLevel(0.8)).toBe("calm");
  expect(patienceLevel(0.4)).toBe("restless");
  expect(patienceLevel(0.1)).toBe("leaving");
});
