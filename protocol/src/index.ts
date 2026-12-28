export type Point = { x: number; y: number };

export type Pose = Point & { z: number; yaw: number };

export type Lanelet = {
  id: number;
  left: Point[];
  right: Point[];
};

export type RoadMap = { lanelets: Lanelet[] };

export type CarState = {
  pose: Pose | null;
  speed: number | null;
  localization: "unknown" | "uninitialized" | "initializing" | "initialized";
  routing: "unknown" | "unset" | "set" | "arrived" | "changing";
  operationMode: "unknown" | "stop" | "autonomous" | "local" | "remote";
  autonomousAvailable: boolean;
  motion: "unknown" | "stopped" | "starting" | "moving";
  routeLanelets: number[];
};

/** Where the taxi has been told to go: through the waypoints in order, then to the goal. */
export type Plan = { goal: Pose; waypoints: Pose[] };

export type StreamMessage = { car: CarState | null; plan: Plan | null };

export type ClickRequest = Point;

export type ErrorResponse = { error: string };
