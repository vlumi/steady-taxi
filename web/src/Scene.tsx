import type { Point, RoadMap, StreamMessage } from "@steady-taxi/protocol";
import type { ReactNode } from "react";
import { MapView } from "./map/MapView.tsx";
import { GoalMarker, WaypointMarker } from "./map/markers.tsx";
import { RideMarkers } from "./shift/RideMarkers.tsx";
import { lightsOf, TaxiMarker } from "./taxi/TaxiMarker.tsx";
import { useTrail } from "./taxi/useTrail.ts";
import { ObjectMarkers } from "./world/ObjectMarkers.tsx";
import { SignalLayer } from "./world/SignalLayer.tsx";

type Props = {
  roadMap: RoadMap;
  message: StreamMessage;
  night: boolean;
  following: boolean;
  onLetGo: () => void;
  /** The moment shown, in milliseconds since the epoch; the present unless replaying. */
  now?: number;
  onClick?: (point: Point) => void;
  onHover?: (point: Point | null) => void;
  children?: ReactNode;
};

const ignore = () => {};

/** The map with everything on it at one moment, live or replayed. */
export function Scene({
  roadMap,
  message,
  night,
  following,
  onLetGo,
  now = Date.now(),
  onClick = ignore,
  onHover = ignore,
  children,
}: Props) {
  const { car, plan, shift, objects, signals } = message;
  const placed = car?.localization === "initialized";
  const trail = useTrail(placed ? (car?.pose ?? null) : null);
  const aboard = shift.rides.some((ride) => ride.status === "riding");
  const showPlan = plan && car && car.routing !== "unset" && car.routing !== "unknown";

  return (
    <MapView
      roadMap={roadMap}
      routeLanelets={car?.routeLanelets ?? []}
      onClick={onClick}
      onHover={onHover}
      follow={following && placed ? (car?.pose ?? null) : null}
      onLetGo={onLetGo}
    >
      <Line className="trail" points={trail.map(({ x, y }) => [x, y])} />
      <SignalLayer lights={roadMap.trafficLights} signals={signals} />
      <RideMarkers shift={shift} now={now} />
      {car && car.routing === "set" && <Line className="path" points={car.path} />}
      <ObjectMarkers objects={objects} />
      {showPlan &&
        plan.waypoints.map((waypoint, i) => (
          <WaypointMarker key={i} pose={waypoint} label={i + 1} />
        ))}
      {showPlan && <GoalMarker pose={plan.goal} />}
      {car?.pose && placed && (
        <TaxiMarker pose={car.pose} lights={lightsOf(car)} forHire={!aboard} headlights={night} />
      )}
      {children}
    </MapView>
  );
}

function Line({ className, points }: { className: string; points: [number, number][] }) {
  return <polyline className={className} points={points.map(([x, y]) => `${x},${-y}`).join(" ")} />;
}
