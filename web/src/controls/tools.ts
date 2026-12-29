import type { CarState, Plan, Point } from "@steady-taxi/protocol";
import {
  addStop,
  addWaypoint,
  placeCar,
  placeObstacle,
  placePedestrian,
  removeObject,
} from "../api.ts";

export type Tool = "place" | "stop" | "waypoint" | "parkedCar" | "pedestrian" | "remove";

type ToolSpec = {
  label: string;
  hint: string;
  /** Acts at a point; the taxi's tools act on the given taxi. */
  click: (point: Point, taxi: number) => Promise<void>;
  /** Why the tool cannot be used right now, if it cannot. */
  unavailable: (car: CarState, plan: Plan | null, shiftRunning: boolean) => string | null;
};

const needsPosition = (car: CarState) =>
  car.localization === "initialized" ? null : "Place the taxi first.";

export const TOOLS: Record<Tool, ToolSpec> = {
  place: {
    label: "Place taxi",
    hint: "Click a lane to put the taxi there, facing the way the lane runs. Its route is cleared.",
    click: placeCar,
    unavailable: (car, _plan, shiftRunning) =>
      shiftRunning && car.localization === "initialized"
        ? "A taxi cannot be moved during a shift."
        : null,
  },
  stop: {
    label: "Next stop",
    hint: "Click a lane to add a stop. The taxi sets off by itself and drives to its stops in the order they were added.",
    click: addStop,
    unavailable: needsPosition,
  },
  waypoint: {
    label: "Waypoint",
    hint: "Click a lane the taxi should pass through, without stopping, on its way to the stop it is heading for.",
    click: addWaypoint,
    unavailable: (car, plan) => needsPosition(car) ?? (plan ? null : "Add a stop first."),
  },
  parkedCar: {
    label: "Parked car",
    hint: "Click to leave a car exactly there. Beside the kerb the taxi may pass it; mid-lane it blocks the way.",
    click: placeObstacle,
    unavailable: () => null,
  },
  pedestrian: {
    label: "Pedestrian",
    hint: "Click to stand a pedestrian exactly there. On a zebra crossing they walk across instead.",
    click: placePedestrian,
    unavailable: () => null,
  },
  remove: {
    label: "Remove",
    hint: "Click a parked car or pedestrian to take it away.",
    click: removeObject,
    unavailable: () => null,
  },
};

/** The tools in the order shown, a row for the taxi and a row for the world around it. */
export const TOOL_ROWS: Tool[][] = [
  ["place", "stop", "waypoint"],
  ["parkedCar", "pedestrian", "remove"],
];
