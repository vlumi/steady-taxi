import type { CarState, Point, Pose, Ride, ShiftLevel, ShiftState } from "@steady-taxi/protocol";
import type { RoadPosition } from "../map/roadPosition.ts";
import { distance, projectOntoSegment } from "../map/geometry.ts";
import type { RoadLanelet } from "../map/lanelet2.ts";
import { laneHeadingAt, randomSpot, randomSpotAwayFrom } from "./spots.ts";

export type ShiftRules = {
  /** How long a shift lasts. */
  minutes: number;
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
  /** Taken off the score for every passenger who gave up. */
  missedPenalty: number;
  /** The share of passengers in a hurry, and what that does to their patience and fare. */
  hurriedShare: number;
  hurriedPatience: number;
  hurriedFare: number;
  /** The share of passengers who must be set down on their side of the road, and what they pay for it. */
  kerbShare: number;
  kerbFare: number;
};

export const DEFAULT_RULES: ShiftRules = {
  minutes: 8,
  zoneRadius: 12,
  patience: 45,
  approachSpeed: 5,
  queueing: 45,
  boarding: 4,
  maxWaiting: 3,
  spawnEvery: [15, 40],
  minRideDistance: 120,
  baseFare: 3,
  farePerMetre: 0.012,
  callOutPerMetre: 0.004,
  topTip: 0.3,
  missedPenalty: 2,
  hurriedShare: 0.2,
  hurriedPatience: 0.6,
  hurriedFare: 1.5,
  kerbShare: 0.25,
  kerbFare: 1.2,
};

/** The same rules at every level. */
export const everyLevel = (rules: ShiftRules): Record<ShiftLevel, ShiftRules> => ({
  quiet: rules,
  busy: rules,
  rush: rules,
});

const STANDING_SPEED = 0.1;
/** The doors stay open this long after a passenger has got in or out. */
const DOORS_LINGER_MS = 1500;

/** How far Autoware's sample vehicle reaches behind and ahead of its pose, which is at the rear axle. */
const BODY = { rear: -1.1, front: 3.79 };

/** Metres of driving from one place to another; Infinity when there is no way. */
export type DrivingDistance = (from: RoadPosition, to: RoadPosition) => number;

