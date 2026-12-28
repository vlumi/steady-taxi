import type { CarState } from "@steady-taxi/protocol";

const KMH_PER_MS = 3.6;

export function StatusPanel({ car, error }: { car: CarState | null; error: string | null }) {
  return (
    <aside className="status">
      <h1>Steady Taxi</h1>
      <p className="hint">{hintFor(car)}</p>
      {car && (
        <dl>
          <dt>Speed</dt>
          <dd>{car.speed === null ? "–" : `${(car.speed * KMH_PER_MS).toFixed(0)} km/h`}</dd>
          <dt>Motion</dt>
          <dd>{car.motion}</dd>
          <dt>Route</dt>
          <dd>{car.routing}</dd>
          <dt>Mode</dt>
          <dd>{car.operationMode}</dd>
          <dt>Position</dt>
          <dd>{car.localization}</dd>
        </dl>
      )}
      {error && <p className="error">{error}</p>}
    </aside>
  );
}

function hintFor(car: CarState | null) {
  if (!car) return "Waiting for the car to connect…";
  if (car.localization !== "initialized") return "Click a lane to place the taxi.";
  return "Click a lane to send the taxi there.";
}
