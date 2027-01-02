import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test, vi } from "vitest";
import type { Game } from "./game.ts";
import { Games, UnknownGameError, USUAL_SETTINGS } from "./games.ts";
import { GameStore, type LiveSettings, type SavedGame } from "./store.ts";

const LIVE: LiveSettings = {
  traffic: "heavy",
  footfall: "some",
  signalsEnabled: false,
  level: "rush",
  automatic: false,
};

function setUp() {
  const store = new GameStore(join(mkdtempSync(join(tmpdir(), "steady-taxi-")), "games"));
  const opened: {
    saved: SavedGame;
    keepLive: (live: LiveSettings) => void;
    game: Game;
    inUse: boolean;
  }[] = [];
  const games = new Games(
    store,
    async (saved, keepLive) => {
      const entry = { saved, keepLive, inUse: true, game: {} as Game };
      entry.game = {
        id: saved.id,
        inUse: () => entry.inUse,
        announceRestart: vi.fn(),
        close: vi.fn(async () => {}),
      } as unknown as Game;
      opened.push(entry);
      return entry.game;
    },
    0,
  );
  return { store, games, opened };
}

test("a game is made with the usual settings unless others are chosen, and kept", async () => {
  const { store, games } = setUp();

  const usual = await games.create({ name: "Friday" });
  const chosen = await games.create({
    name: "Fast",
    settings: { ...USUAL_SETTINGS, timeScale: 2 },
  });

  expect(usual.id).not.toBe(chosen.id);
  expect(await games.info(usual.id)).toEqual({ id: usual.id, name: "Friday" });
  expect((await store.read(usual.id))?.settings).toEqual(USUAL_SETTINGS);
  expect((await store.read(chosen.id))?.settings.timeScale).toBe(2);
});

test("a game that was never made is not there, whatever is given as its id", async () => {
  const { games } = setUp();

  await expect(games.open("00000000-0000-4000-8000-000000000000")).rejects.toThrow(
    UnknownGameError,
  );
  await expect(games.info("../../package")).rejects.toThrow(UnknownGameError);
});

test("a game is brought to life once, however many ask for it", async () => {
  const { games, opened } = setUp();
  const { id } = await games.create({ name: "Friday" });

  const [first, second] = await Promise.all([games.open(id), games.open(id)]);

  expect(first).toBe(second);
  expect(opened).toHaveLength(1);
});

test("what is chosen while a game runs is kept for the next time it is opened", async () => {
  const { store, games, opened } = setUp();
  const { id } = await games.create({ name: "Friday" });
  await games.open(id);

  opened[0]!.keepLive(LIVE);

  await vi.waitFor(async () => expect((await store.read(id))?.live).toEqual(LIVE));
});

test("changed settings close the running game, and it opens again with them", async () => {
  const { games, opened } = setUp();
  const { id } = await games.create({ name: "Friday" });
  const before = await games.open(id);

  await games.change(id, { ...USUAL_SETTINGS, map: "grid-city" });
  await vi.waitFor(() => expect(before.close).toHaveBeenCalled());
  await games.open(id);

  expect(before.announceRestart).toHaveBeenCalled();
  expect(opened).toHaveLength(2);
  expect(opened[1]!.saved.settings.map).toBe("grid-city");
});

test("a game left alone for long enough is put away, and one in use is not", async () => {
  const { games, opened } = setUp();
  const busy = await games.open((await games.create({ name: "Busy" })).id);
  const quiet = await games.open((await games.create({ name: "Quiet" })).id);
  opened[1]!.inUse = false;

  await games.putAwayIdle(0, 1000);
  await games.putAwayIdle(999, 1000);
  expect(quiet.close).not.toHaveBeenCalled();
  await games.putAwayIdle(1000, 1000);

  expect(quiet.close).toHaveBeenCalled();
  expect(busy.close).not.toHaveBeenCalled();
});
