import type { CarState } from "@steady-taxi/protocol";
import { clearRoute, go, stop } from "../api.ts";

type Props = { taxi: number; car: CarState; run: (action: () => Promise<void>) => void };

export function JourneyButtons({ taxi, car, run }: Props) {
  const driving = car.operationMode === "autonomous";
  const hasRoute = car.routing === "set" || car.routing === "changing";
  return (
    <section className="journey">
      {driving ? (
        <button className="primary" onClick={() => run(() => stop(taxi))}>
          Stop
        </button>
      ) : (
        <button className="primary" disabled={!hasRoute} onClick={() => run(() => go(taxi))}>
          Go
        </button>
      )}
      <button
        disabled={!hasRoute && car.routing !== "arrived"}
        onClick={() => run(() => clearRoute(taxi))}
      >
        Clear route
      </button>
    </section>
  );
}
