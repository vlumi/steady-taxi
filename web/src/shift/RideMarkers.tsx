import type { Point, Ride, ShiftState } from "@steady-taxi/protocol";
import { useMetresFor } from "../map/scale.ts";
import { patienceLeft, patienceLevel } from "./patience.ts";

/** Pickup and drop-off zones. A waiting ride's drop-off is shown faintly, to plan ahead by. */
export function RideMarkers({ shift, now }: { shift: ShiftState; now: number }) {
  return (
    <g className="rides">
      {shift.rides.map((ride) =>
        ride.status === "riding" ? (
          <Zone
            key={ride.id}
            at={ride.dropoff}
            radius={shift.zoneRadius}
            kind="dropoff"
            label="↓"
            facing={ride.dropoffHeading}
          />
        ) : (
          <WaitingRide key={ride.id} ride={ride} radius={shift.zoneRadius} now={now} />
        ),
      )}
    </g>
  );
}

function WaitingRide({ ride, radius, now }: { ride: Ride; radius: number; now: number }) {
  const level = patienceLevel(patienceLeft(ride, now));
  return (
    <>
      <line
        className="ride-link"
        x1={ride.pickup.x}
        y1={-ride.pickup.y}
        x2={ride.dropoff.x}
        y2={-ride.dropoff.y}
      />
      <Zone
        at={ride.dropoff}
        radius={radius}
        kind="dropoff later"
        label={String(ride.id)}
        facing={ride.dropoffHeading}
      />
      <Zone
        at={ride.pickup}
        radius={radius}
        kind={`pickup ${level}`}
        label={ride.hurried ? `${ride.id}!` : String(ride.id)}
      />
    </>
  );
}

function Zone({
  at,
  radius,
  kind,
  label,
  facing,
}: {
  at: Point;
  radius: number;
  kind: string;
  label: string;
  /** The way the taxi must face to serve the zone, in radians, when it matters. */
  facing?: number | null;
}) {
  const fontSize = useMetresFor(13);
  return (
    <g className={`zone ${kind}`} transform={`translate(${at.x} ${-at.y})`}>
      <circle r={radius} />
      {facing != null && (
        <path
          className="facing"
          transform={`rotate(${(-facing * 180) / Math.PI})`}
          d={`M ${radius * 0.45} ${-radius * 0.3} L ${radius * 0.85} 0 L ${radius * 0.45} ${radius * 0.3}`}
        />
      )}
      <text fontSize={fontSize} dy={fontSize * 0.35}>
        {label}
      </text>
    </g>
  );
}
