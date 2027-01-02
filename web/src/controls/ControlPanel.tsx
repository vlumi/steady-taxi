import type { Taxi } from "@steady-taxi/protocol";
import { clearObjects, gameLink, setDispatched } from "../api.ts";
import type { ReactNode } from "react";
import { Invitation } from "../game/Invitation.tsx";
import { ChoiceRow } from "./ChoiceRow.tsx";
import { JourneyButtons } from "./JourneyButtons.tsx";
import { StatusList } from "./StatusList.tsx";
import { ToolPicker } from "./ToolPicker.tsx";
import type { Tool } from "./tools.ts";

type Props = {
  /** The fleet's taxi ids, and the one the panel is about. */
  fleet: number[];
  taxi: Taxi | null;
  /** The player's way into the round, and their place in it. */
  lobby: ReactNode;
  timeScale: number;
  shiftRunning: boolean;
  onPickTaxi: (id: number) => void;
  obstacles: number;
  tool: Tool;
  onPick: (tool: Tool) => void;
  run: (action: () => Promise<void>) => void;
  error: string | null;
  /** What the game is called. */
  title: string;
  children?: ReactNode;
};

export function ControlPanel({
  fleet,
  taxi,
  lobby,
  timeScale,
  shiftRunning,
  onPickTaxi,
  obstacles,
  tool,
  onPick,
  run,
  error,
  title,
  children,
}: Props) {
  const car = taxi?.car ?? null;
  return (
    <aside className="panel">
      <h1>{title || "Steady Taxi"}</h1>
      {lobby}
      {taxi && car ? (
        <>
          {fleet.length > 1 && (
            <ChoiceRow
              title="Taxi"
              options={fleet.map((id) => ({ value: String(id), label: `Taxi ${id}` }))}
              chosen={String(taxi.id)}
              onChoose={(id) => onPickTaxi(Number(id))}
            />
          )}
          <ToolPicker
            car={car}
            plan={taxi.plan}
            shiftRunning={shiftRunning}
            tool={tool}
            onPick={onPick}
          />
          {obstacles > 0 && (
            <button className="wide" onClick={() => run(clearObjects)}>
              Remove all {obstacles} obstacles
            </button>
          )}
          <JourneyButtons taxi={taxi} car={car} run={run} />
          <ChoiceRow
            title="During a shift, driven by"
            options={[
              { value: false, label: "You" },
              { value: true, label: "The dispatcher" },
            ]}
            chosen={taxi.dispatched}
            onChoose={(enabled) => run(() => setDispatched(taxi.id, enabled))}
          />
          <StatusList car={car} eta={taxi.eta} journey={taxi.journey} timeScale={timeScale} />
          {children}
        </>
      ) : (
        taxi && <p className="hint">Waiting for the taxi to connect…</p>
      )}
      <Invitation />
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <p className="hint">
        <a href={gameLink("city")}>The city: traffic, lights and settings</a>
      </p>
    </aside>
  );
}
