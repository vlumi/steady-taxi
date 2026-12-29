import type { CarState, Point, Pose, RoadMap, StreamMessage, Taxi } from "@steady-taxi/protocol";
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
  /** The taxi whose route and trail are shown and which the view follows. */
  selected: number;
  night: boolean;
  following: boolean;
  onLetGo: () => void;
  /** The moment shown, on the clock the message's times are on. */
  now: number;
  onClick?: (point: Point) => void;
  onHover?: (point: Point | null) => void;
  children?: ReactNode;
};

const ignore = () => {};

/** The map with everything on it at one moment, live or replayed. */
export function Scene({
  roadMap,
  message,
  selected,
  night,
  following,
  onLetGo,
  now,
  onClick = ignore,
  onHover = ignore,
  children,
}: Props) {
  const { taxis, shift, objects, signals } = message;
  // Recordings made before rounds have no players in them.
  const colorOf = new Map(
    (message.round?.players ?? []).flatMap((player) =>
      player.taxis.map((taxi) => [taxi, player.color] as const),
    ),
  );
  const placed = taxis.filter(isPlaced);
  const chosen = placed.find((taxi) => taxi.id === selected);
  const trail = useTrail(chosen?.car.pose ?? null);
  const carrying = new Set(shift.rides.map((ride) => ride.taxi));

  return (
    <MapView
      roadMap={roadMap}
      routeLanelets={chosen?.car.routeLanelets ?? []}
      onClick={onClick}
      onHover={onHover}
      follow={following ? (chosen?.car.pose ?? null) : null}
      onLetGo={onLetGo}
    >
      <Line className="trail" points={trail.map(({ x, y }) => [x, y])} />
      <SignalLayer lights={roadMap.trafficLights} signals={signals} />
      <RideMarkers shift={shift} now={now} />
      {placed.map(({ id, car, plan, journey }) => (
        <g key={id} className={id === selected ? undefined : "other-taxi"}>
          {car.routing === "set" && <Line className="path" points={car.path} />}
          {plan && car.routing !== "unset" && (
            <>
              {plan.waypoints.map((waypoint, i) => (
                <WaypointMarker key={i} pose={waypoint} label={i + 1} />
              ))}
              <GoalMarker pose={plan.goal} />
            </>
          )}
          {/* Recordings made before taxis had stops to come have none in them. */}
          {(journey?.stops ?? []).map((stop, i) => (
            <GoalMarker key={i} pose={stop} label={i + 1} />
          ))}
        </g>
      ))}
      <ObjectMarkers objects={objects} />
      {placed.map(({ id, car }) => (
        <TaxiMarker
          key={id}
          pose={car.pose}
          lights={lightsOf(car)}
          forHire={!carrying.has(id)}
          headlights={night}
          label={taxis.length > 1 ? id : undefined}
          color={colorOf.get(id)}
        />
      ))}
      {children}
    </MapView>
  );
}

type PlacedTaxi = Taxi & { car: CarState & { pose: Pose } };

function isPlaced(taxi: Taxi): taxi is PlacedTaxi {
  return taxi.car?.localization === "initialized" && taxi.car.pose !== null;
}

function Line({ className, points }: { className: string; points: [number, number][] }) {
  return <polyline className={className} points={points.map(([x, y]) => `${x},${-y}`).join(" ")} />;
}
