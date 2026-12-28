import type { Point, Pose, RoadMap } from "@steady-taxi/protocol";
import { useEffect, useState } from "react";
import { fetchRoadMap, useStream } from "./api.ts";
import { ControlPanel } from "./controls/ControlPanel.tsx";
import { TOOLS, type Tool } from "./controls/tools.ts";
import { MapView } from "./map/MapView.tsx";
import { CarMarker, GoalMarker, WaypointMarker } from "./map/markers.tsx";
import { useLanePreview } from "./map/useLanePreview.ts";

export function App() {
  const [roadMap, setRoadMap] = useState<RoadMap | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [picked, setPicked] = useState<Tool>("destination");
  const [pointer, setPointer] = useState<Point | null>(null);
  const { car, plan } = useStream();

  useEffect(() => {
    fetchRoadMap().then(setRoadMap, (cause: Error) => setError(cause.message));
  }, []);

  const placed = car?.localization === "initialized";
  const tool =
    car && TOOLS[picked].unavailable(car, plan) === null
      ? picked
      : placed
        ? "destination"
        : "place";
  const preview = useLanePreview(car ? pointer : null);

  const run = (action: () => Promise<void>) => {
    action().then(
      () => setError(null),
      (cause: Error) => setError(cause.message),
    );
  };

  const onClick = (point: Point) => {
    if (!car) return;
    run(async () => {
      await TOOLS[tool].click(point);
      if (tool === "place") setPicked("destination");
    });
  };

  const showPlan = plan && car && car.routing !== "unset" && car.routing !== "unknown";

  return (
    <main>
      {roadMap && (
        <MapView
          roadMap={roadMap}
          routeLanelets={car?.routeLanelets ?? []}
          onClick={onClick}
          onHover={setPointer}
        >
          {showPlan &&
            plan.waypoints.map((waypoint, i) => (
              <WaypointMarker key={i} pose={waypoint} label={i + 1} />
            ))}
          {showPlan && <GoalMarker pose={plan.goal} />}
          {car?.pose && placed && <CarMarker pose={car.pose} />}
          {preview && <Preview tool={tool} pose={preview} />}
        </MapView>
      )}
      <ControlPanel car={car} plan={plan} tool={tool} onPick={setPicked} run={run} error={error} />
    </main>
  );
}

function Preview({ tool, pose }: { tool: Tool; pose: Pose }) {
  if (tool === "place") return <CarMarker pose={pose} ghost />;
  if (tool === "destination") return <GoalMarker pose={pose} ghost />;
  return <WaypointMarker pose={pose} ghost />;
}
