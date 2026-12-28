import type { SignalState, TrafficLight } from "@steady-taxi/protocol";
import { useMetresFor } from "../map/scale.ts";

type Props = { lights: TrafficLight[]; signals: SignalState[] };

/** Each light as a lamp where it hangs and a stop line in the colour it shows. */
export function SignalLayer({ lights, signals }: Props) {
  const lampRadius = Math.max(0.6, useMetresFor(4));
  const colors = new Map(signals.map((signal) => [signal.id, signal.color]));

  return (
    <g className="signals">
      {lights.map((light) => (
        <g key={light.id} className={`signal ${colors.get(light.id) ?? "off"}`}>
          <polyline points={light.stopLine.map((p) => `${p.x},${-p.y}`).join(" ")} />
          <circle cx={light.lamp.x} cy={-light.lamp.y} r={lampRadius} />
        </g>
      ))}
    </g>
  );
}
