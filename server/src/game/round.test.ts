import type { ShiftLevel, ShiftState } from "@steady-taxi/protocol";
import { expect, test } from "vitest";
import { NotNowError, Round, UnknownPlayerError } from "./round.ts";

const timing = { countdown: 5000, results: 20_000, waitForUnready: 60_000 };

/** A city with three taxis, of which the first two stand placed, and a shift that can be begun and ended. */
function city() {
  const placed = new Set([1, 2]);
  const shift = { running: false, takings: {} } as ShiftState;
  const begun: { level: ShiftLevel; at: number }[] = [];
  const round = new Round(
    {
      taxis: () => [1, 2, 3],
      isPlaced: (taxi) => placed.has(taxi),
      shift: () => shift,
      beginShift: (level, at) => {
        begun.push({ level, at });
        shift.running = true;
      },
    },
    timing,
  );
  return { round, shift, begun, placed };
}

test("players who join get a colour each and the next free taxi", () => {
  const { round } = city();

  const ann = round.join("Ann");
  const bo = round.join("Bo");

  expect(ann).toMatchObject({ id: 1, name: "Ann", taxis: [1], ready: false });
  expect(bo).toMatchObject({ id: 2, taxis: [2] });
  expect(bo.color).not.toBe(ann.color);
  expect(round.snapshot).toMatchObject({ phase: "lobby", players: [ann, bo] });
});

test("a taxi taken by one player is no longer another's, and one let go is free for the next", () => {
  const { round } = city();
  const ann = round.join("Ann");
  const bo = round.join("Bo");

  round.take(ann.id, 2);
  expect(round.snapshot.players.map((player) => player.taxis)).toEqual([[1, 2], []]);

  round.release(ann.id, 1);
  expect(round.join("Cy").taxis).toEqual([1]);
  expect(() => round.take(bo.id, 9)).toThrow(NotNowError);
});

test("a player is ready only with a taxi, and with all of theirs on the map", () => {
  const { round, placed } = city();
  const ann = round.join("Ann");
  round.take(ann.id, 3);

  expect(() => round.setReady(ann.id, true)).toThrow("place your taxis on the map first");
  placed.add(3);
  round.setReady(ann.id, true);
  expect(round.snapshot.players[0]?.ready).toBe(true);

  round.release(ann.id, 1);
  round.release(ann.id, 3);
  expect(() => round.setReady(ann.id, true)).toThrow("take a taxi first");
  expect(() => round.setReady(99, true)).toThrow(UnknownPlayerError);
});

test("when everyone is ready a countdown leads into the shift at the chosen level", () => {
  const { round, begun } = city();
  const ann = round.join("Ann");
  const bo = round.join("Bo");
  round.level = "rush";
  round.setReady(ann.id, true);
  round.tick(1000);
  expect(round.snapshot.phase).toBe("lobby");

  round.setReady(bo.id, true);
  round.tick(2000);
  expect(round.snapshot).toMatchObject({ phase: "countdown", phaseEndsAt: 7000 });
  round.tick(6900);
  expect(begun).toEqual([]);

  round.tick(7000);
  expect(begun).toEqual([{ level: "rush", at: 7000 }]);
  expect(round.snapshot).toMatchObject({ phase: "shift", phaseEndsAt: null });
});

test("the countdown is called off when somebody is no longer ready, or somebody new joins", () => {
  const { round, begun } = city();
  const ann = round.join("Ann");
  round.setReady(ann.id, true);
  round.tick(0);
  expect(round.snapshot.phase).toBe("countdown");

  round.join("Bo");
  round.tick(1000);

  expect(round.snapshot.phase).toBe("lobby");
  expect(round.snapshot.players[0]?.ready).toBe(true);
  round.tick(10_000);
  expect(begun).toEqual([]);
});

