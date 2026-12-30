import type { CarState, Taxi } from "@steady-taxi/protocol";
import { clearRoute, hold, removeLastStop, resume, skipStop } from "../api.ts";

type Props = { taxi: Taxi; car: CarState; run: (action: () => Promise<void>) => void };

export function JourneyButtons({ taxi, car, run }: Props) {
  const { stops, held, trouble } = taxi.journey;
  const hasRoute = car.routing === "set" || car.routing === "changing";
  return (
    <>
      {trouble && (
        <p className="trouble" role="status">
          {trouble} <button onClick={() => run(() => skipStop(taxi.id))}>Skip this stop</button>
        </p>
      )}
      <section className="journey">
        {held ? (
          <button className="primary" onClick={() => run(() => resume(taxi.id))}>
            Resume
          </button>
        ) : (
          <button
            className="primary"
            disabled={!hasRoute && stops.length === 0}
            onClick={() => run(() => hold(taxi.id))}
          >
            Stop
          </button>
        )}
        <button disabled={stops.length === 0} onClick={() => run(() => removeLastStop(taxi.id))}>
          Undo stop
        </button>
        <button
          disabled={!hasRoute && car.routing !== "arrived" && stops.length === 0 && !held}
          onClick={() => run(() => clearRoute(taxi.id))}
        >
          Clear all
        </button>
      </section>
    </>
  );
}
