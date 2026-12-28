import type { Point, Ride, ShiftState } from "@steady-taxi/protocol";
import { useMetresFor } from "../map/scale.ts";
import { patienceLeft, patienceLevel } from "./patience.ts";

/** Pickup and drop-off zones. A waiting ride's drop-off is shown faintly, to plan ahead by. */
export function RideMarkers({ shift }: { shift: ShiftState }) {
  const now = Date.now();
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
      <Zone at={ride.dropoff} radius={radius} kind="dropoff later" label={String(ride.id)} />
      <Zone at={ride.pickup} radius={radius} kind={`pickup ${level}`} label={String(ride.id)} />
    </>
  );
}

function Zone({
  at,
  radius,
  kind,
  label,
}: {
  at: Point;
  radius: number;
  kind: string;
  label: string;
}) {
  const fontSize = useMetresFor(13);
  return (
    <g className={`zone ${kind}`} transform={`translate(${at.x} ${-at.y})`}>
      <circle r={radius} />
      <text fontSize={fontSize} dy={fontSize * 0.35}>
        {label}
      </text>
    </g>
  );
}
