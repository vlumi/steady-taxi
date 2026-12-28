import type { Pose } from "@steady-taxi/protocol";
import type { ReactNode } from "react";
import { useMetresFor } from "./scale.ts";

// Autoware's sample vehicle; the pose is at the centre of the rear axle.
const CAR_LENGTH = 4.89;
const CAR_WIDTH = 1.9;
const CAR_REAR_OVERHANG = 1.1;
const CAR_MIN_LENGTH_PX = 26;

const SYMBOL_RADIUS_PX = 11;

type MarkerProps = { pose: Pose; ghost?: boolean };

function At({
  pose,
  scale,
  className,
  ghost,
  children,
}: MarkerProps & {
  scale: number;
  className: string;
  children: ReactNode;
}) {
  const degrees = (-pose.yaw * 180) / Math.PI;
  return (
    <g
      className={ghost ? `${className} ghost` : className}
      transform={`translate(${pose.x} ${-pose.y}) rotate(${degrees}) scale(${scale})`}
    >
      {children}
    </g>
  );
}

/** Drawn to scale, but never smaller than a readable size when zoomed out. */
export function CarMarker(props: MarkerProps) {
  const scale = Math.max(1, useMetresFor(CAR_MIN_LENGTH_PX) / CAR_LENGTH);
  const centre = CAR_LENGTH / 2 - CAR_REAR_OVERHANG;
  return (
    <At {...props} scale={scale} className="car">
      <g transform={`translate(${centre / scale - centre} 0)`}>
        <rect
          x={-CAR_REAR_OVERHANG}
          y={-CAR_WIDTH / 2}
          width={CAR_LENGTH}
          height={CAR_WIDTH}
          rx={0.4}
        />
        <rect className="windscreen" x={2.1} y={-0.75} width={0.7} height={1.5} rx={0.2} />
      </g>
    </At>
  );
}

export function GoalMarker(props: MarkerProps) {
  return (
    <At {...props} scale={useMetresFor(SYMBOL_RADIUS_PX)} className="goal">
      <circle r={1} />
      <path d="M -0.35 -0.45 L 0.55 0 L -0.35 0.45 Z" />
    </At>
  );
}

export function WaypointMarker({ label, ...props }: MarkerProps & { label?: number }) {
  const scale = useMetresFor(SYMBOL_RADIUS_PX);
  return (
    <At {...props} scale={scale * 0.75} className="waypoint">
      <path d="M -1 -1 L 1 0 L -1 1 Z" />
      {label !== undefined && (
        <text transform={`rotate(${(props.pose.yaw * 180) / Math.PI})`} y={-1.5}>
          {label}
        </text>
      )}
    </At>
  );
}
