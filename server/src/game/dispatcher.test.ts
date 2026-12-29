import type { CarState } from "@steady-taxi/protocol";
import { pino } from "pino";
import { expect, test, vi } from "vitest";
import type { Bridge } from "../car/bridge.ts";
import { parked } from "../car/carStates.ts";
import { Fleet } from "../car/fleet.ts";
import { distance } from "../map/geometry.ts";
import type { RoadLanelet } from "../map/lanelet2.ts";
import { idSource } from "../world/ids.ts";
import { Dispatcher } from "./dispatcher.ts";
import { DEFAULT_RULES, everyLevel, Shift } from "./shift.ts";

const lane = (id: number, y: number): RoadLanelet => ({
  id,
  left: [],
  right: [],
  centerline: [
    { x: 0, y, z: 0 },
    { x: 100, y, z: 0 },
  ],
  speedLimit: 10,
  turn: "straight",
  junction: false,
});
const rules = {
  ...DEFAULT_RULES,
  boarding: 2,
  spawnEvery: [30, 30] as [number, number],
  hurriedShare: 0,
  kerbShare: 0,
};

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

const at = (x: number, y: number, more: Partial<CarState> = {}): CarState => ({
  ...parked,
  pose: { x, y, z: 0, yaw: 0 },
  autonomousAvailable: true,
  ...more,
});

/** Two taxis, and a shift whose requests are picked up at (25, 0) and set down at (25, 500). */
function setUp() {
  const bridges = [bridge(), bridge()];
  const fleet = new Fleet(bridges, idSource());
  const draws = [0, 0, 0.5, 0, 0];
  let next = 0;
  const shift = new Shift(
    [lane(1, 0), lane(2, 500)],
    distance,
    everyLevel({ ...rules, minRideDistance: 400 }),
    () => draws[next++ % draws.length]!,
  );
  const dispatcher = new Dispatcher(
    fleet,
    shift,
    (point) => ({ ...point, z: 0, yaw: 0 }),
    distance,
    pino({ level: "silent" }),
  );
  const stand = (taxi: number, state: CarState, now: number) => {
    fleet.car(taxi).state = state;
    shift.tick(taxi, state, now);
  };
  return { bridges, fleet, shift, dispatcher, stand };
}

const settled = () => new Promise((resolve) => setTimeout(resolve, 0));

test("a free taxi the dispatcher drives is sent to the waiting passenger and set off", async () => {
  const { bridges, shift, dispatcher, stand } = setUp();
  shift.start(0);
  stand(1, at(80, 0), 0);
  dispatcher.setDriving(1, true);

  dispatcher.tick(0);
  dispatcher.tick(1000);
  expect(bridges[0]!.setRoute).not.toHaveBeenCalled();
  dispatcher.tick(2000);
  await settled();

  expect(bridges[0]!.setRoute).toHaveBeenCalledWith({
    goal: { x: 25, y: 0, z: 0, yaw: 0 },
    waypoints: [],
  });
  expect(bridges[0]!.engage).not.toHaveBeenCalled();

  stand(1, at(80, 0, { routing: "set" }), 2200);
  dispatcher.tick(2200);
  await settled();

  expect(bridges[0]!.engage).toHaveBeenCalledTimes(1);
});

test("a taxi it does not drive, or one on its way, is left alone", async () => {
  const { bridges, shift, dispatcher, stand } = setUp();
  shift.start(0);
  stand(1, at(80, 0), 0);
  stand(2, at(90, 0, { routing: "set", operationMode: "autonomous", motion: "moving" }), 0);
  dispatcher.setDriving(2, true);

  dispatcher.tick(0);
  dispatcher.tick(5000);
  await settled();

  expect(bridges[0]!.setRoute).not.toHaveBeenCalled();
  expect(bridges[1]!.changeRoute).not.toHaveBeenCalled();
});

test("two dispatched taxis do not go for the same passenger", async () => {
  const { bridges, shift, dispatcher, stand } = setUp();
  shift.start(0);
  stand(1, at(80, 0), 0);
  stand(2, at(90, 0), 0);
  dispatcher.setDriving(1, true);
  dispatcher.setDriving(2, true);

  dispatcher.tick(0);
  dispatcher.tick(2000);
  await settled();

  expect(bridges[0]!.setRoute).toHaveBeenCalled();
  expect(bridges[1]!.setRoute).not.toHaveBeenCalled();
});

test("with its passenger aboard a taxi is sent to their drop-off", async () => {
  const { bridges, shift, dispatcher, stand } = setUp();
  shift.start(0);
  dispatcher.setDriving(1, true);
  for (let s = 0; s <= 2; s++) stand(1, at(25, 0), s * 1000);
  expect(shift.snapshot.rides[0]?.status).toBe("riding");

  for (let s = 3; s <= 9; s++) {
    stand(1, at(25, 0), s * 1000);
    dispatcher.tick(s * 1000);
  }
  await settled();

  expect(bridges[0]!.setRoute).toHaveBeenLastCalledWith({
    goal: { x: 25, y: 500, z: 0, yaw: 0 },
    waypoints: [],
  });
});

test("nothing is dispatched outside a shift", async () => {
  const { bridges, fleet, dispatcher } = setUp();
  fleet.car(1).state = at(80, 0);
  dispatcher.setDriving(1, true);

  dispatcher.tick(0);
  dispatcher.tick(5000);
  await settled();

  expect(bridges[0]!.setRoute).not.toHaveBeenCalled();
});

test("a taxi whose passenger gives up on the way is sent on to the next one", async () => {
  const { bridges, shift, dispatcher, stand } = setUp();
  shift.start(0);
  dispatcher.setDriving(1, true);
  stand(1, at(900, 0), 0);
  dispatcher.tick(0);
  dispatcher.tick(2000);
  await settled();
  const driving = at(800, 0, { routing: "set", operationMode: "autonomous", motion: "moving" });
  stand(1, driving, 30_000);
  dispatcher.tick(30_000);
  await settled();
  expect(bridges[0]!.changeRoute).not.toHaveBeenCalled();

  const gaveUpAt = shift.snapshot.rides[0]!.expiresAt;
  stand(1, driving, gaveUpAt);
  expect(shift.snapshot.rides.map((ride) => ride.id)).not.toContain(1);
  dispatcher.tick(gaveUpAt);
  await settled();

  expect(bridges[0]!.changeRoute).toHaveBeenCalledWith({
    goal: { x: 25, y: 0, z: 0, yaw: 0 },
    waypoints: [],
  });
});