test("after the shift the results stand, best first, and then the lobby opens with nobody ready", () => {
  const { round, shift } = city();
  const ann = round.join("Ann");
  const bo = round.join("Bo");
  round.setReady(ann.id, true);
  round.setReady(bo.id, true);
  round.tick(0);
  round.tick(5000);

  shift.takings = {
    1: { earnings: 5, delivered: 1 },
    2: { earnings: 12, delivered: 2 },
    3: { earnings: 4, delivered: 1 },
  };
  shift.running = false;
  round.tick(100_000);

  expect(round.snapshot).toMatchObject({ phase: "results", phaseEndsAt: 120_000 });
  expect(round.snapshot.results).toEqual([
    { name: "Bo", color: bo.color, earnings: 12, delivered: 2 },
    { name: "Ann", color: ann.color, earnings: 5, delivered: 1 },
    { name: "Nobody's taxis", color: "#9aa7b8", earnings: 4, delivered: 1 },
  ]);
  expect(() => round.setReady(ann.id, true)).toThrow("wait for the lobby");

  round.tick(120_000);
  expect(round.snapshot.phase).toBe("lobby");
  expect(round.snapshot.players.map((player) => player.ready)).toEqual([false, false]);
  expect(round.snapshot.results).toHaveLength(3);
});

test("those who stay unready too long after another is ready are left out", () => {
  const { round } = city();
  const ann = round.join("Ann");
  round.join("Bo");
  round.setReady(ann.id, true);
  round.tick(0);
  round.tick(59_000);
  expect(round.snapshot.players).toHaveLength(2);

  round.tick(60_000);
  expect(round.snapshot.players.map((player) => player.name)).toEqual(["Ann"]);
  round.tick(60_200);
  expect(round.snapshot.phase).toBe("countdown");
});

test("with the city not running itself, nothing starts until it is started by hand", () => {
  const { round, begun, shift } = city();
  round.automatic = false;
  const ann = round.join("Ann");
  round.setReady(ann.id, true);
  round.tick(0);
  round.tick(60_000);
  expect(round.snapshot.phase).toBe("lobby");

  round.start(61_000);
  expect(begun).toEqual([{ level: "busy", at: 61_000 }]);
  expect(() => round.start(62_000)).toThrow("a shift is already under way");
  expect(() => round.toLobby()).toThrow("the shift is still under way");

  shift.running = false;
  round.tick(70_000);
  expect(round.snapshot).toMatchObject({ phase: "results", phaseEndsAt: null });
  round.toLobby();
  expect(round.snapshot.phase).toBe("lobby");
});

test("a shift started some other way is still the round's shift", () => {
  const { round, shift } = city();
  shift.running = true;

  round.tick(0);

  expect(round.snapshot.phase).toBe("shift");
});

test("a player who leaves frees their taxi", () => {
  const { round } = city();
  const ann = round.join("Ann");

  round.leave(ann.id);

  expect(round.snapshot.players).toEqual([]);
  expect(round.join("Bo").taxis).toEqual([1]);
});

test("a taxi brought for a player by name is theirs when they join, and nobody else's by default", () => {
  const { round } = city();
  round.taxiJoined(2, "Ann");
  round.taxiJoined(1, "Bo");

  const cy = round.join("Cy");
  const ann = round.join("ann ");

  expect(cy.taxis).toEqual([3]);
  expect(ann.taxis).toEqual([2]);
});

test("a taxi brought for a player who has already joined goes to them at once", () => {
  const { round } = city();
  const ann = round.join("Ann");
  round.release(ann.id, 1);

  round.taxiJoined(3, "Ann");

  expect(round.snapshot.players[0]!.taxis).toEqual([3]);
});

test("a taxi that leaves is nobody's, and a player left with none is no longer ready", () => {
  const { round } = city();
  const ann = round.join("Ann");
  round.setReady(ann.id, true);

  round.taxiLeft(1);

  expect(round.snapshot.players[0]).toMatchObject({ taxis: [], ready: false });
});
