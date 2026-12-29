import type { CarState, Eta } from "@steady-taxi/protocol";
import { formatClock, formatDistance, formatDuration } from "../taxi/eta.ts";
import { describeSlowDown } from "../taxi/reasons.ts";

const KMH_PER_MS = 3.6;

type Props = {
  car: CarState;
  eta: Eta | null;
  /** The moment shown, in milliseconds since the epoch; the present unless replaying. */
  now?: number;
  /** How many times faster than the viewer's clock the journey goes; one when replaying. */
  timeScale?: number;
};

export function StatusList({ car, eta, now = Date.now(), timeScale = 1 }: Props) {
  const secondsLeft = eta && eta.seconds / timeScale;
  return (
    <dl>
      <dt>Taxi</dt>
      <dd>{summaryOf(car)}</dd>
      <dt>Speed</dt>
      <dd>{car.speed === null ? "–" : `${Math.abs(car.speed * KMH_PER_MS).toFixed(0)} km/h`}</dd>
      {eta && secondsLeft !== null && (
        <>
          <dt>To go</dt>
          <dd>
            {formatDistance(eta.distance)}, {formatDuration(secondsLeft)}
          </dd>
          <dt>Arrives</dt>
          <dd>{formatClock(new Date(now + secondsLeft * 1000))}</dd>
        </>
      )}
    </dl>
  );
}

/** What a taxi is doing, in a word or two. */
export function summaryOf(car: CarState) {
  if (car.localization !== "initialized") return "not placed";
  if (car.routing === "arrived") return "arrived";
  if (car.operationMode === "autonomous") {
    return (
      describeSlowDown(car.slowingFor) ?? (car.motion === "moving" ? "driving" : "waiting to move")
    );
  }
  if (car.motion === "moving") return "stopping";
  return car.routing === "set" ? "ready to go" : "parked";
}
