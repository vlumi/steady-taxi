import type { CarState, Point, Pose, Ride } from "@steady-taxi/protocol";
import type { FastifyBaseLogger } from "fastify";
import type { Fleet } from "../car/fleet.ts";
import type { DrivingDistance, Shift } from "./shift.ts";

/** Seconds a taxi must have been free before the dispatcher sends it somewhere. */
const SETTLE_S = 2;
/** Seconds before the dispatcher tries again a taxi whose last orders failed. */
const RETRY_S = 8;

/**
 * Drives the taxis handed to it through a shift: each one that stands free goes to its
 * passenger's drop-off, or to the nearest waiting passenger no other such taxi is going for.
 */
export class Dispatcher {
  private readonly driven = new Set<number>();
  private readonly freeSince = new Map<number, number>();
  /** Taxis with an order on its way to them, and those given a route they have yet to set off on. */
  private readonly ordered = new Set<number>();
  private readonly routed = new Set<number>();
  private readonly headingFor = new Map<number, number>();

  private readonly fleet: Fleet;
  private readonly shift: Shift;
  private readonly lanePoseAt: (point: Point) => Pose | undefined;
  private readonly drivingDistance: DrivingDistance;
  private readonly log: FastifyBaseLogger;

  constructor(
    fleet: Fleet,
    shift: Shift,
    lanePoseAt: (point: Point) => Pose | undefined,
    drivingDistance: DrivingDistance,
    log: FastifyBaseLogger,
  ) {
    this.fleet = fleet;
    this.shift = shift;
    this.lanePoseAt = lanePoseAt;
    this.drivingDistance = drivingDistance;
    this.log = log;
  }

  drives(taxi: number) {
    return this.driven.has(taxi);
  }

  setDriving(taxi: number, driving: boolean) {
    if (driving) this.driven.add(taxi);
    else this.driven.delete(taxi);
    this.headingFor.delete(taxi);
    this.freeSince.delete(taxi);
    this.routed.delete(taxi);
  }

  tick(now: number) {
    const { running, rides, boarding } = this.shift.snapshot;
    for (const { id, car } of this.fleet.taxis) {
      if (running && this.routed.has(id) && car.state?.routing === "set") this.setOff(id);
      if (running && car.state?.pose && this.lostItsPassenger(id, rides)) {
        this.headingFor.delete(id);
        const goal = this.goalFor(id, car.state.pose, rides);
        if (goal && !this.ordered.has(id)) this.send(id, goal, now);
      }
      const free =
        running &&
        this.driven.has(id) &&
        !boarding.includes(id) &&
        !car.beingPutBack &&
        car.state &&
        isFree(car.state);
      if (!free) {
        this.freeSince.delete(id);
        continue;
      }
      const since = this.freeSince.get(id) ?? now;
      this.freeSince.set(id, since);
      if (now - since < SETTLE_S * 1000 || this.ordered.has(id)) continue;

      const goal = this.goalFor(id, car.state!.pose!, rides);
      if (goal) this.send(id, goal, now);
    }
  }

  /** Whether the passenger a taxi is on its way to has gone: given up, or taken by another taxi. */
  private lostItsPassenger(taxi: number, rides: Ride[]) {
    const wanted = this.headingFor.get(taxi);
    return (
      wanted !== undefined &&
      !rides.some((ride) => ride.taxi === taxi) &&
      !rides.some((ride) => ride.id === wanted && ride.status === "waiting")
    );
  }

  /** Where a free taxi should go: its passenger's drop-off, or the nearest unclaimed pickup. */
  private goalFor(taxi: number, from: Pose, rides: Ride[]): Point | undefined {
    const aboard = rides.find((ride) => ride.taxi === taxi);
    if (aboard) {
      this.headingFor.delete(taxi);
      return aboard.dropoff;
    }

    const claimed = new Set(
      [...this.headingFor].filter(([other]) => other !== taxi).map(([, ride]) => ride),
    );
    const nearest = rides
      .filter((ride) => ride.status === "waiting" && !claimed.has(ride.id))
      .map((ride) => ({ ride, metres: this.drivingDistance(from, ride.pickup) }))
      .sort((a, b) => a.metres - b.metres)[0];
    if (!nearest) return undefined;
    this.headingFor.set(taxi, nearest.ride.id);
    return nearest.ride.pickup;
  }

  private send(taxi: number, goal: Point, now: number) {
    const pose = this.lanePoseAt(goal);
    if (!pose) return;
    this.ordered.add(taxi);
    this.fleet
      .car(taxi)
      .setDestination(pose)
      .then(
        () => {
          this.routed.add(taxi);
          this.log.info({ taxi, goal }, "dispatched");
        },
        (error: unknown) => {
          this.log.warn({ err: error, taxi, goal }, "could not dispatch the taxi");
          this.freeSince.set(taxi, now + (RETRY_S - SETTLE_S) * 1000);
        },
      )
      .finally(() => this.ordered.delete(taxi));
  }

  private setOff(taxi: number) {
    if (this.ordered.has(taxi)) return;
    this.ordered.add(taxi);
    this.routed.delete(taxi);
    this.fleet
      .car(taxi)
      .go()
      .catch((error: unknown) => this.log.warn({ err: error, taxi }, "could not set the taxi off"))
      .finally(() => this.ordered.delete(taxi));
  }
}

/** Placed, standing, and neither driving a route nor about to. */
function isFree(car: CarState) {
  return (
    car.localization === "initialized" &&
    car.pose !== null &&
    car.operationMode !== "autonomous" &&
    car.motion === "stopped" &&
    (car.routing === "unset" || car.routing === "arrived")
  );
}
