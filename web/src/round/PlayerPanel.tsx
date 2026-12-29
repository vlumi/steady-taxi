import type { Player, RoundState, Taxi } from "@steady-taxi/protocol";
import { useState } from "react";
import { releaseTaxi, setReady, takeTaxi } from "../api.ts";
import { describePhase } from "./phase.ts";

type Run = (action: () => Promise<void>) => void;

/** The way into the round for a browser that has not joined it. */
export function JoinForm({
  lastName,
  join,
  run,
}: {
  lastName: string;
  join: (name: string) => Promise<void>;
  run: Run;
}) {
  const [name, setName] = useState(lastName);
  return (
    <form
      className="join"
      onSubmit={(event) => {
        event.preventDefault();
        run(() => join(name));
      }}
    >
      <label>
        Your name
        <input value={name} maxLength={24} onChange={(event) => setName(event.target.value)} />
      </label>
      <button className="primary" disabled={name.trim() === ""}>
        Join
      </button>
      <p className="hint">Joining gives you a colour and a taxi, if one is free.</p>
    </form>
  );
}

type Props = {
  player: Player;
  round: RoundState;
  taxis: Taxi[];
  /** Seconds until the countdown or the results run out, as the viewer's clock counts them. */
  secondsLeft: number | null;
  leave: () => Promise<void>;
  run: Run;
};

/** A player's place in the round: their taxis, the free ones they could take, and whether they are ready. */
export function PlayerPanel({ player, round, taxis, secondsLeft, leave, run }: Props) {
  const taken = new Set(round.players.flatMap((other) => other.taxis));
  const free = taxis.filter((taxi) => !taken.has(taxi.id));
  const inLobby = round.phase === "lobby" || round.phase === "countdown";
  const allPlaced = player.taxis.every(
    (id) => taxis.find((taxi) => taxi.id === id)?.car?.localization === "initialized",
  );

  return (
    <section className="player">
      <h2>
        <span className="dot" style={{ background: player.color }} /> {player.name}
        <button className="link" onClick={() => run(leave)}>
          Leave
        </button>
      </h2>
      <p className="hint">{describePhase(round, secondsLeft)}</p>
      {inLobby && (
        <>
          <div className="tools">
            {player.taxis.map((id) => (
              <button key={id} onClick={() => run(() => releaseTaxi(player.id, id))}>
                Give up taxi {id}
              </button>
            ))}
            {free.map(({ id }) => (
              <button key={id} onClick={() => run(() => takeTaxi(player.id, id))}>
                Take taxi {id}
              </button>
            ))}
          </div>
          <button
            className="wide primary"
            aria-pressed={player.ready}
            disabled={!player.ready && (player.taxis.length === 0 || !allPlaced)}
            onClick={() => run(() => setReady(player.id, !player.ready))}
          >
            {player.ready ? "Ready. Not ready after all?" : "Ready"}
          </button>
          {!player.ready && player.taxis.length === 0 && (
            <p className="hint">Every taxi is taken. Wait for one to be given up.</p>
          )}
          {!player.ready && player.taxis.length > 0 && !allPlaced && (
            <p className="hint">Place your taxi on the map, then say you are ready.</p>
          )}
        </>
      )}
    </section>
  );
}
