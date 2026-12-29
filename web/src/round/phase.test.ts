import type { Player, RoundState } from "@steady-taxi/protocol";
import { expect, test } from "vitest";
import { describePhase, phaseSecondsLeft } from "./phase.ts";

const player = (id: number, ready: boolean): Player => ({
  id,
  name: `P${id}`,
  color: "#fff",
  taxis: [id],
  ready,
});
const round = (changes: Partial<RoundState>): RoundState => ({
  phase: "lobby",
  players: [],
  level: "busy",
  automatic: true,
  phaseEndsAt: null,
  results: [],
  ...changes,
});

test("the lobby says how many are still to get ready", () => {
  expect(describePhase(round({}), null)).toBe("The lobby is open. Nobody has joined yet.");
  expect(describePhase(round({ players: [player(1, true), player(2, false)] }), null)).toBe(
    "In the lobby. The shift starts when everyone is ready: 1 to go.",
  );
});

test("a countdown counts in whole seconds, never below zero", () => {
  const counting = round({ phase: "countdown", phaseEndsAt: 9000 });

  expect(describePhase(counting, 2.2)).toBe("Everyone is ready. The shift starts in 3…");
  expect(describePhase(counting, -0.4)).toBe("Everyone is ready. The shift starts in 0…");
});

test("time left in a phase is in the viewer's seconds, whatever the speed of time", () => {
  expect(phaseSecondsLeft(round({ phaseEndsAt: 9000 }), 5000, 2)).toBe(2);
  expect(phaseSecondsLeft(round({}), 5000, 2)).toBeNull();
});

test("a city run by hand says so", () => {
  const byHand = round({ automatic: false, players: [player(1, true)] });

  expect(describePhase(byHand, null)).toBe("In the lobby. The city starts the shift by hand.");
  expect(describePhase({ ...byHand, phase: "results" }, null)).toBe(
    "The shift is over. The city opens the lobby by hand.",
  );
});
