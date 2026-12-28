import type { CarState, Pose } from "@steady-taxi/protocol";
import { expect, test, vi } from "vitest";
import { CommandError, type Bridge } from "./bridge.ts";
import { Car, NotReadyError } from "./car.ts";

const goal: Pose = { x: 1, y: 2, z: 3, yaw: 0 };

const parked: CarState = {
  pose: { x: 0, y: 0, z: 0, yaw: 0 },
  speed: 0,
  localization: "initialized",
  routing: "unset",
  operationMode: "stop",
  autonomousAvailable: true,
  motion: "stopped",
  routeLanelets: [],
};

function carIn(state: CarState | null) {
  const calls: string[] = [];
  const record = (name: string) => vi.fn(async () => void calls.push(name));
  const bridge: Bridge = {
    initialize: record("initialize"),
    setRoute: record("setRoute"),
    changeRoute: record("changeRoute"),
    clearRoute: record("clearRoute"),
    engage: record("engage"),
  };
  const car = new Car(bridge, 50);
  car.state = state;
  return { car, calls, bridge };
}

test("a parked car gets a route and is engaged", async () => {
  const { car, calls } = carIn(parked);

  await car.driveTo(goal);

  expect(calls).toEqual(["setRoute", "engage"]);
  expect(car.goal).toEqual(goal);
});

test("a car that has arrived clears its old route first", async () => {
  const { car, calls } = carIn({ ...parked, routing: "arrived" });

  await car.driveTo(goal);

  expect(calls).toEqual(["clearRoute", "setRoute", "engage"]);
});

test("a car that is driving is rerouted without being engaged again", async () => {
  const { car, calls } = carIn({
    ...parked,
    routing: "set",
    operationMode: "autonomous",
    autonomousAvailable: false,
  });

  await car.driveTo(goal);

  expect(calls).toEqual(["changeRoute"]);
});

test("engaging waits for autonomous mode to become available", async () => {
  const { car, calls } = carIn({ ...parked, autonomousAvailable: false });

  const driving = car.driveTo(goal);
  await vi.waitFor(() => expect(calls).toEqual(["setRoute"]));
  car.state = { ...parked, routing: "set" };
  await driving;

  expect(calls).toEqual(["setRoute", "engage"]);
});

test("gives up when autonomous mode never becomes available", async () => {
  const { car } = carIn({ ...parked, autonomousAvailable: false });

  await expect(car.driveTo(goal)).rejects.toThrow("did not become available");
});

test("a car without a position cannot be sent anywhere", async () => {
  const { car, calls } = carIn({ ...parked, localization: "uninitialized" });

  await expect(car.driveTo(goal)).rejects.toThrow(NotReadyError);
  expect(calls).toEqual([]);
});

test("a disconnected car cannot be placed", async () => {
  const { car } = carIn(null);

  await expect(car.place(goal)).rejects.toThrow(NotReadyError);
});

test("falls back to the next goal when the planner refuses one", async () => {
  const { car, bridge } = carIn(parked);
  const oncoming: Pose = { x: 1, y: 5, z: 3, yaw: Math.PI };
  vi.mocked(bridge.setRoute).mockRejectedValueOnce(new CommandError("The planned route is empty."));

  const accepted = await car.driveToFirstAccepted([oncoming, goal]);

  expect(accepted).toEqual(goal);
  expect(car.goal).toEqual(goal);
});

test("reports the planner's refusal when no goal is accepted", async () => {
  const { car, bridge } = carIn(parked);
  vi.mocked(bridge.setRoute).mockRejectedValue(new CommandError("The planned route is empty."));

  await expect(car.driveToFirstAccepted([goal, goal])).rejects.toThrow("planned route is empty");
});
