import type { CarState, Plan } from "@steady-taxi/protocol";
import { TOOL_ROWS, TOOLS, type Tool } from "./tools.ts";

type Props = {
  car: CarState;
  plan: Plan | null;
  tool: Tool;
  onPick: (tool: Tool) => void;
};

export function ToolPicker({ car, plan, tool, onPick }: Props) {
  return (
    <section>
      <h2>Clicking the map will</h2>
      <div role="radiogroup" aria-label="Map tool">
        {TOOL_ROWS.map((row) => (
          <div className="tools" key={row.join()}>
            {row.map((name) => {
              const unavailable = TOOLS[name].unavailable(car, plan);
              return (
                <button
                  key={name}
                  role="radio"
                  aria-checked={name === tool}
                  disabled={unavailable !== null}
                  title={unavailable ?? undefined}
                  onClick={() => onPick(name)}
                >
                  {TOOLS[name].label}
                </button>
              );
            })}
          </div>
        ))}
      </div>
      <p className="hint">{TOOLS[tool].hint}</p>
    </section>
  );
}
