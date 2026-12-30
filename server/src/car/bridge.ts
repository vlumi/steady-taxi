import type { Plan, Pose, SignalState, WorldObject } from "@steady-taxi/protocol";

/** The car refused a command, or could not be asked; the message says why. */
export class CommandError extends Error {}

/** What the city can ask of a car. */
export type Bridge = {
  initialize(pose: Pose): Promise<void>;
  setRoute(plan: Plan): Promise<void>;
  changeRoute(plan: Plan): Promise<void>;
  clearRoute(): Promise<void>;
  engage(): Promise<void>;
  stop(): Promise<void>;
  setDoors(open: boolean): Promise<void>;
  /** Makes the objects the car perceives exactly these. */
  syncObjects(objects: WorldObject[]): Promise<void>;
  /** Tells the car what the traffic lights show; it has to be told again every moment. */
  showSignals(signals: SignalState[]): Promise<void>;
};
