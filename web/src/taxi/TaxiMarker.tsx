import type { CarState } from "@steady-taxi/protocol";
import { At, type MarkerProps } from "../map/markers.tsx";
import { useMetresFor } from "../map/scale.ts";

// Autoware's sample vehicle. The pose is at the centre of the rear axle;
// x runs forward and, because the map's y is drawn negated, negative y is the left side.
const LENGTH = 4.89;
const WIDTH = 1.9;
const REAR = -1.1;
const FRONT = REAR + LENGTH;
const HALF = WIDTH / 2;
const MIN_LENGTH_PX = 30;

const CHECK = 0.2;
/** Where the front and rear doors hinge, and how long a door is. */
const DOOR_HINGES = [2.0, 0.95];
const DOOR_LENGTH = 0.95;
const BEAM_REACH = 14;
const BEAM_SPREAD = 4;
const BRAKING_BELOW = -0.3;

export type TaxiLights = Pick<CarState, "indicators" | "hazardLights"> & {
  braking: boolean;
  doorsOpen: boolean;
};

export function lightsOf(car: CarState): TaxiLights {
  const heldByPlanner = car.operationMode === "autonomous" && car.motion === "stopped";
  return {
    indicators: car.indicators,
    hazardLights: car.hazardLights,
    braking: (car.acceleration ?? 0) < BRAKING_BELOW || heldByPlanner,
    doorsOpen: car.doors.some(
      (door) => door === "open" || door === "opening" || door === "closing",
    ),
  };
}

const UNLIT: TaxiLights = {
  indicators: "none",
  hazardLights: false,
  braking: false,
  doorsOpen: false,
};

/** Drawn to scale, but never smaller than a readable size when zoomed out. */
export function TaxiMarker({
  lights = UNLIT,
  forHire = true,
  headlights = false,
  label,
  color,
  ...props
}: MarkerProps & {
  lights?: TaxiLights;
  forHire?: boolean;
  headlights?: boolean;
  /** A number to tell the taxi from others, drawn upright above it. */
  label?: number;
  /** The colour of the player whose taxi it is, drawn as a band round it. */
  color?: string;
}) {
  const scale = Math.max(1, useMetresFor(MIN_LENGTH_PX) / LENGTH);
  const centre = (REAR + FRONT) / 2;
  const blinking = (side: "left" | "right") =>
    lights.hazardLights || lights.indicators === side ? "indicator on" : "indicator";

  return (
    <At {...props} scale={scale} className="taxi">
      <defs>
        <pattern
          id="taxi-checker"
          width={CHECK * 2}
          height={CHECK * 2}
          patternUnits="userSpaceOnUse"
        >
          <rect width={CHECK * 2} height={CHECK * 2} className="check-light" />
          <rect width={CHECK} height={CHECK} className="check-dark" />
          <rect x={CHECK} y={CHECK} width={CHECK} height={CHECK} className="check-dark" />
        </pattern>
      </defs>
      <g transform={`translate(${centre / scale - centre} 0)`}>
        {headlights && (
          <path
            className="beam"
            d={`M ${FRONT} ${-HALF + 0.2} L ${FRONT + BEAM_REACH} ${-BEAM_SPREAD} L ${FRONT + BEAM_REACH} ${BEAM_SPREAD} L ${FRONT} ${HALF - 0.2} Z`}
          />
        )}
        {lights.doorsOpen &&
          DOOR_HINGES.flatMap((hinge) =>
            [-1, 1].map((side) => (
              <line
                key={`${hinge}${side}`}
                className="door"
                x1={hinge}
                y1={side * HALF}
                x2={hinge - DOOR_LENGTH * 0.75}
                y2={side * (HALF + DOOR_LENGTH * 0.65)}
              />
            )),
          )}
        {color && (
          <rect
            className="owner"
            stroke={color}
            x={REAR - 0.3}
            y={-HALF - 0.3}
            width={LENGTH + 0.6}
            height={WIDTH + 0.6}
            rx={0.7}
          />
        )}
        <rect className="body" x={REAR} y={-HALF} width={LENGTH} height={WIDTH} rx={0.45} />
        {[-HALF + 0.08, HALF - 0.08 - CHECK * 2].map((y) => (
          <rect
            key={y}
            x={REAR + 0.7}
            y={y}
            width={LENGTH - 1.4}
            height={CHECK * 2}
            fill="url(#taxi-checker)"
          />
        ))}
        <rect className="glass" x={1.75} y={-0.68} width={0.75} height={1.36} rx={0.2} />
        <rect className="glass" x={-0.55} y={-0.68} width={0.55} height={1.36} rx={0.2} />
        <rect
          className={forHire ? "roof-sign lit" : "roof-sign"}
          x={0.75}
          y={-0.4}
          width={0.36}
          height={0.8}
          rx={0.1}
        />

        {[-1, 1].map((side) => (
          <g key={side}>
            <rect
              className="headlight"
              x={FRONT - 0.22}
              y={side * 0.62 - 0.18}
              width={0.16}
              height={0.36}
            />
            <rect
              className={lights.braking ? "brake on" : "brake"}
              x={REAR + 0.06}
              y={side * 0.6 - 0.2}
              width={0.16}
              height={0.4}
            />
          </g>
        ))}
        {[REAR + 0.22, FRONT - 0.22].map((x) => (
          <g key={x}>
            <circle className={blinking("left")} cx={x} cy={-HALF + 0.12} r={0.2} />
            <circle className={blinking("right")} cx={x} cy={HALF - 0.12} r={0.2} />
          </g>
        ))}
        {label !== undefined && (
          <text
            className="taxi-number"
            x={centre}
            y={-HALF - 0.9}
            transform={`rotate(${(props.pose.yaw * 180) / Math.PI} ${centre} ${-HALF - 0.9})`}
          >
            {label}
          </text>
        )}
      </g>
    </At>
  );
}
