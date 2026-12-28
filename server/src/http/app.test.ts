import type { CarState } from "@steady-taxi/protocol";
import { expect, test, vi } from "vitest";
import type { Bridge } from "../car/bridge.ts";
import { Car } from "../car/car.ts";
import type { RoadLanelet } from "../map/lanelet2.ts";
import { buildApp } from "./app.ts";

const road: RoadLanelet = {
  id: 7,
  left: [
    { x: 0, y: 1.004, z: 0 },
    { x: 10, y: 1, z: 0 },
  ],
  right: [
    { x: 0, y: -1, z: 0 },
    { x: 10, y: -1, z: 0 },
  ],
  centerline: [
    { x: 0, y: 0, z: 2 },
    { x: 10, y: 0, z: 2 },
  ],
};

const parked: CarState = {
  pose: { x: 0, y: 0, z: 2, yaw: 0 },
  speed: 0,
  localization: "initialized",
  routing: "unset",
  operationMode: "stop",
  autonomousAvailable: true,
  motion: "stopped",
  routeLanelets: [],
};

async function appWith(state: CarState | null) {
  const bridge = {
    initialize: vi.fn(async () => {}),
    setRoute: vi.fn(async () => {}),
    changeRoute: vi.fn(async () => {}),
    clearRoute: vi.fn(async () => {}),
    engage: vi.fn(async () => {}),
  } satisfies Bridge;
  const car = new Car(bridge);
  car.state = state;
  const { app } = await buildApp({ car, lanelets: [road], maxSnapDistance: 5 });
  return { app, bridge };
}

test("serves lane bounds in two dimensions, rounded to centimetres", async () => {
  const { app } = await appWith(parked);

  const response = await app.inject({ method: "GET", url: "/api/map" });

  expect(response.json().lanelets[0]).toEqual({
    id: 7,
    left: [
      { x: 0, y: 1 },
      { x: 10, y: 1 },
    ],
    right: [
      { x: 0, y: -1 },
      { x: 10, y: -1 },
    ],
  });
});

test("sends the car to the lane pose nearest the click", async () => {
  const { app, bridge } = await appWith(parked);

  const response = await app.inject({
    method: "POST",
    url: "/api/car/destination",
    payload: { x: 6, y: 0.8 },
  });

  expect(response.statusCode).toBe(200);
  expect(bridge.setRoute).toHaveBeenCalledWith({ x: 6, y: 0, z: 2, yaw: 0 });
  expect(bridge.engage).toHaveBeenCalled();
});

test("places the car on the lane nearest the click", async () => {
  const { app, bridge } = await appWith({ ...parked, localization: "uninitialized" });

  const response = await app.inject({
    method: "POST",
    url: "/api/car/position",
    payload: { x: 3, y: -0.5 },
  });

  expect(response.statusCode).toBe(200);
  expect(bridge.initialize).toHaveBeenCalledWith({ x: 3, y: 0, z: 2, yaw: 0 });
});

test("refuses a click too far from any lane", async () => {
  const { app, bridge } = await appWith(parked);

  const response = await app.inject({
    method: "POST",
    url: "/api/car/destination",
    payload: { x: 5, y: 40 },
  });

  expect(response.statusCode).toBe(422);
  expect(response.json()).toEqual({ error: "no lane near that point" });
  expect(bridge.setRoute).not.toHaveBeenCalled();
});

test("refuses to drive while the car is disconnected", async () => {
  const { app } = await appWith(null);

  const response = await app.inject({
    method: "POST",
    url: "/api/car/destination",
    payload: { x: 5, y: 0 },
  });

  expect(response.statusCode).toBe(409);
});

test("rejects a click without coordinates", async () => {
  const { app } = await appWith(parked);

  const response = await app.inject({ method: "POST", url: "/api/car/destination", payload: {} });

  expect(response.statusCode).toBe(400);
});
