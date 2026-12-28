import type { CarState, Point, Ride, ShiftState } from "@steady-taxi/protocol";
import { distance } from "../map/geometry.ts";
import type { RoadLanelet } from "../map/lanelet2.ts";
import { kerbsideLanes, randomSpot, randomSpotAwayFrom } from "./spots.ts";

export type ShiftRules = {
  zoneRadius: number;
  /** Seconds a passenger waits before giving up. */
  patience: number;
  /** Seconds the taxi must stand in a zone for a passenger to get in or out. */
  boarding: number;
  maxWaiting: number;
  /** Seconds between new requests, lowest and highest. */
  spawnEvery: [number, number];
  minRideDistance: number;
  baseFare: number;
  farePerMetre: number;
  /** Share of the fare added as a tip for a pickup with all the patience left. */
  topTip: number;
};

export const DEFAULT_RULES: ShiftRules = {
  zoneRadius: 12,
  patience: 150,
  boarding: 2,
  maxWaiting: 3,
  spawnEvery: [15, 40],
  minRideDistance: 120,
  baseFare: 3,
  farePerMetre: 0.012,
  topTip: 0.3,
};

const STANDING_SPEED = 0.1;

/**
 * A shift of ride requests. The taxi carries one passenger at a time and serves a
 * zone by standing inside it, on any lane and facing either way.
 */
export class Shift {
  private state: ShiftState;
  private nextId = 1;
  private nextRequestAt = 0;
  private standingSince: number | null = null;
  private tip = 0;

  private readonly lanes: RoadLanelet[];
  private readonly rules: ShiftRules;
  private readonly random: () => number;

  constructor(lanelets: RoadLanelet[], rules = DEFAULT_RULES, random: () => number = Math.random) {
    this.lanes = kerbsideLanes(lanelets);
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
    this.standingSince = null;
  }

  end(now: number) {
    this.state = { ...this.state, running: false, rides: [] };
    this.announce(now, `Shift over: ${this.state.delivered} delivered`);
  }

  /** Advances the shift to the taxi's latest state. */
  tick(car: CarState, now: number) {
    if (!this.state.running) return;
    this.expire(now);
    this.request(now);

    const standing = car.pose !== null && Math.abs(car.speed ?? 0) < STANDING_SPEED;
    if (!standing) {
      this.standingSince = null;
      return;
    }
    this.standingSince ??= now;
    if (now - this.standingSince >= this.rules.boarding * 1000) this.serve(car.pose!, now);
  }

  private serve(at: Point, now: number) {
    const inZone = (centre: Point) => distance(at, centre) <= this.rules.zoneRadius;
    const aboard = this.state.rides.find((ride) => ride.status === "riding");

    if (aboard) {
      if (!inZone(aboard.dropoff)) return;
      const paid = aboard.fare + this.tip;
      this.update({
        rides: this.state.rides.filter((ride) => ride !== aboard),
        earnings: this.state.earnings + paid,
        delivered: this.state.delivered + 1,
      });
      this.announce(now, `Delivered: +${paid.toFixed(2)}`);
      this.standingSince = null;
      return;
    }

    const waiting = this.state.rides.find(
      (ride) => ride.status === "waiting" && inZone(ride.pickup),
    );
    if (!waiting) return;
    const patienceLeft = (waiting.expiresAt - now) / (waiting.expiresAt - waiting.requestedAt);
    this.tip = waiting.fare * this.rules.topTip * patienceLeft;
    this.update({
      rides: this.state.rides.map((ride) =>
        ride === waiting ? { ...ride, status: "riding" as const } : ride,
      ),
    });
    this.announce(now, "Passenger aboard");
    this.standingSince = null;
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
    const ride: Ride = {
      id: this.nextId++,
      pickup,
      dropoff,
      status: "waiting",
      requestedAt: now,
      expiresAt: now + this.rules.patience * 1000,
      fare: this.rules.baseFare + this.rules.farePerMetre * distance(pickup, dropoff),
    };
    this.update({ rides: [...this.state.rides, ride] });

    const [soonest, latest] = this.rules.spawnEvery;
    this.nextRequestAt = now + (soonest + this.random() * (latest - soonest)) * 1000;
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
      rides: [],
      earnings: 0,
      delivered: 0,
      missed: 0,
      lastEvent: null,
    };
  }
}
