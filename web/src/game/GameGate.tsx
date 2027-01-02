import type { GameInfo } from "@steady-taxi/protocol";
import { useEffect, useState, type ReactNode } from "react";
import { fetchGame } from "../api.ts";
import { forgetGame, rememberGame } from "./recentGames.ts";

/** Lets a game's pages show only once the server has said there is such a game. */
export function GameGate({ id, children }: { id: string; children: ReactNode }) {
  const [game, setGame] = useState<GameInfo | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchGame(id).then(
      (found) => {
        if (found) rememberGame(found);
        else forgetGame(id);
        setGame(found);
      },
      (cause: Error) => setError(cause.message),
    );
  }, [id]);

  useEffect(() => {
    if (game) document.title = `${game.name}: Steady Taxi`;
  }, [game]);

  if (game) return children;
  return (
    <main data-theme="night">
      <aside className="panel">
        <h1>Steady Taxi</h1>
        {error ? (
          <p className="error" role="alert">
            {error}
          </p>
        ) : (
          <p className="hint">
            {game === null ? "There is no such game on this server." : "Opening the game…"}
          </p>
        )}
        <p className="hint">
          <a href={location.pathname}>Make or join another game</a>
        </p>
      </aside>
    </main>
  );
}
