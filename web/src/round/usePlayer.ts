import type { CityState, Player, RoundState } from "@steady-taxi/protocol";
import { useEffect, useState } from "react";
import { actFor, gameId, joinRound, leaveRound } from "../api.ts";

const STORED_AS = `steady-taxi-player-${gameId}`;
/** The name a car brought for somebody hands to the page it opens. */
const GIVEN_NAME = new URLSearchParams(location.search).get("name");

/** Who this browser joined as, and the start of the city it joined: a city started anew has forgotten its players. */
type Joined = { id: number; name: string; cityStartedAt: number };

function stored(): Joined | null {
  try {
    return JSON.parse(localStorage.getItem(STORED_AS) ?? "null") as Joined | null;
  } catch {
    return null;
  }
}

/** The player this browser is in the round, if it has joined, and the ways in and out. */
export function usePlayer(round: RoundState, city: CityState) {
  const [joined, setJoined] = useState(stored);
  const remember = (next: Joined | null) => {
    if (next) localStorage.setItem(STORED_AS, JSON.stringify(next));
    else localStorage.removeItem(STORED_AS);
    setJoined(next);
  };

  const player: Player | undefined =
    joined?.cityStartedAt === city.startedAt
      ? round.players.find((other) => other.id === joined.id)
      : undefined;

  useEffect(() => actFor(player?.id ?? null), [player?.id]);

  return {
    player,
    /** The name last joined with, to offer again. */
    lastName: GIVEN_NAME ?? joined?.name ?? "",
    join: async (name: string) => {
      const { id } = await joinRound(name);
      remember({ id, name, cityStartedAt: city.startedAt });
    },
    leave: async () => {
      if (player) await leaveRound(player.id);
      remember(joined && { ...joined, id: 0 });
    },
  };
}
