import type { CarState, Pose } from "@steady-taxi/protocol";
import { expect, test, vi } from "vitest";
import { parked } from "./carStates.ts";
import type { Bridge } from "./bridge.ts";
import { Car, NotReadyError } from "./car.ts";

const goal: Pose = { x: 1, y: 2, z: 3, yaw: 0 };
const via: Pose = { x: 5, y: 6, z: 3, yaw: 1 };

const routed: CarState = { ...parked, routing: "set", autonomousAvailable: true };
const driving: CarState = { ...routed, operationMode: "autonomous", motion: "moving" };

function carIn(state: CarState | null) {
  const calls: string[] = [];
  const record = (name: string) => vi.fn(async () => void calls.push(name));
  const bridge = {
    initialize: record("initialize"),
    setRoute: record("setRoute"),
    changeRoute: record("changeRoute"),
    clearRoute: record("clearRoute"),
    engage: record("engage"),
    stop: record("stop"),
    setDoors: record("setDoors"),
    syncObjects: record("syncObjects"),
    showSignals: record("showSignals"),
  } satisfies Bridge;
  const car = new Car(bridge, 50, 0);
  car.state = state;
  return { car, calls, bridge };
}

test("a destination gives a parked taxi a route without setting it off", async () => {
  const { car, calls } = carIn(parked);

  await car.setDestination(goal);

  expect(calls).toEqual(["setRoute"]);
  expect(car.plan).toEqual({ goal, waypoints: [] });
});

test("a taxi that has arrived clears its old route first", async () => {
  const { car, calls } = carIn({ ...parked, routing: "arrived" });

  await car.setDestination(goal);

  expect(calls).toEqual(["clearRoute", "setRoute"]);
});

test("a taxi that already has a route is rerouted", async () => {
  const { car, calls } = carIn(driving);

  await car.setDestination(goal);

  expect(calls).toEqual(["changeRoute"]);
});

test("a new destination drops the waypoints of the old one", async () => {
  const { car } = carIn(routed);
  await car.setDestination(goal);
  await car.addWaypoint(via);

  await car.setDestination(via);

  expect(car.plan).toEqual({ goal: via, waypoints: [] });
});

test("waypoints are visited in the order they were added", async () => {
  const { car, bridge } = carIn(routed);
  await car.setDestination(goal);

  await car.addWaypoint(via);
  await car.addWaypoint(goal);

  expect(bridge.changeRoute).toHaveBeenLastCalledWith({ goal, waypoints: [via, goal] });
});

test("a waypoint needs a destination", async () => {
  const { car, calls } = carIn(parked);

  await expect(car.addWaypoint(via)).rejects.toThrow("set a destination first");
  expect(calls).toEqual([]);
});

test("a refused route leaves the plan as it was", async () => {
  const { car, bridge } = carIn(routed);
  await car.setDestination(goal);
  bridge.changeRoute.mockRejectedValueOnce(new Error("The planned route is empty."));

  await expect(car.addWaypoint(via)).rejects.toThrow("planned route is empty");

  expect(car.plan).toEqual({ goal, waypoints: [] });
});

test("a taxi without a position cannot be given a destination", async () => {
  const { car, calls } = carIn({ ...parked, localization: "uninitialized" });

  await expect(car.setDestination(goal)).rejects.toThrow(NotReadyError);
  expect(calls).toEqual([]);
});

test("go engages a routed taxi", async () => {
  const { car, calls } = carIn(routed);

  await car.go();

  expect(calls).toEqual(["engage"]);
});

test("go waits for autonomous mode to become available", async () => {
  const { car, calls } = carIn({ ...routed, autonomousAvailable: false });

  const going = car.go();
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(calls).toEqual([]);
  car.state = routed;
  await going;

  expect(calls).toEqual(["engage"]);
});

test("go gives up when autonomous mode never becomes available", async () => {
  const { car } = carIn({ ...routed, autonomousAvailable: false });

  await expect(car.go()).rejects.toThrow("did not become available");
});

test("go does nothing to a taxi that is already driving", async () => {
  const { car, calls } = carIn(driving);

  await car.go();

  expect(calls).toEqual([]);
});

test("go needs a route", async () => {
  const { car } = carIn(parked);

  await expect(car.go()).rejects.toThrow("no route");
});

test("clearing the route of a driving taxi stops it first", async () => {
  const { car, calls, bridge } = carIn(driving);
  bridge.stop.mockImplementationOnce(async () => {
    calls.push("stop");
    car.state = { ...routed, operationMode: "stop", motion: "stopped" };
  });
  await car.setDestination(goal);

  await car.clearRoute();

  expect(calls).toEqual(["changeRoute", "stop", "clearRoute"]);
  expect(car.plan).toBeNull();
});

test("clearing when there is no route asks nothing of the car", async () => {
  const { car, calls } = carIn(parked);

  await car.clearRoute();

  expect(calls).toEqual([]);
});

test("placing a routed taxi drops its route before moving it", async () => {
  const { car, calls } = carIn(routed);

  await car.place(goal);

  expect(calls).toEqual(["clearRoute", "initialize"]);
});

test("a disconnected taxi cannot be placed", async () => {
  const { car } = carIn(null);

  await expect(car.place(goal)).rejects.toThrow(NotReadyError);
});

test("a taxi put back on its route gets its plan again and is set off as it was", async () => {
  const { car, calls, bridge } = carIn(driving);
  await car.setDestination(goal);
  await car.addWaypoint(via);
  calls.length = 0;
  bridge.stop.mockImplementation(async () => {
    car.state = { ...routed, operationMode: "stop", motion: "stopped" };
  });
  bridge.clearRoute.mockImplementation(async () => {
    car.state = { ...parked, autonomousAvailable: true };
  });
  bridge.setRoute.mockImplementation(async () => {
    car.state = routed;
  });

  await car.putBack({ x: 9, y: 9, z: 0, yaw: 0 });

  expect(bridge.initialize).toHaveBeenCalledWith({ x: 9, y: 9, z: 0, yaw: 0 });
  expect(bridge.setRoute).toHaveBeenCalledWith({ goal, waypoints: [via] });
  expect(bridge.engage).toHaveBeenCalledTimes(1);
  expect(car.plan).toEqual({ goal, waypoints: [via] });
});

test("a taxi that was standing with a route is put back without being set off", async () => {
  const { car, bridge } = carIn(routed);
  await car.setDestination(goal);
  bridge.clearRoute.mockImplementation(async () => {
    car.state = parked;
  });

  await car.putBack({ x: 9, y: 9, z: 0, yaw: 0 });

  expect(bridge.setRoute).toHaveBeenCalledWith({ goal, waypoints: [] });
  expect(bridge.engage).not.toHaveBeenCalled();
});
