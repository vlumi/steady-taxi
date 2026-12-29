import type { CarState, Point, Pose, Ride, ShiftState } from "@steady-taxi/protocol";
import type { RoadPosition } from "../map/drivingDistance.ts";
import { distance, projectOntoSegment } from "../map/geometry.ts";
import type { RoadLanelet } from "../map/lanelet2.ts";
import { randomSpot, randomSpotAwayFrom } from "./spots.ts";

export type ShiftRules = {
  zoneRadius: number;
  /** Seconds a passenger waits beyond the time a taxi needs to reach them. */
  patience: number;
  /** Metres per second a taxi is reckoned to average on its way to a pickup, stops included. */
  approachSpeed: number;
  /** Seconds of patience added for every passenger already waiting per taxi. */
  queueing: number;
  /** Seconds the taxi must stand in a zone for a passenger to get in or out. */
  boarding: number;
  maxWaiting: number;
  /** Seconds between new requests, lowest and highest. */
  spawnEvery: [number, number];
  minRideDistance: number;
  baseFare: number;
  farePerMetre: number;
  /** Added to the fare for every metre the nearest taxi has to come. */
  callOutPerMetre: number;
  /** Share of the fare added as a tip for a pickup with all the patience left. */
  topTip: number;
};

export const DEFAULT_RULES: ShiftRules = {
  zoneRadius: 12,
  patience: 45,
  approachSpeed: 4,
  queueing: 45,
  boarding: 4,
  maxWaiting: 3,
  spawnEvery: [15, 40],
  minRideDistance: 120,
  baseFare: 3,
  farePerMetre: 0.012,
  callOutPerMetre: 0.004,
  topTip: 0.3,
};

const STANDING_SPEED = 0.1;
/** The doors stay open this long after a passenger has got in or out. */
const DOORS_LINGER_MS = 1500;

/** How far Autoware's sample vehicle reaches behind and ahead of its pose, which is at the rear axle. */
const BODY = { rear: -1.1, front: 3.79 };

/** Metres of driving from one place to another; Infinity when there is no way. */
export type DrivingDistance = (from: RoadPosition, to: RoadPosition) => number;

/** What the shift remembers about one taxi between ticks. */
type Standing = { since: number | null; doorsOpenUntil: number; turnedAway: boolean };

/**
 * A shift of ride requests. Each taxi carries one passenger at a time and serves
 * a zone by standing with any part of it inside, on any lane and facing either way.
 */
export class Shift {
  private state: ShiftState;
  private nextId = 1;
  private nextRequestAt = 0;
  private standing = new Map<number, Standing>();
  private poses = new Map<number, Pose>();
  private tips = new Map<number, number>();

  private readonly lanes: RoadLanelet[];
  private readonly drivingDistance: DrivingDistance;
  private readonly rules: ShiftRules;
  private readonly random: () => number;

  /** Passengers wait and get out beside the given lanes. */
  constructor(
    lanes: RoadLanelet[],
    drivingDistance: DrivingDistance,
    rules = DEFAULT_RULES,
    random: () => number = Math.random,
  ) {
    this.lanes = lanes;
    this.drivingDistance = drivingDistance;
    this.rules = rules;
    this.random = random;
    this.state = this.idle();
  }

  get snapshot(): ShiftState {
    return this.state;
  }

  start(now: number) {
    this.state = { ...this.idle(), running: true };
    this.nextRequestAt = now;
    this.standing.clear();
    this.poses.clear();
    this.tips.clear();
  }

  end(now: number) {
    this.state = { ...this.state, running: false, boarding: [], rides: [] };
    this.announce(now, `Shift over: ${this.state.delivered} delivered`);
  }

  /** Advances the shift to one taxi's latest state. */
  tick(taxi: number, car: CarState, now: number) {
    if (!this.state.running) return;
    if (car.pose) this.poses.set(taxi, car.pose);
    else this.poses.delete(taxi);
    this.expire(now);
    this.request(now);

    const memory = this.standing.get(taxi) ?? { since: null, doorsOpenUntil: 0, turnedAway: false };
    this.standing.set(taxi, memory);
    const still = car.pose !== null && Math.abs(car.speed ?? 0) < STANDING_SPEED;
    const due = still ? this.serviceDueAt(taxi, car.pose!) : undefined;
    this.turnAway(taxi, memory, still && !due && this.fullAtPickup(taxi, car.pose!), now);
    if (!due) {
      memory.since = null;
      this.setBoarding(taxi, still && now < memory.doorsOpenUntil);
      return;
    }
    memory.since ??= now;
    this.setBoarding(taxi, true);
    if (now - memory.since < this.rules.boarding * 1000) return;

    if (due.status === "riding") this.setDown(due, now);
    else this.pickUp(due, taxi, now);
    memory.since = null;
    memory.doorsOpenUntil = now + DOORS_LINGER_MS;
  }

  /** The ride a taxi could serve where it stands: its passenger's drop-off, or a pickup. */
  private serviceDueAt(taxi: number, at: Pose): Ride | undefined {
    const aboard = this.state.rides.find((ride) => ride.taxi === taxi);
    if (aboard) return this.reaches(at, aboard.dropoff) ? aboard : undefined;
    return this.waitingAt(at);
  }

