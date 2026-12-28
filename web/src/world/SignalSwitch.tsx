import { setSignalsEnabled } from "../api.ts";

type Props = { enabled: boolean; run: (action: () => Promise<void>) => void };

export function SignalSwitch({ enabled, run }: Props) {
  return (
    <section>
      <h2>Traffic lights</h2>
      <div className="tools" role="radiogroup" aria-label="Traffic lights">
        {[true, false].map((option) => (
          <button
            key={String(option)}
            role="radio"
            aria-checked={option === enabled}
            onClick={() => run(() => setSignalsEnabled(option))}
          >
            {option ? "Working" : "Switched off"}
          </button>
        ))}
      </div>
    </section>
  );
}
