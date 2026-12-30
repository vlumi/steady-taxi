import type { CarState, Pose } from "@steady-taxi/protocol";
import { pino } from "pino";
import { expect, test, vi } from "vitest";
import type { Bridge } from "./bridge.ts";
import { NotReadyError } from "./car.ts";
import { parked } from "./carStates.ts";
import { Fleet } from "./fleet.ts";
import { Journeys } from "./journeys.ts";

const bridge = () =>
  ({
    initialize: vi.fn(async () => {}),
    setRoute: vi.fn(async () => {}),
    changeRoute: vi.fn(async () => {}),
    clearRoute: vi.fn(async () => {}),
    engage: vi.fn(async () => {}),
    stop: vi.fn(async () => {}),
    setDoors: vi.fn(async () => {}),
    syncObjects: vi.fn(async () => {}),
    showSignals: vi.fn(async () => {}),
  }) satisfies Bridge;

const stopAt = (x: number): Pose => ({ x, y: 0, z: 0, yaw: 0 });
const routed: CarState = { ...parked, routing: "set", autonomousAvailable: true };
const driving: CarState = { ...routed, operationMode: "autonomous", motion: "moving" };
const arrived: CarState = { ...parked, routing: "arrived" };

function setUp(state: CarState = parked) {
  const taxi = bridge();
  const fleet = new Fleet([taxi], () => 100);
  const car = fleet.car(1);
  car.state = state;
  const busy = new Set<number>();
  const journeys = new Journeys(fleet, (id) => busy.has(id), pino({ level: "silent" }));
  return { taxi, car, busy, journeys };
}

const settled = () => new Promise((resolve) => setTimeout(resolve, 0));

test("a taxi that has stood free is routed to its first stop at once, and set off", async () => {
  const { taxi, car, journeys } = setUp();
  journeys.tick(0);
  journeys.tick(5000);
  journeys.addStop(1, stopAt(50));

  journeys.tick(5100);
  await settled();

  expect(taxi.setRoute).toHaveBeenCalledWith({ goal: stopAt(50), waypoints: [] });
  expect(journeys.of(1).stops).toEqual([]);
  expect(taxi.engage).not.toHaveBeenCalled();

  car.state = routed;
  journeys.tick(5200);
  await settled();

  expect(taxi.engage).toHaveBeenCalledTimes(1);
});

test("stops added on the way wait their turn, and are driven to in order", async () => {
  const { taxi, car, journeys } = setUp(driving);
  journeys.addStop(1, stopAt(50));
  journeys.addStop(1, stopAt(80));

  journeys.tick(0);
  await settled();
  expect(taxi.setRoute).not.toHaveBeenCalled();

  car.state = arrived;
  journeys.tick(1000);
  journeys.tick(2000);
  await settled();
  expect(taxi.setRoute).not.toHaveBeenCalled();
  journeys.tick(3000);
  await settled();

  expect(taxi.setRoute).toHaveBeenLastCalledWith({ goal: stopAt(50), waypoints: [] });
  expect(journeys.of(1).stops).toEqual([stopAt(80)]);

  journeys.tick(3100);
  await settled();
  expect(taxi.setRoute).toHaveBeenCalledTimes(1);
});

test("a taxi that is busy where it stands is not sent on until it is done", async () => {
  const { taxi, busy, journeys } = setUp(arrived);
  journeys.addStop(1, stopAt(50));
  journeys.tick(0);
  busy.add(1);

  journeys.tick(4000);
  await settled();
  expect(taxi.setRoute).not.toHaveBeenCalled();

  busy.delete(1);
  journeys.tick(8000);
  journeys.tick(10_000);
  await settled();
  expect(taxi.setRoute).toHaveBeenCalledTimes(1);
});

test("a held taxi stops and stays until it is let go on", async () => {
  const { taxi, car, journeys } = setUp(driving);

  await journeys.hold(1);
  expect(taxi.stop).toHaveBeenCalled();
  expect(journeys.of(1).held).toBe(true);

  car.state = routed;
  journeys.tick(0);
  await settled();
  expect(taxi.engage).not.toHaveBeenCalled();

  journeys.resume(1);
  journeys.tick(100);
  await settled();
  expect(taxi.engage).toHaveBeenCalledTimes(1);
});

