import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { CitySettings, FootfallLevel, ShiftLevel, TrafficLevel } from "@steady-taxi/protocol";

/** What can be changed while a game runs, kept so that it goes on the same way next time. */
export type LiveSettings = {
  traffic: TrafficLevel;
  footfall: FootfallLevel;
  signalsEnabled: boolean;
  level: ShiftLevel;
  automatic: boolean;
};

/** A game as it is kept between the times it is played. */
export type SavedGame = {
  id: string;
  name: string;
  createdAt: number;
  settings: CitySettings;
  live?: Partial<LiveSettings>;
};

/** What a game's id looks like; nothing else is taken for one, so an id is safe in a file's name. */
export const GAME_ID = "^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$";

/** The games, one file each in a directory. */
export class GameStore {
  private readonly directory: string;

  constructor(directory: string) {
    this.directory = directory;
  }

  async read(id: string): Promise<SavedGame | undefined> {
    if (!new RegExp(GAME_ID).test(id)) return undefined;
    try {
      return JSON.parse(await readFile(this.fileOf(id), "utf8")) as SavedGame;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
      throw error;
    }
  }

  async write(game: SavedGame) {
    await mkdir(this.directory, { recursive: true });
    await writeFile(this.fileOf(game.id), JSON.stringify(game, null, 2) + "\n");
  }

  private fileOf(id: string) {
    return join(this.directory, `${id}.json`);
  }
}
