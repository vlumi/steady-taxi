import type { GameInfo } from "@steady-taxi/protocol";

const STORED_AS = "steady-taxi-games";
const KEPT = 8;

/** The games this browser has been in, latest first. */
export function recentGames(): GameInfo[] {
  try {
    return JSON.parse(localStorage.getItem(STORED_AS) ?? "[]") as GameInfo[];
  } catch {
    return [];
  }
}

export function rememberGame(game: GameInfo) {
  const others = recentGames().filter((other) => other.id !== game.id);
  localStorage.setItem(STORED_AS, JSON.stringify([game, ...others].slice(0, KEPT)));
}

export function forgetGame(id: string) {
  localStorage.setItem(STORED_AS, JSON.stringify(recentGames().filter((other) => other.id !== id)));
}

/** The id of the game a pasted link or a bare id stands for, if it could be either. */
export function gameIdIn(text: string): string | null {
  const trimmed = text.trim();
  const id = URL.canParse(trimmed) ? new URL(trimmed).searchParams.get("game") : trimmed;
  return id && /^[0-9a-f-]{36}$/.test(id) ? id : null;
}
