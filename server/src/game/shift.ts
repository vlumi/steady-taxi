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
  boarding: 4,
  maxWaiting: 3,
  spawnEvery: [15, 40],
  minRideDistance: 120,
  baseFare: 3,
  farePerMetre: 0.012,
  topTip: 0.3,
};

const STANDING_SPEED = 0.1;
/** The doors stay open this long after a passenger has got in or out. */
const DOORS_LINGER_MS = 1500;

/** What the shift remembers about one taxi between ticks. */
type Standing = { since: number | null; doorsOpenUntil: number };

/**
 * A shift of ride requests. Each taxi carries one passenger at a time and serves
 * a zone by standing inside it, on any lane and facing either way.
 */
export class Shift {
  private state: ShiftState;
  private nextId = 1;
  private nextRequestAt = 0;
  private standing = new Map<number, Standing>();
  private tips = new Map<number, number>();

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
    this.standing.clear();
    this.tips.clear();
  }

  end(now: number) {
    this.state = { ...this.state, running: false, boarding: [], rides: [] };
    this.announce(now, `Shift over: ${this.state.delivered} delivered`);
  }

  /** Advances the shift to one taxi's latest state. */
  tick(taxi: number, car: CarState, now: number) {
    if (!this.state.running) return;
    this.expire(now);
    this.request(now);

    const memory = this.standing.get(taxi) ?? { since: null, doorsOpenUntil: 0 };
    this.standing.set(taxi, memory);
    const still = car.pose !== null && Math.abs(car.speed ?? 0) < STANDING_SPEED;
    const due = still ? this.serviceDueAt(taxi, car.pose!) : undefined;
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
  private serviceDueAt(taxi: number, at: Point): Ride | undefined {
    const inZone = (centre: Point) => distance(at, centre) <= this.rules.zoneRadius;
    const aboard = this.state.rides.find((ride) => ride.taxi === taxi);
    if (aboard) return inZone(aboard.dropoff) ? aboard : undefined;
    return this.state.rides.find((ride) => ride.status === "waiting" && inZone(ride.pickup));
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
    const ride: Ride = {
      id: this.nextId++,
      pickup,
      dropoff,
      status: "waiting",
      taxi: null,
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
      boarding: [],
      rides: [],
      earnings: 0,
      delivered: 0,
      missed: 0,
      lastEvent: null,
    };
  }
}
