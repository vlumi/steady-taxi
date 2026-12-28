import type { CarState } from "@steady-taxi/protocol";
import { describeSlowDown } from "../taxi/reasons.ts";

const KMH_PER_MS = 3.6;

export function StatusList({ car }: { car: CarState }) {
  return (
    <dl>
      <dt>Taxi</dt>
      <dd>{summaryOf(car)}</dd>
      <dt>Speed</dt>
      <dd>{car.speed === null ? "–" : `${Math.abs(car.speed * KMH_PER_MS).toFixed(0)} km/h`}</dd>
    </dl>
  );
}

function summaryOf(car: CarState) {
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