test("a stop the taxi cannot be routed to is kept and tried again later", async () => {
  const { taxi, journeys } = setUp();
  taxi.setRoute.mockRejectedValueOnce(new Error("no route"));
  journeys.tick(0);
  journeys.addStop(1, stopAt(50));

  journeys.tick(5000);
  await settled();
  expect(journeys.of(1).stops).toEqual([stopAt(50)]);
  journeys.tick(9000);
  await settled();
  expect(taxi.setRoute).toHaveBeenCalledTimes(1);

  journeys.tick(13_000);
  await settled();
  expect(taxi.setRoute).toHaveBeenCalledTimes(2);
  expect(journeys.of(1).stops).toEqual([]);
});

test("the last stop can be taken back, and clearing drops them all, the route and the hold", async () => {
  const { taxi, car, journeys } = setUp(driving);
  journeys.addStop(1, stopAt(50));
  journeys.addStop(1, stopAt(80));

  journeys.removeLastStop(1);
  expect(journeys.of(1).stops).toEqual([stopAt(50)]);

  await journeys.hold(1);
  car.state = routed;
  await journeys.clear(1);
  expect(journeys.of(1)).toEqual({ stops: [], held: false, trouble: null });
  expect(taxi.clearRoute).toHaveBeenCalled();
});

test("a taxi whose route is being cleared is not set off in the middle of it", async () => {
  const { taxi, journeys } = setUp(routed);
  let cleared = () => {};
  taxi.clearRoute.mockImplementationOnce(() => new Promise<void>((resolve) => (cleared = resolve)));

  const clearing = journeys.clear(1);
  await settled();
  journeys.tick(0);
  await settled();
  expect(taxi.engage).not.toHaveBeenCalled();

  cleared();
  await clearing;
});

test("a taxi that has not been placed takes no stops", () => {
  const { journeys } = setUp({ ...parked, localization: "uninitialized" });

  expect(() => journeys.addStop(1, stopAt(50))).toThrow(NotReadyError);
});

test("a taxi that stands on its route with nothing in its way is in trouble, until it moves again", () => {
  const { car, journeys } = setUp({ ...driving, motion: "stopped" });

  journeys.tick(0);
  journeys.tick(19_000);
  expect(journeys.of(1).trouble).toBeNull();
  journeys.tick(20_000);
  expect(journeys.of(1).trouble).toBe("It cannot get any further on this route.");

  car.state = driving;
  journeys.tick(21_000);
  expect(journeys.of(1).trouble).toBeNull();
});

test("something far ahead that a taxi is only approaching does not explain its standing", () => {
  const farAhead = { behavior: "traffic-signal", status: "approaching", distance: 120, x: 0, y: 0 };
  const { journeys } = setUp({
    ...driving,
    motion: "stopped",
    slowingFor: [farAhead] as CarState["slowingFor"],
  });

  journeys.tick(0);
  journeys.tick(20_000);

  expect(journeys.of(1).trouble).not.toBeNull();
});

test("a taxi waiting for something it names is not in trouble", () => {
  const waiting = { behavior: "traffic-signal", status: "stopped", distance: 0, x: 0, y: 0 };
  const { journeys } = setUp({
    ...driving,
    motion: "stopped",
    slowingFor: [waiting] as CarState["slowingFor"],
  });

  journeys.tick(0);
  journeys.tick(60_000);

  expect(journeys.of(1).trouble).toBeNull();
});

test("skipping drops the route of a taxi that has one, and it goes on to the stop after", async () => {
  const { taxi, car, journeys } = setUp({ ...driving, motion: "stopped" });
  journeys.addStop(1, stopAt(80));
  journeys.tick(0);
  journeys.tick(20_000);
  car.state = { ...routed, operationMode: "stop" };

  await journeys.skip(1);

  expect(taxi.clearRoute).toHaveBeenCalled();
  expect(journeys.of(1)).toMatchObject({ stops: [stopAt(80)], trouble: null });
});

test("skipping drops the next stop when no way was found to it", async () => {
  const { taxi, journeys } = setUp();
  taxi.setRoute.mockRejectedValueOnce(new Error("no route"));
  journeys.tick(0);
  journeys.addStop(1, stopAt(50));
  journeys.addStop(1, stopAt(80));
  journeys.tick(5000);
  await settled();
  expect(journeys.of(1).trouble).toBe("No way was found to its next stop.");

  await journeys.skip(1);

  expect(journeys.of(1)).toMatchObject({ stops: [stopAt(80)], trouble: null });
});
