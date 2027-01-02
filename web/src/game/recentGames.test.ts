import { expect, test } from "vitest";
import { gameIdIn } from "./recentGames.ts";

const ID = "3f2b8c1e-5a4d-4e6f-9b7a-0c1d2e3f4a5b";

test("a game is found in its link, in its city's link and in its bare id", () => {
  expect(gameIdIn(`http://192.168.1.20:3000/?game=${ID}`)).toBe(ID);
  expect(gameIdIn(`http://192.168.1.20:3000/?game=${ID}&city`)).toBe(ID);
  expect(gameIdIn(`  ${ID}\n`)).toBe(ID);
});

test("text that is neither a game's link nor an id stands for none", () => {
  expect(gameIdIn("http://192.168.1.20:3000/")).toBeNull();
  expect(gameIdIn("Friday")).toBeNull();
  expect(gameIdIn("")).toBeNull();
});
