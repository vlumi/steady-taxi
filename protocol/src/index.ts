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

export type StreamMessage = { car: CarState | null; goal: Pose | null };

export type ClickRequest = Point;

export type ErrorResponse = { error: string };
