import type { CarState, Pose } from "@steady-taxi/protocol";
import { CommandError, type Bridge } from "./bridge.ts";

const POLL_MS = 100;

export class NotReadyError extends Error {}

/** One taxi: its latest known state and the AD API sequences that move it. */
export class Car {
  state: CarState | null = null;
  goal: Pose | null = null;

  private readonly bridge: Bridge;
  private readonly engageTimeoutMs: number;

  constructor(bridge: Bridge, engageTimeoutMs = 15000) {
    this.bridge = bridge;
    this.engageTimeoutMs = engageTimeoutMs;
  }

  get placed() {
    return this.state?.localization === "initialized";
  }

  async place(pose: Pose) {
    this.requireState();
    await this.bridge.initialize(pose);
  }

  async driveTo(goal: Pose) {
    const state = this.requireState();
    if (!this.placed) throw new NotReadyError("the car has no position yet");

    if (state.routing === "set" || state.routing === "changing") {
      await this.bridge.changeRoute(goal);
    } else {
      if (state.routing === "arrived") await this.bridge.clearRoute();
      await this.bridge.setRoute(goal);
    }
    this.goal = goal;

    await this.engageWhenAvailable();
  }

  /** Drives to the first goal the car accepts, e.g. the nearest lane it can route to. */
  async driveToFirstAccepted(goals: readonly Pose[]) {
    let refusal: unknown = new NotReadyError("no goal given");
    for (const goal of goals) {
      try {
        await this.driveTo(goal);
        return goal;
      } catch (error) {
        if (!(error instanceof CommandError)) throw error;
        refusal = error;
      }
    }
    throw refusal;
  }

  private async engageWhenAvailable() {
    const deadline = Date.now() + this.engageTimeoutMs;
    while (this.state?.operationMode !== "autonomous") {
      if (this.state?.autonomousAvailable) {
        await this.bridge.engage();
        return;
      }
      if (Date.now() > deadline) throw new CommandError("autonomous mode did not become available");
      await new Promise((resolve) => setTimeout(resolve, POLL_MS));
    }
  }

  private requireState() {
    if (!this.state) throw new NotReadyError("the car is not connected");
    return this.state;
  }
}
