import { expect, test } from "vitest";
import { World } from "./world.ts";

const at = (x: number, y: number) => ({ x, y, z: 0, yaw: 0 });

test("a placed object stands still with its kind's size", () => {
  const world = new World();

  const car = world.place("car", at(5, 5));

  expect(car).toMatchObject({ id: 1, kind: "car", x: 5, y: 5, speed: 0, length: 4.4 });
  expect(world.objects).toEqual([car]);
});

test("removing takes the nearest object within reach", () => {
  const world = new World();
  world.place("car", at(0, 0));
  const near = world.place("pedestrian", at(10, 0));

  expect(world.removeNear({ x: 8, y: 0 }, 5)).toEqual(near);
  expect(world.objects.map((object) => object.id)).toEqual([1]);
});

test("removing does nothing when no object is within reach", () => {
  const world = new World();
  world.place("car", at(0, 0));

  expect(world.removeNear({ x: 50, y: 0 }, 5)).toBeUndefined();
  expect(world.objects).toHaveLength(1);
});

test("clearing empties the world, and ids are not reused", () => {
  const world = new World();
  world.place("car", at(0, 0));

  world.clear();

  expect(world.objects).toEqual([]);
  expect(world.place("car", at(0, 0)).id).toBe(2);
});
