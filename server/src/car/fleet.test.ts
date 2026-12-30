import { expect, test, vi } from "vitest";
import type { Bridge } from "./bridge.ts";
import { parked } from "./carStates.ts";
import { Fleet, UnknownTaxiError } from "./fleet.ts";

const bridge = () => ({}) as Bridge;

function fleetOfTwo() {
  let id = 100;
  const fleet = new Fleet(
    [bridge(), bridge()],
    vi.fn(() => id++),
  );
  fleet.car(1).state = { ...parked, pose: { x: 0, y: 0, z: 0, yaw: 0 }, speed: 3 };
  fleet.car(2).state = { ...parked, pose: { x: 50, y: 0, z: 0, yaw: Math.PI / 2 } };
  return fleet;
}

test("taxis are numbered from one", () => {
  expect(fleetOfTwo().taxis.map((taxi) => taxi.id)).toEqual([1, 2]);
});

test("asking for a taxi that does not exist is an error", () => {
  expect(() => fleetOfTwo().car(3)).toThrow(UnknownTaxiError);
});

test("a taxi perceives the others as cars centred on their bodies", () => {
  const [seen] = fleetOfTwo().seenBy(2);

  expect(seen).toMatchObject({ id: 100, kind: "car", y: 0, speed: 3, length: 4.89 });
  expect(seen?.x).toBeCloseTo(1.345);
});

test("a taxi that has not been placed is not there to be seen", () => {
  const fleet = fleetOfTwo();
  fleet.car(1).state = { ...parked, localization: "uninitialized" };

  expect(fleet.seenBy(2)).toEqual([]);
});

test("a taxi that joins takes the lowest number free, also one a taxi has left", () => {
  const fleet = fleetOfTwo();

  expect(fleet.add(bridge()).id).toBe(3);
  fleet.remove(2);
  expect(fleet.add(bridge()).id).toBe(2);
  expect(fleet.taxis.map((taxi) => taxi.id)).toEqual([1, 2, 3]);
});
