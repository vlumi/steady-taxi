import type { CarState, Plan, Point } from "@steady-taxi/protocol";
import { addWaypoint, placeCar, setDestination } from "../api.ts";

export type Tool = "place" | "destination" | "waypoint";

type ToolSpec = {
  label: string;
  hint: string;
  click: (point: Point) => Promise<void>;
  /** Why the tool cannot be used right now, if it cannot. */
  unavailable: (car: CarState, plan: Plan | null) => string | null;
};

const needsPosition = (car: CarState) =>
  car.localization === "initialized" ? null : "Place the taxi first.";

export const TOOLS: Record<Tool, ToolSpec> = {
  place: {
    label: "Place taxi",
    hint: "Click a lane to put the taxi there, facing the way the lane runs. Its route is cleared.",
    click: placeCar,
    unavailable: () => null,
  },
  destination: {
    label: "Destination",
    hint: "Click a lane to set where the taxi should go, then press Go.",
    click: setDestination,
    unavailable: needsPosition,
  },
  waypoint: {
    label: "Waypoint",
    hint: "Click a lane the taxi should pass through on its way. Waypoints are visited in order.",
    click: addWaypoint,
    unavailable: (car, plan) => needsPosition(car) ?? (plan ? null : "Set a destination first."),
  },
};

export const TOOL_ORDER: Tool[] = ["place", "destination", "waypoint"];
