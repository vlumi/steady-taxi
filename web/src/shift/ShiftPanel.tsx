import type { Ride, ShiftLevel, ShiftState } from "@steady-taxi/protocol";
import { useState } from "react";
import { endShift, startShift } from "../api.ts";
import { ChoiceRow } from "../controls/ChoiceRow.tsx";
import { formatDuration } from "../taxi/eta.ts";
import { patienceLeft, patienceLevel } from "./patience.ts";

const ANNOUNCE_FOR_MS = 5000;

type Props = {
  shift: ShiftState;
  /** Without `run` the panel only shows the shift, as when replaying one. */
  run?: (action: () => Promise<void>) => void;
  /** The moment shown, on the clock the shift's times are on. */
  now: number;
  /** How many times faster than the viewer's clock that clock runs; one when replaying. */
  timeScale?: number;
};

const LEVELS: { value: ShiftLevel; label: string }[] = [
  { value: "quiet", label: "Quiet" },
  { value: "busy", label: "Busy" },
  { value: "rush", label: "Rush" },
];

export function ShiftPanel({ shift, run, now, timeScale = 1 }: Props) {
  const [level, setLevel] = useState<ShiftLevel>(shift.level);
  // Recordings made before shifts were scored have no score in them.
  const score = shift.score ?? shift.earnings;
  const news =
    shift.lastEvent && now - shift.lastEvent.at < ANNOUNCE_FOR_MS * timeScale
      ? shift.lastEvent.text
      : null;

  return (
    <aside className="panel shift">
      <h2>Shift</h2>
      <dl>
        <dt>Earned</dt>
        <dd>{shift.earnings.toFixed(2)}</dd>
        <dt>Delivered</dt>
        <dd>{shift.delivered}</dd>
        <dt>Missed</dt>
        <dd>{shift.missed}</dd>
        <dt>Score</dt>
        <dd>{score.toFixed(2)}</dd>
        {shift.best != null && (
          <>
            <dt>Best</dt>
            <dd>{shift.best.toFixed(2)}</dd>
          </>
        )}
        {shift.endsAt != null && (
          <>
            <dt>Time left</dt>
            <dd>{formatDuration(Math.max(0, shift.endsAt - now) / 1000 / timeScale)}</dd>
          </>
        )}
      </dl>
      {shift.running ? (
        <>
          <ul className="rides-list">
            {shift.rides.map((ride) => (
              <RideRow key={ride.id} ride={ride} now={now} timeScale={timeScale} />
            ))}
          </ul>
          {run && (
            <>
              <p className="hint">
                Stop inside a numbered circle to pick that passenger up, then inside their drop-off
                circle. Any lane in the circle will do.
              </p>
              <button onClick={() => run(endShift)}>End shift</button>
            </>
          )}
        </>
      ) : (
        run && (
          <>
            <ChoiceRow title="Level" options={LEVELS} chosen={level} onChoose={setLevel} />
            <button className="primary" onClick={() => run(() => startShift(level))}>
              Start shift
            </button>
          </>
        )
      )}
      {news && (
        <p className="news" role="status">
          {news}
        </p>
      )}
    </aside>
  );
}

function RideRow({ ride, now, timeScale }: { ride: Ride; now: number; timeScale: number }) {
  if (ride.status === "riding") {
    return (
      <li className="aboard">
        <span>
          Passenger {ride.id} aboard taxi {ride.taxi}
          {ride.dropoffHeading != null && ", minds the side of the road"}
        </span>
        <span>{ride.fare.toFixed(2)}</span>
      </li>
    );
  }
  const share = patienceLeft(ride, now);
  return (
    <li className={patienceLevel(share)}>
      <span>
        Passenger {ride.id}
        {ride.hurried && " in a hurry"}, {formatDuration((ride.expiresAt - now) / 1000 / timeScale)}{" "}
        left
      </span>
      <span>{ride.fare.toFixed(2)}</span>
      <meter min={0} max={1} value={share} aria-label={`Patience of passenger ${ride.id}`} />
    </li>
  );
}
