import type { CarState, Eta, FootfallLevel, Plan, TrafficLevel } from "@steady-taxi/protocol";
import { clearObjects } from "../api.ts";
import { WorldSettings } from "../world/WorldSettings.tsx";
import type { ReactNode } from "react";
import { JourneyButtons } from "./JourneyButtons.tsx";
import { StatusList } from "./StatusList.tsx";
import { ToolPicker } from "./ToolPicker.tsx";
import type { Tool } from "./tools.ts";

type Props = {
  car: CarState | null;
  plan: Plan | null;
  eta: Eta | null;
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
  car,
  plan,
  eta,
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
  return (
    <aside className="panel">
      <h1>Steady Taxi</h1>
      {car ? (
        <>
          <ToolPicker car={car} plan={plan} tool={tool} onPick={onPick} />
          {obstacles > 0 && (
            <button className="wide" onClick={() => run(clearObjects)}>
              Remove all {obstacles} obstacles
            </button>
          )}
          <JourneyButtons car={car} run={run} />
          <StatusList car={car} eta={eta} />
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