  private waitingAt(at: Pose) {
    return this.state.rides.find(
      (ride) => ride.status === "waiting" && this.reaches(at, ride.pickup),
    );
  }

  private fullAtPickup(taxi: number, at: Pose) {
    return this.state.rides.some((ride) => ride.taxi === taxi) && this.waitingAt(at) !== undefined;
  }

  /** Says once per stop that a taxi with a passenger aboard cannot take the one waiting here. */
  private turnAway(taxi: number, memory: Standing, full: boolean, now: number) {
    if (full && !memory.turnedAway) this.announce(now, `Taxi ${taxi} already has a passenger`);
    memory.turnedAway = full;
  }

  /** Whether any part of a taxi standing at the pose is inside the zone around a centre. */
  private reaches(at: Pose, centre: Point) {
    const along = (metres: number) => ({
      x: at.x + metres * Math.cos(at.yaw),
      y: at.y + metres * Math.sin(at.yaw),
      z: at.z,
    });
    const nearest = projectOntoSegment(centre, along(BODY.rear), along(BODY.front));
    return nearest.distance <= this.rules.zoneRadius;
  }

  private setDown(ride: Ride, now: number) {
    const paid = ride.fare + (this.tips.get(ride.id) ?? 0);
    this.update({
      rides: this.state.rides.filter((other) => other !== ride),
      earnings: this.state.earnings + paid,
      delivered: this.state.delivered + 1,
    });
    this.announce(now, `Delivered: +${paid.toFixed(2)}`);
  }

  private pickUp(ride: Ride, taxi: number, now: number) {
    const patienceLeft = (ride.expiresAt - now) / (ride.expiresAt - ride.requestedAt);
    this.tips.set(ride.id, ride.fare * this.rules.topTip * patienceLeft);
    this.update({
      rides: this.state.rides.map((other) =>
        other === ride ? { ...other, status: "riding" as const, taxi } : other,
      ),
    });
    this.announce(now, "Passenger aboard");
  }

  private setBoarding(taxi: number, boarding: boolean) {
    if (this.state.boarding.includes(taxi) === boarding) return;
    this.update({
      boarding: boarding
        ? [...this.state.boarding, taxi]
        : this.state.boarding.filter((other) => other !== taxi),
    });
  }

  private expire(now: number) {
    const gaveUp = this.state.rides.filter(
      (ride) => ride.status === "waiting" && ride.expiresAt <= now,
    );
    if (gaveUp.length === 0) return;
    this.update({
      rides: this.state.rides.filter((ride) => !gaveUp.includes(ride)),
      missed: this.state.missed + gaveUp.length,
    });
    this.announce(now, "A passenger gave up waiting");
  }

  private request(now: number) {
    const waiting = this.state.rides.filter((ride) => ride.status === "waiting").length;
    if (now < this.nextRequestAt || waiting >= this.rules.maxWaiting) return;

    const pickup = randomSpot(this.lanes, this.random);
    const dropoff = randomSpotAwayFrom(this.lanes, pickup, this.rules.minRideDistance, this.random);
    const approach = this.approachTo(pickup);
    const taxis = Math.max(1, this.poses.size);
    const patience =
      this.rules.patience +
      approach / this.rules.approachSpeed +
      (waiting / taxis) * this.rules.queueing;
    const ride: Ride = {
      id: this.nextId++,
      pickup,
      dropoff,
      status: "waiting",
      taxi: null,
      requestedAt: now,
      expiresAt: now + patience * 1000,
      fare:
        this.rules.baseFare +
        this.rules.farePerMetre * distance(pickup, dropoff) +
        this.rules.callOutPerMetre * approach,
    };
    this.update({ rides: [...this.state.rides, ride] });

    const [soonest, latest] = this.rules.spawnEvery;
    this.nextRequestAt = now + (soonest + this.random() * (latest - soonest)) * 1000;
  }

  /** Metres the nearest taxi has to drive to a pickup, setting its passenger down on the way. */
  private approachTo(pickup: Point) {
    const ways = [...this.poses].map(([taxi, pose]) => {
      const aboard = this.state.rides.find((ride) => ride.taxi === taxi);
      return aboard
        ? this.wayBetween(pose, aboard.dropoff) + this.wayBetween(aboard.dropoff, pickup)
        : this.wayBetween(pose, pickup);
    });
    return ways.length > 0 ? Math.min(...ways) : 0;
  }

  /** The driving distance, or the straight line from a place the lanes do not lead on from. */
  private wayBetween(from: RoadPosition, to: RoadPosition) {
    const driven = this.drivingDistance(from, to);
    return Number.isFinite(driven) ? driven : distance(from, to);
  }

  private update(changes: Partial<ShiftState>) {
    this.state = { ...this.state, ...changes };
  }

  private announce(now: number, text: string) {
    this.update({ lastEvent: { at: now, text } });
  }

  private idle(): ShiftState {
    return {
      running: false,
      zoneRadius: this.rules.zoneRadius,
      boarding: [],
      rides: [],
      earnings: 0,
      delivered: 0,
      missed: 0,
      lastEvent: null,
    };
  }
}
