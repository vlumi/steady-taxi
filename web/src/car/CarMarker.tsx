import type { Pose } from "@steady-taxi/protocol";

// Autoware's sample vehicle; the pose is at the centre of the rear axle.
const LENGTH = 4.89;
const WIDTH = 1.9;
const REAR_OVERHANG = 1.1;

const degrees = (radians: number) => (radians * 180) / Math.PI;

const placement = (pose: Pose) => `translate(${pose.x} ${-pose.y}) rotate(${-degrees(pose.yaw)})`;

export function CarMarker({ pose }: { pose: Pose }) {
  return (
    <g className="car" transform={placement(pose)}>
      <rect x={-REAR_OVERHANG} y={-WIDTH / 2} width={LENGTH} height={WIDTH} rx={0.4} />
      <rect
        className="windscreen"
        x={LENGTH - REAR_OVERHANG - 1.7}
        y={-0.75}
        width={0.7}
        height={1.5}
        rx={0.2}
      />
    </g>
  );
}

export function GoalMarker({ pose }: { pose: Pose }) {
  return (
    <g className="goal" transform={placement(pose)}>
      <circle r={2.5} />
      <path d="M -0.4 -0.5 L 0.6 0 L -0.4 0.5 Z" />
    </g>
  );
}
