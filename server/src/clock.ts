/**
 * The game's clock, in milliseconds since the epoch. It starts at the real
 * time and runs `scale` times as fast, in step with the cars' simulators.
 */
export type GameClock = { scale: number; now: () => number };

export function gameClock(scale: number, realNow: () => number = Date.now): GameClock {
  const started = realNow();
  return { scale, now: () => started + (realNow() - started) * scale };
}
