import type { StopLine } from "@steady-taxi/protocol";
import { useMetresFor } from "./scale.ts";

const CORNERS = Array.from({ length: 8 }, (_, i) => ((i + 0.5) * Math.PI) / 4);

/** Each stop line painted across its lane, with an eight-sided sign where the map's sign stands. */
export function StopLineLayer({ stopLines }: { stopLines: StopLine[] }) {
  const radius = Math.max(0.9, useMetresFor(7));
  const octagon = CORNERS.map(
    (angle) => `${radius * Math.cos(angle)},${radius * Math.sin(angle)}`,
  ).join(" ");

  return (
    <g className="stop-lines">
      {stopLines.map(({ id, line, sign }) => (
        <g key={id}>
          <polyline points={line.map((p) => `${p.x},${-p.y}`).join(" ")} />
          <g transform={`translate(${sign.x} ${-sign.y})`}>
            <polygon points={octagon} />
            <line x1={-radius * 0.5} x2={radius * 0.5} />
          </g>
        </g>
      ))}
    </g>
  );
}
