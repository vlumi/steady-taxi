import type { Point, SignalState, TrafficLight } from "@steady-taxi/protocol";
import { useMetresFor } from "../map/scale.ts";

type Props = { lights: TrafficLight[]; signals: SignalState[] };

/** Each light as its stop line in the colour it shows, with a lamp in the middle of the line. */
export function SignalLayer({ lights, signals }: Props) {
  const lampRadius = Math.max(0.6, useMetresFor(4));
  const colors = new Map(signals.map((signal) => [signal.id, signal.color]));

  return (
    <g className="signals">
      {lights.map((light) => {
        const lamp = middleOf(light.stopLine);
        return (
          <g key={light.id} className={`signal ${colors.get(light.id) ?? "off"}`}>
            <polyline points={light.stopLine.map((p) => `${p.x},${-p.y}`).join(" ")} />
            <circle cx={lamp.x} cy={-lamp.y} r={lampRadius} />
          </g>
        );
      })}
    </g>
  );
}

function middleOf(line: Point[]): Point {
  const [first, last] = [line[0]!, line.at(-1)!];
  return { x: (first.x + last.x) / 2, y: (first.y + last.y) / 2 };
}
