import type { Point, RoadMap } from "@steady-taxi/protocol";
import { useEffect, useState } from "react";
import { fetchRoadMap, placeCar, sendCar, useStream } from "./api.ts";
import { CarMarker, GoalMarker } from "./car/CarMarker.tsx";
import { StatusPanel } from "./car/StatusPanel.tsx";
import { MapView } from "./map/MapView.tsx";

export function App() {
  const [roadMap, setRoadMap] = useState<RoadMap | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { car, goal } = useStream();

  useEffect(() => {
    fetchRoadMap().then(setRoadMap, (cause: Error) => setError(cause.message));
  }, []);

  const onClick = (point: Point) => {
    if (!car) return;
    const act = car.localization === "initialized" ? sendCar : placeCar;
    act(point).then(
      () => setError(null),
      (cause: Error) => setError(cause.message),
    );
  };

  return (
    <main>
      {roadMap && (
        <MapView roadMap={roadMap} routeLanelets={car?.routeLanelets ?? []} onClick={onClick}>
          {goal && car?.routing === "set" && <GoalMarker pose={goal} />}
          {car?.pose && car.localization === "initialized" && <CarMarker pose={car.pose} />}
        </MapView>
      )}
      <StatusPanel car={car} error={error} />
    </main>
  );
}
