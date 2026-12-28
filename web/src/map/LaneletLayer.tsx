import type { Lanelet, Point } from "@steady-taxi/protocol";
import { memo } from "react";

const path = (points: Point[]) => points.map((p) => `${p.x},${-p.y}`).join(" ");

type Props = { lanelets: Lanelet[]; className: string };

/** The lanes' surfaces. */
export const LaneletLayer = memo(function LaneletLayer({ lanelets, className }: Props) {
  return (
    <g className={className}>
      {lanelets.map((lanelet) => (
        <polygon key={lanelet.id} points={path([...lanelet.left, ...lanelet.right.toReversed()])} />
      ))}
    </g>
  );
});

/**
 * The lines along the lanes' sides, drawn over every surface so that none hides another's.
 * Lanes through a junction overlap one another and are left unlined.
 */
export const LaneLineLayer = memo(function LaneLineLayer({ lanelets }: { lanelets: Lanelet[] }) {
  return (
    <g className="lane-lines">
      {lanelets
        .filter((lanelet) => !lanelet.junction)
        .flatMap((lanelet) => [
          <polyline key={`${lanelet.id}-left`} points={path(lanelet.left)} />,
          <polyline key={`${lanelet.id}-right`} points={path(lanelet.right)} />,
        ])}
    </g>
  );
});
