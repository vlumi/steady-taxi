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

/** Where a taxi is to stop; numbered when it is a stop to come after the one being driven to. */
export function GoalMarker({ label, ...props }: MarkerProps & { label?: number }) {
  return (
    <At {...props} scale={useMetresFor(SYMBOL_RADIUS_PX)} className="goal">
      <circle r={1} />
      <path d="M -0.35 -0.45 L 0.55 0 L -0.35 0.45 Z" />
      {label !== undefined && <Upright yaw={props.pose.yaw}>{label}</Upright>}
    </At>
  );
}

/** A marker's number, level with the page whichever way the marker points. */
function Upright({ yaw, children }: { yaw: number; children: ReactNode }) {
  return (
    <text transform={`rotate(${(yaw * 180) / Math.PI})`} y={-1.5}>
      {children}
    </text>
  );
}

export function WaypointMarker({ label, ...props }: MarkerProps & { label?: number }) {
  const scale = useMetresFor(SYMBOL_RADIUS_PX);
  return (
    <At {...props} scale={scale * 0.75} className="waypoint">
      <path d="M -1 -1 L 1 0 L -1 1 Z" />
      {label !== undefined && <Upright yaw={props.pose.yaw}>{label}</Upright>}
    </At>
  );
}
