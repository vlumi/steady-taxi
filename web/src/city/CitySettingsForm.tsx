import type { CitySettings } from "@steady-taxi/protocol";
import { useState } from "react";
import { setCitySettings } from "../api.ts";
import { MapChoice } from "./MapChoice.tsx";
import { ChoiceRow } from "../controls/ChoiceRow.tsx";

type Props = { settings: CitySettings; run: (action: () => Promise<void>) => void };

const SPEEDS = [
  { label: "As mapped", speedLimitFactor: 1, speedLimitFloor: 0 },
  { label: "Raised", speedLimitFactor: 1.67, speedLimitFloor: 30 },
];

/** The choices a game's city is started with. */
export function CitySettingsFields({
  draft,
  change,
}: {
  draft: CitySettings;
  change: (changes: Partial<CitySettings>) => void;
}) {
  const speed = SPEEDS.find(
    (preset) =>
      preset.speedLimitFactor === draft.speedLimitFactor &&
      preset.speedLimitFloor === draft.speedLimitFloor,
  );

  return (
    <>
      <MapChoice chosen={draft.map} onChoose={(map) => change({ map })} />
      <ChoiceRow
        title="Speed of time"
        options={[1, 2, 3].map((timeScale) => ({ value: timeScale, label: `${timeScale}×` }))}
        chosen={draft.timeScale}
        onChoose={(timeScale) => change({ timeScale })}
      />
      <ChoiceRow
        title="Speed limits"
        options={SPEEDS.map(({ label }) => ({ value: label, label }))}
        chosen={speed?.label ?? ""}
        onChoose={(label) => {
          const { speedLimitFactor, speedLimitFloor } = SPEEDS.find(
            (preset) => preset.label === label,
          )!;
          change({ speedLimitFactor, speedLimitFloor });
        }}
      />
      <ChoiceRow
        title="Added zebra crossings"
        options={[
          { value: "all", label: "Every junction" },
          { value: "unsignalled", label: "Without lights" },
          { value: "none", label: "None" },
        ]}
        chosen={draft.addedCrossings}
        onChoose={(addedCrossings) => change({ addedCrossings })}
      />
    </>
  );
}

/** The settings the cars are started with: chosen here, then applied by starting the city again. */
export function CitySettingsForm({ settings, run }: Props) {
  const [draft, setDraft] = useState(settings);
  const changed = JSON.stringify(draft) !== JSON.stringify(settings);

  return (
    <>
      <CitySettingsFields draft={draft} change={(changes) => setDraft({ ...draft, ...changes })} />
      <button
        className="wide primary"
        disabled={!changed}
        onClick={() => run(() => setCitySettings(draft))}
      >
        Apply and start the cars again
      </button>
      <p className="hint">
        The cars take these in when they start, so applying stops everything for about half a minute
        per taxi, and a shift under way is lost. A taxi at twice the speed of time needs four to
        five processor cores.
      </p>
    </>
  );
}
