import type { Ride, ShiftState } from "@steady-taxi/protocol";
import { endShift, startShift } from "../api.ts";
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

export function ShiftPanel({ shift, run, now, timeScale = 1 }: Props) {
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
          <button className="primary" onClick={() => run(startShift)}>
            Start shift
          </button>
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
        </span>
        <span>{ride.fare.toFixed(2)}</span>
      </li>
    );
  }
  const share = patienceLeft(ride, now);
  return (
    <li className={patienceLevel(share)}>
      <span>
        Passenger {ride.id}, {formatDuration((ride.expiresAt - now) / 1000 / timeScale)} left
      </span>
      <span>{ride.fare.toFixed(2)}</span>
      <meter min={0} max={1} value={share} aria-label={`Patience of passenger ${ride.id}`} />
    </li>
  );
}
