import type { RoundState } from "@steady-taxi/protocol";
import { endShift, openLobby, setRoundAutomatic, setRoundLevel, startShift } from "../api.ts";
import { ChoiceRow } from "../controls/ChoiceRow.tsx";
import { describePhase } from "./phase.ts";

type Props = {
  round: RoundState;
  secondsLeft: number | null;
  run: (action: () => Promise<void>) => void;
};

/** The city's hand on the round: who is in it, the level, and the steps it can take itself. */
export function RoundControls({ round, secondsLeft, run }: Props) {
  return (
    <section className="round">
      <h2>The round</h2>
      <p className="hint">{describePhase(round, secondsLeft)}</p>
      <ul className="players">
        {round.players.map((player) => (
          <li key={player.id}>
            <span className="dot" style={{ background: player.color }} /> {player.name}
            <span>
              {player.taxis.length === 0 ? "no taxi" : `taxi ${player.taxis.join(", ")}`}
              {round.phase !== "shift" && (player.ready ? ", ready" : ", not ready")}
            </span>
          </li>
        ))}
      </ul>
      <ChoiceRow
        title="Level of the next shift"
        options={[
          { value: "quiet", label: "Quiet" },
          { value: "busy", label: "Busy" },
          { value: "rush", label: "Rush" },
        ]}
        chosen={round.level}
        onChoose={(level) => run(() => setRoundLevel(level))}
      />
      <ChoiceRow
        title="The city starts shifts and opens the lobby"
        options={[
          { value: true, label: "By itself" },
          { value: false, label: "By hand" },
        ]}
        chosen={round.automatic}
        onChoose={(enabled) => run(() => setRoundAutomatic(enabled))}
      />
      <div className="tools">
        {round.phase === "shift" ? (
          <button onClick={() => run(endShift)}>End the shift</button>
        ) : (
          <button onClick={() => run(startShift)}>Start the shift now</button>
        )}
        {round.phase === "results" && (
          <button onClick={() => run(openLobby)}>Open the lobby</button>
        )}
      </div>
    </section>
  );
}
