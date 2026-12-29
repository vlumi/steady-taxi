import type { RoundState } from "@steady-taxi/protocol";

/** Where the round stands, in a sentence. */
export function describePhase(round: RoundState, secondsLeft: number | null) {
  const count = secondsLeft === null ? "" : ` ${Math.max(0, Math.ceil(secondsLeft))}`;
  switch (round.phase) {
    case "lobby": {
      const waiting = round.players.filter((player) => !player.ready).length;
      if (round.players.length === 0) return "The lobby is open. Nobody has joined yet.";
      if (!round.automatic) return "In the lobby. The city starts the shift by hand.";
      return waiting === 0
        ? "Everyone is ready."
        : `In the lobby. The shift starts when everyone is ready: ${waiting} to go.`;
    }
    case "countdown":
      return `Everyone is ready. The shift starts in${count}…`;
    case "shift":
      return "The shift is under way.";
    case "results":
      return secondsLeft === null
        ? "The shift is over. The city opens the lobby by hand."
        : `The shift is over. The lobby opens in${count}…`;
  }
}

/** Seconds of the viewer's own time until the phase runs out, if it is running out. */
export function phaseSecondsLeft(round: RoundState, now: number, timeScale: number) {
  return round.phaseEndsAt === null ? null : (round.phaseEndsAt - now) / 1000 / timeScale;
}
