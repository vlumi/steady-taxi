import { expect, test } from "vitest";
import { gameClock } from "./clock.ts";

test("the game's clock starts at the real time and runs faster by its scale", () => {
  let real = 1_000_000;
  const clock = gameClock(2, () => real);
  expect(clock.now()).toBe(1_000_000);

  real += 3_000;

  expect(clock.now()).toBe(1_006_000);
});

test("at a scale of one it is the real time", () => {
  let real = 500;
  const clock = gameClock(1, () => real);

  real = 900;

  expect(clock.now()).toBe(900);
});
