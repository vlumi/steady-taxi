import type { SignalState } from "@steady-taxi/protocol";
import { expect, test } from "vitest";
import { laneGraphOf } from "../map/graph.ts";
import type { RoadLanelet } from "../map/lanelet2.ts";
import type { TrafficLight } from "../map/trafficLights.ts";
import { idSource } from "./ids.ts";
import { Traffic } from "./traffic.ts";

const lane = (id: number, fromX: number, toX: number): RoadLanelet => ({
  id,
  left: [],
  right: [],
  centerline: [
    { x: fromX, y: 0, z: 0 },
    { x: toX, y: 0, z: 0 },
  ],
  speedLimit: 10,
  turn: "straight",
  junction: false,
});

// One road: in by lane 1, through the junction lane 2, out by lane 3.
const road = [lane(1, 0, 100), lane(2, 100, 120), lane(3, 120, 220)];
const light: TrafficLight = {
  id: 9,
  stopLine: [],
  lamp: { x: 100, y: 5, z: 0 },
  laneletIds: [2],
  heading: 0,
};
const red: SignalState[] = [{ id: 9, color: "red" }];
const green: SignalState[] = [{ id: 9, color: "green" }];

function traffic(level: Traffic["level"] = "light") {
  const cars = new Traffic(laneGraphOf(road), [light], idSource(), () => 0);
  cars.level = level;
  return cars;
}

/** Ticks five times a second, as the world does. */
function run(
  cars: Traffic,
  fromSeconds: number,
  toSeconds: number,
  signals: SignalState[],
  others = [] as { x: number; y: number }[],
) {
  for (let ms = fromSeconds * 1000; ms <= toSeconds * 1000; ms += 200)
    cars.tick(ms, signals, others);
}

const xs = (cars: Traffic) => cars.objects.map((car) => car.x);

test("no cars drive while the level is none", () => {
  const cars = traffic("none");

  run(cars, 0, 10, green);

  expect(cars.objects).toEqual([]);
});

test("a car enters at the map's edge and drives the lane at its cruising speed", () => {
  const cars = traffic();

  run(cars, 0, 2.8, green);
  const first = cars.objects[0]!.id;
  run(cars, 3, 6, green);

  const car = cars.objects.find((other) => other.id === first);
  expect(car).toMatchObject({ kind: "car", y: 0, yaw: 0 });
  expect(car?.speed).toBeCloseTo(8.5);
  expect(car?.x).toBeGreaterThan(15);
});

test("cars carry on through the junction on green and leave at the map's end", () => {
  const cars = traffic();
  run(cars, 0, 2.8, green);
  const first = cars.objects[0]!.id;
  run(cars, 3, 40, green);

  expect(cars.objects.some((car) => car.id === first)).toBe(false);
});

test("a car waits at a red light and goes when it turns green", () => {
  const cars = traffic();

  run(cars, 0, 2.8, red);
  const first = cars.objects[0]!.id;
  const positionOf = () => cars.objects.find((car) => car.id === first)!;
  run(cars, 3, 30, red);

  expect(positionOf().speed).toBe(0);
  expect(positionOf().x).toBeGreaterThan(90);
  expect(positionOf().x).toBeLessThan(99);

  run(cars, 30.2, 36, green);
  expect(positionOf().x).toBeGreaterThan(105);
});

test("cars queue behind one another without touching", () => {
  const cars = traffic();

  run(cars, 0, 60, red);

  const queue = xs(cars).sort((a, b) => b - a);
  expect(queue.length).toBeGreaterThan(2);
  for (let i = 1; i < queue.length; i++) expect(queue[i - 1]! - queue[i]!).toBeGreaterThan(4.4 + 2);
});

test("a car stops for something standing in its lane, and ignores things beside the lane", () => {
  const blocked = traffic();
  const clear = traffic();

  run(blocked, 0, 2.8, green, [{ x: 60, y: 0.5 }]);
  run(clear, 0, 2.8, green, [{ x: 60, y: 6 }]);
  run(blocked, 3, 20, green, [{ x: 60, y: 0.5 }]);
  run(clear, 3, 6, green, [{ x: 60, y: 6 }]);

  expect(Math.max(...xs(blocked))).toBeLessThan(57);
  expect(Math.max(...xs(clear))).toBeGreaterThan(30);
});

test("cars keep entering until the level's number is on the road", () => {
  const cars = traffic("light");

  run(cars, 0, 120, red);

  expect(cars.objects.length).toBeLessThanOrEqual(6);
  expect(cars.objects.length).toBeGreaterThan(3);
});

test("turning traffic off clears the road", () => {
  const cars = traffic();
  run(cars, 0, 10, green);

  cars.level = "none";
  cars.tick(10_200, green, []);

  expect(cars.objects).toEqual([]);
});
