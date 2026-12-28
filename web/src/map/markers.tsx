import type { Pose } from "@steady-taxi/protocol";
import type { ReactNode } from "react";
import { useMetresFor } from "./scale.ts";

const SYMBOL_RADIUS_PX = 11;

export type MarkerProps = { pose: Pose; ghost?: boolean };

/** Places its children at a map pose, x pointing along the heading, scaled about the pose. */
export function At({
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
