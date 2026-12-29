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

test("at a crossroads without lights the cars take turns instead of meeting in the middle", () => {
  const crossing = (
    id: number,
    from: [number, number],
    to: [number, number],
    junction: boolean,
  ): RoadLanelet => ({
    ...lane(id, 0, 0),
    centerline: [
      { x: from[0], y: from[1], z: 0 },
      { x: to[0], y: to[1], z: 0 },
    ],
    junction,
  });
  // Eastbound through lanes 1, 2, 3; northbound through 4, 5, 6; they cross at (110, 0).
  const crossroads = [
    crossing(1, [0, 0], [100, 0], false),
    crossing(2, [100, 0], [120, 0], true),
    crossing(3, [120, 0], [220, 0], false),
    crossing(4, [110, -85], [110, -10], false),
    crossing(5, [110, -10], [110, 10], true),
    crossing(6, [110, 10], [110, 110], false),
  ];
  let draws = 0;
  const cars = new Traffic(laneGraphOf(crossroads), [], idSource(), () => (draws++ % 2) / 2);
  cars.level = "heavy";
  const left = { east: false, north: false };
  let nearest = Infinity;

  for (let ms = 0; ms <= 180_000; ms += 200) {
    cars.tick(ms, [], []);
    const on = cars.objects;
    left.east ||= on.some((car) => car.x > 150);
    left.north ||= on.some((car) => car.y > 50);
    for (const a of on)
      for (const b of on)
        if (a.id < b.id) nearest = Math.min(nearest, Math.hypot(a.x - b.x, a.y - b.y));
  }

  expect(left).toEqual({ east: true, north: true });
  expect(nearest).toBeGreaterThan(2.5);
});

test("a car gives way to a taxi crossing its way through the junction", () => {
  const sideRoad: RoadLanelet = {
    ...lane(4, 0, 0),
    centerline: [
      { x: 110, y: -10, z: 0 },
      { x: 110, y: 10, z: 0 },
    ],
    junction: true,
  };
  const through = { ...lane(2, 100, 120), junction: true };
  const cars = new Traffic(
    laneGraphOf([lane(1, 0, 100), through, lane(3, 120, 220), sideRoad]),
    [],
    idSource(),
    () => 0,
  );
  cars.level = "light";
  const taxi = [{ x: 110, y: -5 }];

  for (let ms = 0; ms <= 30_000; ms += 200) cars.tick(ms, [], [], taxi);
  expect(Math.max(...xs(cars))).toBeLessThan(100);

  for (let ms = 30_200; ms <= 40_000; ms += 200) cars.tick(ms, [], []);
  expect(Math.max(...xs(cars))).toBeGreaterThan(120);
});

test("where two lanes run into one the cars take turns", () => {
  const from = (id: number, start: [number, number], end: [number, number]): RoadLanelet => ({
    ...lane(id, 0, 0),
    centerline: [
      { x: start[0], y: start[1], z: 0 },
      { x: end[0], y: end[1], z: 0 },
    ],
  });
  // Lane 2 is shorter by what a car covers between one entering and the next, so they meet.
  const merge = [from(1, [0, 0], [100, 0]), from(2, [26.2, -10], [100, 0]), lane(3, 100, 300)];
  let draws = 0;
  const cars = new Traffic(laneGraphOf(merge), [], idSource(), () => (draws++ % 2) / 2);
  cars.level = "heavy";
  let nearest = Infinity;
  let through = 0;

  for (let ms = 0; ms <= 120_000; ms += 200) {
    cars.tick(ms, [], []);
    const beyond = cars.objects.filter((car) => car.x > 100);
    through = Math.max(through, beyond.length);
    for (const a of beyond)
      for (const b of beyond)
        if (a.id < b.id) nearest = Math.min(nearest, Math.hypot(a.x - b.x, a.y - b.y));
  }

  expect(through).toBeGreaterThan(3);
  expect(nearest).toBeGreaterThan(4.4);
});

test("on a map with no way in, cars appear on empty road lanes and keep going round", () => {
  const side = (id: number, from: [number, number], to: [number, number]): RoadLanelet => ({
    ...lane(id, 0, 0),
    centerline: [
      { x: from[0], y: from[1], z: 0 },
      { x: to[0], y: to[1], z: 0 },
    ],
  });
  const block = [
    side(1, [0, 0], [100, 0]),
    side(2, [100, 0], [100, 100]),
    side(3, [100, 100], [0, 100]),
    side(4, [0, 100], [0, 0]),
  ];
  let draws = 0;
  const cars = new Traffic(laneGraphOf(block), [], idSource(), () => (draws++ % 4) / 4);
  cars.level = "light";
  let nearest = Infinity;

  for (let ms = 0; ms <= 120_000; ms += 200) {
    cars.tick(ms, [], []);
    for (const a of cars.objects)
      for (const b of cars.objects)
        if (a.id < b.id) nearest = Math.min(nearest, Math.hypot(a.x - b.x, a.y - b.y));
  }

  expect(cars.objects.length).toBeGreaterThan(2);
  expect(cars.objects.every((car) => car.speed > 0)).toBe(true);
  expect(nearest).toBeGreaterThan(4.4);
});