/** What the shift remembers about one taxi between ticks. */
type Standing = { since: number | null; doorsOpenUntil: number; toldWhy: string | null };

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
  private best = new Map<ShiftLevel, number>();
  private rules: ShiftRules;

  private readonly lanes: RoadLanelet[];
  private readonly drivingDistance: DrivingDistance;
  private readonly levels: Record<ShiftLevel, ShiftRules>;
  private readonly random: () => number;

  /** Passengers wait and get out beside the given lanes; each level has its rules. */
  constructor(
    lanes: RoadLanelet[],
    drivingDistance: DrivingDistance,
    levels: Record<ShiftLevel, ShiftRules> = everyLevel(DEFAULT_RULES),
    random: () => number = Math.random,
  ) {
    this.lanes = lanes;
    this.drivingDistance = drivingDistance;
    this.levels = levels;
    this.rules = levels.busy;
    this.random = random;
    this.state = this.idle("busy");
  }

  get snapshot(): ShiftState {
    return this.state;
  }

  start(now: number, level: ShiftLevel = "busy") {
    this.rules = this.levels[level];
    this.state = { ...this.idle(level), running: true, endsAt: now + this.rules.minutes * 60_000 };
    this.nextRequestAt = now;
    this.standing.clear();
    this.poses.clear();
    this.tips.clear();
  }

  end(now: number) {
    if (!this.state.running) return;
    const { level, score } = this.state;
    this.best.set(level, Math.max(score, this.best.get(level) ?? -Infinity));
    this.state = {
      ...this.state,
      running: false,
      endsAt: null,
      boarding: [],
      rides: [],
      best: this.best.get(level)!,
    };
    this.announce(now, `Shift over: ${this.state.delivered} delivered, score ${score.toFixed(2)}`);
  }

  /** Advances the shift to one taxi's latest state. */
  tick(taxi: number, car: CarState, now: number) {
    if (!this.state.running) return;
    if (this.state.endsAt !== null && now >= this.state.endsAt) return this.end(now);
    if (car.pose) this.poses.set(taxi, car.pose);
    else this.poses.delete(taxi);
    this.expire(now);
    this.request(now);

    const memory = this.standing.get(taxi) ?? { since: null, doorsOpenUntil: 0, toldWhy: null };
    this.standing.set(taxi, memory);
    const still = car.pose !== null && Math.abs(car.speed ?? 0) < STANDING_SPEED;
    const due = still ? this.serviceDueAt(taxi, car.pose!) : undefined;
    this.explain(memory, still && !due ? this.whyNobodyMoves(taxi, car.pose!) : null, now);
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
    if (!aboard) return this.waitingAt(at);
    return this.reaches(at, aboard.dropoff) && onTheirSide(at, aboard) ? aboard : undefined;
  }

  private waitingAt(at: Pose) {
    return this.state.rides.find(
      (ride) => ride.status === "waiting" && this.reaches(at, ride.pickup),
    );
  }

  /** Why a taxi standing where it could be expected to serve somebody does not. */
  private whyNobodyMoves(taxi: number, at: Pose) {
    const aboard = this.state.rides.find((ride) => ride.taxi === taxi);
    if (!aboard) return null;
    if (this.reaches(at, aboard.dropoff)) {
      return `Passenger ${aboard.id} wants the other side of the road`;
    }
    return this.waitingAt(at) ? `Taxi ${taxi} already has a passenger` : null;
  }

  /** Announces a reason once per stop. */
  private explain(memory: Standing, why: string | null, now: number) {
    if (why && why !== memory.toldWhy) this.announce(now, why);
    memory.toldWhy = why;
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
    const taxi = ride.taxi!;
    const soFar = this.state.takings[taxi] ?? { earnings: 0, delivered: 0 };
    this.update({
      rides: this.state.rides.filter((other) => other !== ride),
      earnings: this.state.earnings + paid,
      delivered: this.state.delivered + 1,
      takings: {
        ...this.state.takings,
        [taxi]: { earnings: soFar.earnings + paid, delivered: soFar.delivered + 1 },
      },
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

  /** A taxi is gone, and whoever was riding in it with it. */
  abandon(taxi: number) {
    this.poses.delete(taxi);
    this.standing.delete(taxi);
    this.setBoarding(taxi, false);
    const lost = this.state.rides.filter((ride) => ride.taxi === taxi);
    if (lost.length === 0) return;
    this.update({
      rides: this.state.rides.filter((ride) => !lost.includes(ride)),
      missed: this.state.missed + lost.length,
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
    const hurried = this.drawn(this.rules.hurriedShare);
    const kerbside = this.drawn(this.rules.kerbShare);
    const patience =
      (this.rules.patience +
        approach / this.rules.approachSpeed +
        (waiting / taxis) * this.rules.queueing) *
      (hurried ? this.rules.hurriedPatience : 1);
    const ride: Ride = {
      id: this.nextId++,
      pickup,
      dropoff,
      status: "waiting",
      taxi: null,
      requestedAt: now,
      expiresAt: now + patience * 1000,
      fare:
        (this.rules.baseFare +
          this.rules.farePerMetre * distance(pickup, dropoff) +
          this.rules.callOutPerMetre * approach) *
        (hurried ? this.rules.hurriedFare : 1) *
        (kerbside ? this.rules.kerbFare : 1),
      hurried,
      dropoffHeading: kerbside ? laneHeadingAt(this.lanes, dropoff) : null,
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

  /** Whether a passenger is one of a kind that a share of them are; a share of none draws nothing. */
  private drawn(share: number) {
    return share > 0 && this.random() < share;
  }

  private update(changes: Partial<ShiftState>) {
    const state = { ...this.state, ...changes };
    this.state = { ...state, score: state.earnings - state.missed * this.rules.missedPenalty };
  }

  private announce(now: number, text: string) {
    this.update({ lastEvent: { at: now, text } });
  }

  private idle(level: ShiftLevel): ShiftState {
    return {
      running: false,
      level,
      endsAt: null,
      zoneRadius: this.rules.zoneRadius,
      boarding: [],
      rides: [],
      earnings: 0,
      delivered: 0,
      missed: 0,
      takings: {},
      score: 0,
      best: this.best.get(level) ?? null,
      lastEvent: null,
    };
  }
}

/** Whether a taxi faces the way its passenger's side of the road runs, when they mind. */
function onTheirSide(at: Pose, ride: Ride) {
  return ride.dropoffHeading === null || Math.cos(at.yaw - ride.dropoffHeading) > 0;
}
