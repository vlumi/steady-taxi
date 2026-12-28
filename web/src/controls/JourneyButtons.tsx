import type { CarState } from "@steady-taxi/protocol";
import { clearRoute, go, stop } from "../api.ts";

type Props = { car: CarState; run: (action: () => Promise<void>) => void };

export function JourneyButtons({ car, run }: Props) {
  const driving = car.operationMode === "autonomous";
  const hasRoute = car.routing === "set" || car.routing === "changing";
  return (
    <section className="journey">
      {driving ? (
        <button className="primary" onClick={() => run(stop)}>
          Stop
        </button>
      ) : (
        <button className="primary" disabled={!hasRoute} onClick={() => run(go)}>
          Go
        </button>
      )}
      <button disabled={!hasRoute && car.routing !== "arrived"} onClick={() => run(clearRoute)}>
        Clear route
      </button>
    </section>
  );
}
