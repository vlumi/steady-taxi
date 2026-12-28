import type { FootfallLevel } from "@steady-taxi/protocol";
import { setFootfall } from "../api.ts";

const LEVELS: { level: FootfallLevel; label: string }[] = [
  { level: "none", label: "None" },
  { level: "some", label: "Some" },
  { level: "many", label: "Many" },
];

type Props = { level: FootfallLevel; run: (action: () => Promise<void>) => void };

export function FootfallPicker({ level, run }: Props) {
  return (
    <section>
      <h2>Pedestrians using the crossings</h2>
      <div className="tools" role="radiogroup" aria-label="Pedestrians using the crossings">
        {LEVELS.map((option) => (
          <button
            key={option.level}
            role="radio"
            aria-checked={option.level === level}
            onClick={() => run(() => setFootfall(option.level))}
          >
            {option.label}
          </button>
        ))}
      </div>
    </section>
  );
}
