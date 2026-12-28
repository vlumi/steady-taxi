import type { Pose, WorldObject } from "@steady-taxi/protocol";
import { At } from "../map/markers.tsx";
import { useMetresFor } from "../map/scale.ts";

const PEDESTRIAN_MIN_RADIUS_PX = 5;

export function ObjectMarkers({ objects }: { objects: WorldObject[] }) {
  return (
    <g className="objects">
      {objects.map((object) =>
        object.kind === "car" ? (
          <ParkedCarMarker
            key={object.id}
            pose={object}
            length={object.length}
            width={object.width}
          />
        ) : (
          <PedestrianMarker key={object.id} pose={object} radius={object.width / 2} />
        ),
      )}
    </g>
  );
}

type Ghost = { ghost?: boolean };

export function ParkedCarMarker({
  pose,
  length = 4.4,
  width = 1.8,
  ghost,
}: Ghost & { pose: Pose; length?: number; width?: number }) {
  return (
    <At pose={pose} scale={1} className="parked-car" ghost={ghost}>
      <rect x={-length / 2} y={-width / 2} width={length} height={width} rx={0.4} />
      <rect
        className="glass"
        x={length * 0.12}
        y={-width * 0.36}
        width={length * 0.16}
        height={width * 0.72}
        rx={0.15}
      />
    </At>
  );
}

export function PedestrianMarker({
  pose,
  radius = 0.3,
  ghost,
}: Ghost & { pose: Pose; radius?: number }) {
  const shown = Math.max(radius, useMetresFor(PEDESTRIAN_MIN_RADIUS_PX));
  return (
    <At pose={pose} scale={1} className="pedestrian" ghost={ghost}>
      <ellipse rx={shown * 0.7} ry={shown * 1.15} />
      <circle r={shown * 0.55} />
    </At>
  );
}
