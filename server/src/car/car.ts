import type { CarState, Plan, Pose } from "@steady-taxi/protocol";
import { CommandError, type Bridge } from "./bridge.ts";

const POLL_MS = 100;

/** The command makes no sense in the car's current state. */
export class NotReadyError extends Error {}

/** One taxi: its latest known state and the AD API sequences that move it. */
export class Car {
  state: CarState | null = null;
  plan: Plan | null = null;
  /** Whether the taxi is being put back on its route, and should be given no other orders meanwhile. */
  beingPutBack = false;

  private readonly bridge: Bridge;
  private readonly timeoutMs: number;
  private readonly settleMs: number;

  /** `settleMs` is how long a newly placed taxi is given to start finding itself before it is asked whether it has. */
  constructor(bridge: Bridge, timeoutMs = 15000, settleMs = 1000) {
    this.bridge = bridge;
    this.timeoutMs = timeoutMs;
    this.settleMs = settleMs;
  }

  /** Puts the taxi at a pose, wherever it was; any route it had is dropped. */
  async place(pose: Pose) {
    this.connected();
    await this.clearRoute();
    await this.bridge.initialize(pose);
  }

  /**
   * Puts a taxi that has left its route back at a pose on it, with the plan it had, and
   * sets it off again if it was driving.
   */
  async putBack(pose: Pose) {
    this.beingPutBack = true;
    try {
      await this.backOnRoute(pose);
    } finally {
      this.beingPutBack = false;
    }
  }

  private async backOnRoute(pose: Pose) {
    const plan = this.plan;
    const wasDriving = this.connected().operationMode === "autonomous";
    await this.place(pose);
    await this.until((state) => state.routing === "unset", "the old route did not clear");
    await new Promise((resolve) => setTimeout(resolve, this.settleMs));
    await this.until(
      (state) => state.localization === "initialized",
      "the taxi did not find itself where it was put",
    );
    if (!plan) return;
    await this.follow(plan);
    if (!wasDriving) return;
    await this.until((state) => state.routing === "set", "the route was not taken up again");
    await this.go();
  }

  async setDestination(goal: Pose) {
    await this.follow({ goal, waypoints: [] });
  }

  async addWaypoint(waypoint: Pose) {
    if (!this.plan) throw new NotReadyError("set a destination first");
    await this.follow({ ...this.plan, waypoints: [...this.plan.waypoints, waypoint] });
  }

  async go() {
    if (this.connected().routing !== "set") throw new NotReadyError("the taxi has no route");
    await this.until(
      (state) => state.autonomousAvailable || state.operationMode === "autonomous",
      "autonomous mode did not become available",
    );
    if (this.state?.operationMode !== "autonomous") await this.bridge.engage();
  }

  async stop() {
    this.connected();
    await this.bridge.stop();
  }

  async setDoors(open: boolean) {
    this.connected();
    await this.bridge.setDoors(open);
  }

  async clearRoute() {
    const state = this.connected();
    this.plan = null;
    if (state.routing === "unset" || state.routing === "unknown") return;
    if (state.operationMode === "autonomous" || state.motion !== "stopped") {
      await this.bridge.stop();
      await this.until(
        (state) => state.operationMode === "stop" && state.motion === "stopped",
        "the taxi did not stop",
      );
    }
    await this.bridge.clearRoute();
  }

  private async follow(plan: Plan) {
    const state = this.connected();
    if (state.localization !== "initialized") throw new NotReadyError("place the taxi first");

    if (state.routing === "set" || state.routing === "changing") {
      await this.bridge.changeRoute(plan);
    } else {
      if (state.routing === "arrived") await this.bridge.clearRoute();
      await this.bridge.setRoute(plan);
    }
    this.plan = plan;
  }

  private async until(reached: (state: CarState) => boolean, failure: string) {
    const deadline = Date.now() + this.timeoutMs;
    while (!reached(this.connected())) {
      if (Date.now() > deadline) throw new CommandError(failure);
      await new Promise((resolve) => setTimeout(resolve, POLL_MS));
    }
  }

  private connected() {
    if (!this.state) throw new NotReadyError("the taxi is not connected");
    return this.state;
  }
}

/** Placed and standing, with no route left to drive. */
export function isFree(car: CarState) {
  return (
    car.localization === "initialized" &&
    car.pose !== null &&
    car.motion === "stopped" &&
    (car.routing === "unset" || car.routing === "arrived")
  );
}
