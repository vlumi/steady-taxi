import type { Point, Pose, RoadMap } from "@steady-taxi/protocol";
import { useEffect, useState } from "react";
import { fetchRoadMap, useStream } from "./api.ts";
import { ControlPanel } from "./controls/ControlPanel.tsx";
import { TOOLS, type Tool } from "./controls/tools.ts";
import { MapView } from "./map/MapView.tsx";
import { GoalMarker, WaypointMarker } from "./map/markers.tsx";
import { useLanePreview } from "./map/useLanePreview.ts";
import { RideMarkers } from "./shift/RideMarkers.tsx";
import { ShiftPanel } from "./shift/ShiftPanel.tsx";
import { lightsOf, TaxiMarker } from "./taxi/TaxiMarker.tsx";

export function App() {
  const [roadMap, setRoadMap] = useState<RoadMap | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [picked, setPicked] = useState<Tool>("destination");
  const [pointer, setPointer] = useState<Point | null>(null);
  const { car, plan, eta, shift } = useStream();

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

  const aboard = shift.rides.some((ride) => ride.status === "riding");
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
          <RideMarkers shift={shift} />
          {car && car.routing === "set" && <PlannedPath points={car.path} />}
          {showPlan &&
            plan.waypoints.map((waypoint, i) => (
              <WaypointMarker key={i} pose={waypoint} label={i + 1} />
            ))}
          {showPlan && <GoalMarker pose={plan.goal} />}
          {car?.pose && placed && (
            <TaxiMarker pose={car.pose} lights={lightsOf(car)} forHire={!aboard} />
          )}
          {preview && <Preview tool={tool} pose={preview} />}
        </MapView>
      )}
      <ControlPanel
        car={car}
        plan={plan}
        eta={eta}
        tool={tool}
        onPick={setPicked}
        run={run}
        error={error}
      />
      {car && <ShiftPanel shift={shift} run={run} />}
    </main>
  );
}

function Preview({ tool, pose }: { tool: Tool; pose: Pose }) {
  if (tool === "place") return <TaxiMarker pose={pose} ghost />;
  if (tool === "destination") return <GoalMarker pose={pose} ghost />;
  return <WaypointMarker pose={pose} ghost />;
}

function PlannedPath({ points }: { points: [number, number][] }) {
  return <polyline className="path" points={points.map(([x, y]) => `${x},${-y}`).join(" ")} />;
}
