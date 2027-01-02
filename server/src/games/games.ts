import { randomUUID } from "node:crypto";
import type { CitySettings, GameInfo, NewGame } from "@steady-taxi/protocol";
import { SAMPLE_MAP } from "../map/library.ts";
import type { Game } from "./game.ts";
import type { GameStore, LiveSettings, SavedGame } from "./store.ts";

export class UnknownGameError extends Error {}

/** What a game's city starts with unless its maker chooses otherwise. */
export const USUAL_SETTINGS: CitySettings = {
  map: SAMPLE_MAP,
  timeScale: 1,
  speedLimitFactor: 1.67,
  speedLimitFloor: 30,
  addedCrossings: "all",
};

/** Long enough for the pages to be told that the city is starting again. */
const RESTART_DELAY_MS = 300;
/** A game nobody watches and no car is linked to is put away after this long. */
const IDLE_MS = 10 * 60_000;

type Open = (saved: SavedGame, keepLive: (live: LiveSettings) => void) => Promise<Game>;

/**
 * The games the server holds. Each is kept in the store, is brought to life when somebody
 * first asks for it, and is put away again when it has been left alone for a while.
 */
export class Games {
  private readonly running = new Map<string, { game: Promise<Game>; idleSince: number | null }>();
  private saving: Promise<unknown> = Promise.resolve();

  private readonly store: GameStore;
  private readonly bringToLife: Open;
  private readonly restartDelayMs: number;

  constructor(store: GameStore, bringToLife: Open, restartDelayMs = RESTART_DELAY_MS) {
    this.store = store;
    this.bringToLife = bringToLife;
    this.restartDelayMs = restartDelayMs;
  }

  async create({ name, settings }: NewGame): Promise<GameInfo> {
    const game = {
      id: randomUUID(),
      name,
      createdAt: Date.now(),
      settings: settings ?? USUAL_SETTINGS,
    };
    await this.store.write(game);
    return { id: game.id, name };
  }

  async info(id: string): Promise<GameInfo> {
    const { name } = await this.saved(id);
    return { id, name };
  }

  /** The game as it runs, brought to life first if it is not running. */
  open(id: string): Promise<Game> {
    const running = this.running.get(id);
    if (running) return running.game;
    const game = this.saved(id).then((saved) =>
      this.bringToLife(saved, (live) => void this.update(id, { live })),
    );
    this.running.set(id, { game, idleSince: null });
    game.catch(() => this.running.delete(id));
    return game;
  }

  /** Changes what a game's city starts with; a running one starts again, and its cars with it. */
  async change(id: string, settings: CitySettings) {
    await this.update(id, { settings });
    const running = this.running.get(id);
    if (!running) return;
    const game = await running.game;
    game.announceRestart();
    setTimeout(() => {
      if (this.running.get(id) === running) this.running.delete(id);
      void game.close();
    }, this.restartDelayMs);
  }

  /** Puts away the running games that have been left alone for long enough. */
  async putAwayIdle(now: number, idleMs = IDLE_MS) {
    for (const [id, running] of this.running) {
      const game = await running.game.catch(() => undefined);
      if (!game || game.inUse()) running.idleSince = null;
      else if (running.idleSince === null) running.idleSince = now;
      else if (now - running.idleSince >= idleMs) {
        this.running.delete(id);
        await game.close();
      }
    }
  }

  private async saved(id: string) {
    const saved = await this.store.read(id);
    if (!saved) throw new UnknownGameError("there is no such game");
    return saved;
  }

  /** Changes part of what is kept of a game; one change at a time, so that none is lost. */
  private update(id: string, changes: Partial<SavedGame>) {
    const done = this.saving.then(async () =>
      this.store.write({ ...(await this.saved(id)), ...changes }),
    );
    this.saving = done.catch(() => undefined);
    return done;
  }
}
