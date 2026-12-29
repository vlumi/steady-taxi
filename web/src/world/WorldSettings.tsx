import type { FootfallLevel, TrafficLevel } from "@steady-taxi/protocol";
import { setFootfall, setSignalsEnabled, setTraffic } from "../api.ts";
import { ChoiceRow } from "../controls/ChoiceRow.tsx";

type Props = {
  traffic: TrafficLevel;
  footfall: FootfallLevel;
  signalsEnabled: boolean;
  /** Whether the map has any traffic lights to switch. */
  hasLights: boolean;
  run: (action: () => Promise<void>) => void;
};

/** What goes on around the taxi of its own accord. */
export function WorldSettings({ traffic, footfall, signalsEnabled, hasLights, run }: Props) {
  return (
    <>
      <ChoiceRow
        title="Other traffic"
        options={[
          { value: "none", label: "None" },
          { value: "light", label: "Light" },
          { value: "heavy", label: "Heavy" },
        ]}
        chosen={traffic}
        onChoose={(level) => run(() => setTraffic(level))}
      />
      <ChoiceRow
        title="Pedestrians using the crossings"
        options={[
          { value: "none", label: "None" },
          { value: "some", label: "Some" },
          { value: "many", label: "Many" },
        ]}
        chosen={footfall}
        onChoose={(level) => run(() => setFootfall(level))}
      />
      {hasLights && (
        <ChoiceRow
          title="Traffic lights"
          options={[
            { value: true, label: "Working" },
            { value: false, label: "Switched off" },
          ]}
          chosen={signalsEnabled}
          onChoose={(enabled) => run(() => setSignalsEnabled(enabled))}
        />
      )}
    </>
  );
}
