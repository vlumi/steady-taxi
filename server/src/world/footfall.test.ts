import { expect, test } from "vitest";
import type { Crosswalk } from "../map/crosswalks.ts";
import { Footfall } from "./footfall.ts";
import { World } from "./world.ts";

const flat = (x: number, y: number) => ({ x, y, z: 0 });
const crossing: Crosswalk = {
  id: 1,
  left: [flat(-1, 0), flat(-1, 8)],
  right: [flat(1, 0), flat(1, 8)],
  centerline: [flat(0, 0), flat(0, 8)],
};

function footfall(level: Footfall["level"], random = () => 0, mayCross = () => true) {
  const world = new World();
  const walkers = new Footfall(world, [crossing], mayCross, random);
  walkers.level = level;
  return { world, walkers };
}

test("nobody crosses while the level is none", () => {
  const { world, walkers } = footfall("none");

  walkers.tick(0);

  expect(world.objects).toEqual([]);
});

test("a pedestrian sets out from behind the kerb, then another after the interval", () => {
  const { world, walkers } = footfall("many");

  walkers.tick(0);
  expect(world.objects).toMatchObject([{ kind: "pedestrian", x: 0, y: -2 }]);

  walkers.tick(3999);
  expect(world.objects).toHaveLength(1);
  walkers.tick(4000);
  expect(world.objects).toHaveLength(2);
});

test("pedestrians cross in either direction", () => {
  const { world, walkers } = footfall("many", () => 0.9);

  walkers.tick(0);

  expect(world.objects).toMatchObject([{ x: 0, y: 10 }]);
});

test("a pedestrian who may not cross yet waits behind the kerb, then walks", () => {
  let open = false;
  const { world, walkers } = footfall(
    "many",
    () => 0,
    () => open,
  );
  walkers.tick(0);
  world.tick(3000);
  expect(world.objects).toMatchObject([{ x: 0, y: -2, speed: 0 }]);

  open = true;
  walkers.tick(3000);
  world.tick(5000);

  expect(world.objects[0]).toMatchObject({ speed: 1.3 });
  expect(world.objects[0]?.y).toBeCloseTo(0.6);
});

test("a waiting pedestrian who has been removed is forgotten", () => {
  let open = false;
  const { world, walkers } = footfall(
    "many",
    () => 0,
    () => open,
  );
  walkers.tick(0);
  world.removeNear({ x: 0, y: -2 }, 1);

  open = true;
  walkers.tick(1000);

  expect(world.objects).toEqual([]);
});
