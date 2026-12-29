import type { FootfallLevel, Taxi, TrafficLevel } from "@steady-taxi/protocol";
import { clearObjects, setDispatched } from "../api.ts";
import { WorldSettings } from "../world/WorldSettings.tsx";
import type { ReactNode } from "react";
import { ChoiceRow } from "./ChoiceRow.tsx";
import { JourneyButtons } from "./JourneyButtons.tsx";
import { StatusList } from "./StatusList.tsx";
import { ToolPicker } from "./ToolPicker.tsx";
import type { Tool } from "./tools.ts";

type Props = {
  /** The fleet's taxi ids, and the one the panel is about. */
  fleet: number[];
  taxi: Taxi | null;
  timeScale: number;
  shiftRunning: boolean;
  onPickTaxi: (id: number) => void;
  obstacles: number;
  footfall: FootfallLevel;
  traffic: TrafficLevel;
  signalsEnabled: boolean;
  tool: Tool;
  onPick: (tool: Tool) => void;
  run: (action: () => Promise<void>) => void;
  error: string | null;
  children?: ReactNode;
};

export function ControlPanel({
  fleet,
  taxi,
  timeScale,
  shiftRunning,
  onPickTaxi,
  obstacles,
  footfall,
  traffic,
  signalsEnabled,
  tool,
  onPick,
  run,
  error,
  children,
}: Props) {
  const car = taxi?.car ?? null;
  return (
    <aside className="panel">
      <h1>Steady Taxi</h1>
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
          <JourneyButtons taxi={taxi.id} car={car} run={run} />
          <ChoiceRow
            title="During a shift, driven by"
            options={[
              { value: false, label: "You" },
              { value: true, label: "The dispatcher" },
            ]}
            chosen={taxi.dispatched}
            onChoose={(enabled) => run(() => setDispatched(taxi.id, enabled))}
          />
          <StatusList car={car} eta={taxi.eta} timeScale={timeScale} />
          <details>
            <summary>Around the taxi</summary>
            <WorldSettings
              traffic={traffic}
              footfall={footfall}
              signalsEnabled={signalsEnabled}
              run={run}
            />
          </details>
          {children}
        </>
      ) : (
        <p className="hint">Waiting for the taxi to connect…</p>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </aside>
  );
}
