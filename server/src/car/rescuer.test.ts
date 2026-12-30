import type { CarState } from "@steady-taxi/protocol";
import { pino } from "pino";
import { expect, test, vi } from "vitest";
import type { RoadLanelet } from "../map/lanelet2.ts";
import { idSource } from "../world/ids.ts";
import type { Bridge } from "./bridge.ts";
import { parked } from "./carStates.ts";
import { Fleet } from "./fleet.ts";
import { Rescuer } from "./rescuer.ts";

const lane: RoadLanelet = {
  id: 7,
  left: [],
  right: [],
  centerline: [
    { x: 0, y: 0, z: 1 },
    { x: 100, y: 0, z: 1 },
  ],
  speedLimit: 10,
  turn: "straight",
  junction: false,
};

const nextLine = [
  { x: 100, y: 0, z: 1 },
  { x: 100, y: 50, z: 1 },
];

const standingAt = (y: number, more: Partial<CarState> = {}): CarState => ({
  ...parked,
  pose: { x: 40, y, z: 1, yaw: 0.3 },
  routing: "set",
  operationMode: "autonomous",
  routeLanelets: [7],
  ...more,
});

function setUp(state: CarState, stuck = false) {
  const fleet = new Fleet([{} as Bridge], idSource());
  const car = fleet.car(1);
  car.state = state;
  const putBack = vi.spyOn(car, "putBack").mockResolvedValue();
  return {
    car,
    putBack,
    rescuer: new Rescuer(
      fleet,
      [lane, { ...lane, id: 8, centerline: nextLine }],
      () => stuck,
      pino({ level: "silent" }),
    ),
  };
}

test("a taxi standing well off its route is put back at the nearest point on it, once it has stood a while", () => {
  const { putBack, rescuer } = setUp(standingAt(5));

  rescuer.tick(0);
  rescuer.tick(2000);
  expect(putBack).not.toHaveBeenCalled();
  rescuer.tick(3000);

  expect(putBack).toHaveBeenCalledWith({ x: 40, y: 0, z: 1, yaw: 0 });
});

test("a taxi on its route, moving, or with no route is left alone", () => {
  for (const state of [
    standingAt(1.5),
    standingAt(5, { motion: "moving" }),
    standingAt(5, { routing: "arrived" }),
    standingAt(5, { routeLanelets: [] }),
  ]) {
    const { putBack, rescuer } = setUp(state);

    rescuer.tick(0);
    rescuer.tick(10_000);

    expect(putBack).not.toHaveBeenCalled();
  }
});

test("a taxi is not put back twice while the first try is under way", () => {
  const { putBack, rescuer } = setUp(standingAt(5));
  putBack.mockReturnValue(new Promise(() => {}));

  rescuer.tick(0);
  rescuer.tick(3000);
  rescuer.tick(9000);

  expect(putBack).toHaveBeenCalledTimes(1);
});

test("a taxi stuck on its route is lifted a little further along it, into the next lane if need be", () => {
  const stuckAt = (x: number) => {
    const { putBack, rescuer } = setUp(
      standingAt(0, { pose: { x, y: 0, z: 1, yaw: 0 }, routeLanelets: [7, 8] }),
      true,
    );
    rescuer.tick(0);
    rescuer.tick(3000);
    return putBack.mock.calls[0]![0];
  };

  expect(stuckAt(40)).toEqual({ x: 48, y: 0, z: 1, yaw: 0 });
  expect(stuckAt(97)).toEqual({ x: 100, y: 5, z: 1, yaw: Math.PI / 2 });
});
