import type { Lanelet, Point } from "@steady-taxi/protocol";
import { memo } from "react";

const path = (points: Point[]) => points.map((p) => `${p.x},${-p.y}`).join(" ");

export const LaneletLayer = memo(function LaneletLayer({
  lanelets,
  className,
}: {
  lanelets: Lanelet[];
  className: string;
}) {
  return (
    <g className={className}>
      {lanelets.map((lanelet) => (
        <polygon key={lanelet.id} points={path([...lanelet.left, ...lanelet.right.toReversed()])} />
      ))}
    </g>
  );
});
