import type { Lanelet, Point } from "@steady-taxi/protocol";
import { memo } from "react";
import type { SpeedZone } from "./speedZones.ts";

const path = (points: Point[]) => points.map((p) => `${p.x},${-p.y}`).join(" ");

type LayerProps = { lanelets: Lanelet[]; zones: SpeedZone[] };

/** A tint over every lane whose speed limit is below the map's highest. */
export const SpeedZoneLayer = memo(function SpeedZoneLayer({ lanelets, zones }: LayerProps) {
  const colors = new Map(zones.map((zone) => [zone.limit, zone.color]));
  return (
    <g className="speed-zones">
      {lanelets.map((lanelet) => {
        const color = colors.get(lanelet.speedLimit);
        return (
          color && (
            <polygon
              key={lanelet.id}
              fill={color}
              points={path([...lanelet.left, ...lanelet.right.toReversed()])}
            />
          )
        );
      })}
    </g>
  );
});

/** Which tint stands for which speed limit; nothing on a map with a single limit. */
export function SpeedLegend({ zones }: { zones: SpeedZone[] }) {
  if (zones.length < 2) return null;
  return (
    <ul className="speed-legend" aria-label="Speed limits">
      {zones.map(({ limit, color }) => (
        <li key={limit}>
          <span className="swatch" style={color ? { background: color } : undefined} />
          {limit} km/h
        </li>
      ))}
    </ul>
  );
}
