import type { CarState, Journey, Pose } from "@steady-taxi/protocol";
import type { FastifyBaseLogger } from "fastify";
import { type Car, isFree, NotReadyError } from "./car.ts";
import type { Fleet } from "./fleet.ts";

/** Seconds a taxi must have stood free before it is sent on, so that whoever it stopped for can begin boarding. */
const SETTLE_S = 2;
/** Seconds before a stop the taxi could not be routed to is tried again. */
const RETRY_S = 8;
/** Seconds a taxi may stand on its route, driving and with nothing it says it waits for, before it counts as stuck. */
const STUCK_AFTER_S = 20;
/** Something a taxi is still approaching explains its standing only within this many metres. */
const WAITING_REACH = 15;

const STUCK = "It cannot get any further on this route.";
const NO_WAY = "No way was found to its next stop.";

/**
 * Each taxi's stops still to come, in order. A taxi with somewhere to go sets off by itself,
 * and on arriving goes on to its next stop, unless it is being held.
 */
export class Journeys {
  private readonly stops = new Map<number, Pose[]>();
  private readonly held = new Set<number>();
  /** Orders on their way to a taxi, which is given no other until they are through. */
  private readonly ordered = new Map<number, Promise<void>>();
  private readonly freeSince = new Map<number, number>();
  private readonly standingSince = new Map<number, number>();
  private readonly trouble = new Map<number, string>();

  private readonly fleet: Fleet;
  private readonly isBusy: (taxi: number) => boolean;
  private readonly log: FastifyBaseLogger;

  /** `isBusy` tells of a taxi that is not to be sent anywhere just now. */
  constructor(fleet: Fleet, isBusy: (taxi: number) => boolean, log: FastifyBaseLogger) {
    this.fleet = fleet;
    this.isBusy = isBusy;
    this.log = log;
  }

  of(taxi: number): Journey {
    return {
      stops: this.stops.get(taxi) ?? [],
      held: this.held.has(taxi),
      trouble: this.trouble.get(taxi) ?? null,
    };
  }

  addStop(taxi: number, stop: Pose) {
    if (this.fleet.car(taxi).state?.localization !== "initialized") {
      throw new NotReadyError("place the taxi first");
    }
    this.stops.set(taxi, [...this.of(taxi).stops, stop]);
  }

  removeLastStop(taxi: number) {
    this.stops.set(taxi, this.of(taxi).stops.slice(0, -1));
  }

  /**
   * Gives up on what the taxi is heading for and lets it go on to the stop after: its
   * route if it has one, and otherwise the next stop, to which no way was found.
   */
  async skip(taxi: number) {
    const car = this.fleet.car(taxi);
    this.trouble.delete(taxi);
    if (car.state?.routing === "set" || car.state?.routing === "changing") {
      await this.ordered.get(taxi);
      await this.order(taxi, () => car.clearRoute());
    } else {
      this.stops.set(taxi, this.of(taxi).stops.slice(1));
      this.freeSince.delete(taxi);
    }
  }

  /** Whether the taxi stands on its route with nothing in its way and gets nowhere. */
  isStuck(taxi: number) {
    return this.trouble.get(taxi) === STUCK;
  }

  /** Stops the taxi where it is, to stay until it is let go on. */
  async hold(taxi: number) {
    const car = this.fleet.car(taxi);
    this.held.add(taxi);
    await this.ordered.get(taxi);
    await car.stop();
  }

  resume(taxi: number) {
    this.fleet.car(taxi);
    this.held.delete(taxi);
  }

  /** Drops everything the taxi was going to do, its present route too. */
  async clear(taxi: number) {
    await this.startingAfresh(taxi, (car) => car.clearRoute());
  }

  /** Puts the taxi somewhere else, with nothing left to do. */
  async place(taxi: number, pose: Pose) {
    await this.startingAfresh(taxi, (car) => car.place(pose));
  }

  /** The taxi is gone. */
  forget(taxi: number) {
    this.stops.delete(taxi);
    this.held.delete(taxi);
    this.freeSince.delete(taxi);
    this.standingSince.delete(taxi);
    this.trouble.delete(taxi);
  }

  private async startingAfresh(taxi: number, act: (car: Car) => Promise<void>) {
    const car = this.fleet.car(taxi);
    this.stops.delete(taxi);
    this.held.delete(taxi);
    this.trouble.delete(taxi);
    await this.ordered.get(taxi);
    await this.order(taxi, () => act(car));
  }

  tick(now: number) {
    for (const { id, car } of this.fleet.taxis) {
      const state = car.state;
      const idle = state && !car.beingPutBack && !this.isBusy(id) && !this.held.has(id);
      if (!idle || !isFree(state)) this.freeSince.delete(id);
      else if (!this.freeSince.has(id)) this.freeSince.set(id, now);
      this.noteStanding(id, idle ? state : null, now);
      if (!idle || this.ordered.has(id)) continue;

      if (state.routing === "set" && state.operationMode !== "autonomous") {
        this.order(id, () => car.go()).catch(this.warn(id, "set off"));
        continue;
      }
      const [next] = this.of(id).stops;
      if (!next || !isFree(state)) continue;
      if (now - this.freeSince.get(id)! < SETTLE_S * 1000) continue;

      this.order(id, async () => {
        try {
          await car.setDestination(next);
        } catch (error) {
          this.freeSince.set(id, now + (RETRY_S - SETTLE_S) * 1000);
          this.trouble.set(id, NO_WAY);
          throw error;
        }
        this.trouble.delete(id);
        this.freeSince.delete(id);
        this.stops.set(
          id,
          this.of(id).stops.filter((stop) => stop !== next),
        );
      }).catch(this.warn(id, "head for its next stop"));
    }
  }

  /** Notices a taxi that is driving its route and yet stands, with nothing it says it is waiting for. */
  private noteStanding(taxi: number, state: CarState | null, now: number) {
    const standing =
      state !== null &&
      state.routing === "set" &&
      state.operationMode === "autonomous" &&
      state.motion === "stopped" &&
      !state.slowingFor.some(
        (reason) => reason.status === "stopped" || reason.distance < WAITING_REACH,
      );
    if (!standing) {
      this.standingSince.delete(taxi);
      if (this.trouble.get(taxi) === STUCK) this.trouble.delete(taxi);
      return;
    }
    if (!this.standingSince.has(taxi)) this.standingSince.set(taxi, now);
    if (now - this.standingSince.get(taxi)! >= STUCK_AFTER_S * 1000) this.trouble.set(taxi, STUCK);
  }

  private order(taxi: number, act: () => Promise<void>) {
    const done = act().finally(() => this.ordered.delete(taxi));
    this.ordered.set(
      taxi,
      done.catch(() => {}),
    );
    return done;
  }

  private warn(taxi: number, what: string) {
    return (error: unknown) => this.log.warn({ err: error, taxi }, `the taxi could not ${what}`);
  }
}
