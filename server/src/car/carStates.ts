import type { CarState } from "@steady-taxi/protocol";

/** A placed taxi at rest with no route: the starting point for test states. */
export const parked: CarState = {
  pose: { x: 0, y: 0, z: 2, yaw: 0 },
  speed: 0,
  localization: "initialized",
  routing: "unset",
  operationMode: "stop",
  autonomousAvailable: false,
  motion: "stopped",
  routeLanelets: [],
  acceleration: 0,
  indicators: "none",
  hazardLights: false,
  path: [],
  slowingFor: [],
  remaining: null,
  doors: ["closed", "closed"],
};
