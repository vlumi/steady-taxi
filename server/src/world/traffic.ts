import type { Point, SignalState, TrafficLevel, WorldObject } from "@steady-taxi/protocol";
import { locateOn, poseAlong } from "../map/geometry.ts";
import type { LaneGraph } from "../map/graph.ts";
import type { RoadLanelet } from "../map/lanelet2.ts";
import type { TrafficLight } from "../map/trafficLights.ts";
import { SIZES } from "./world.ts";

const CARS: Record<TrafficLevel, number> = { none: 0, light: 6, heavy: 14 };

/** Share of a lane's limit a car cruises at, and its speed through a junction turn. */
const SHARE_OF_LIMIT = 0.85;
const TURN_SPEED = 3.2;
const ACCELERATION = 1.5;
const BRAKING = 2.5;
/** Metres a car keeps between its nose and whatever is ahead, and how far ahead it looks. */
const STANDING_GAP = 3;
const LOOK_AHEAD = 60;
/** Things within this distance of a lane's centreline are in that lane. */
const LANE_HALF_WIDTH = 1.6;
/** A car enters only when the first stretch of its entrance is clear. */
const ENTRY_CLEARANCE = 20;
const SPAWN_INTERVAL_S = 3;

type Driver = {
  id: number;
  lane: RoadLanelet;
  next: RoadLanelet | undefined;
  along: number;
  speed: number;
};

/** Something a driver must not run into: how far along which lane its near end is. */
type Hazard = { laneId: number; along: number };

/**
 * Other cars: each follows its lane at the limit, picks a way at every branch,
 * keeps its distance, waits at red lights and leaves where the map ends.
 */
export class Traffic {
  level: TrafficLevel = "none";

  private drivers: Driver[] = [];
  private lastTick: number | null = null;
  private nextSpawnAt = 0;
  private readonly lightOfLane: Map<number, number>;

  private readonly graph: LaneGraph;
  private readonly nextId: () => number;
  private readonly random: () => number;

  constructor(
    graph: LaneGraph,
    lights: TrafficLight[],
    nextId: () => number,
    random: () => number = Math.random,
  ) {
    this.graph = graph;
    this.nextId = nextId;
    this.random = random;
    this.lightOfLane = new Map(
      lights.flatMap((light) => light.laneletIds.map((laneId) => [laneId, light.id])),
    );
  }

  get objects(): WorldObject[] {
    return this.drivers.map((driver) => ({
      id: driver.id,
      kind: "car",
      placed: false,
      ...poseAlong(driver.lane.centerline, driver.along),
      speed: driver.speed,
      ...SIZES.car,
    }));
  }

  /**
   * Moves every car on to this moment. `others` are things to keep clear of
   * besides the cars themselves: the taxi, parked cars, pedestrians.
   */
  tick(now: number, signals: SignalState[], others: Point[]) {
    const dt = this.lastTick === null ? 0 : Math.min(1, (now - this.lastTick) / 1000);
    this.lastTick = now;
    if (this.level === "none") this.drivers = [];

    const closed = new Set(
      signals.filter((signal) => signal.color !== "green").map((signal) => signal.id),
    );
    const hazards = [...this.hazardsFrom(others), ...this.drivers.map(tailOf)];

    for (const driver of this.drivers) this.drive(driver, dt, hazards, closed);
    this.drivers = this.drivers.filter((driver) => driver.along < this.lengthOf(driver.lane));
    this.spawn(now, hazards);
  }

  private drive(driver: Driver, dt: number, hazards: Hazard[], closed: Set<number>) {
    const cruise = driver.lane.speedLimit * SHARE_OF_LIMIT;
    const wanted = driver.lane.turn === "straight" ? cruise : Math.min(cruise, TURN_SPEED);
    const room = this.roomAhead(driver, hazards, closed) - STANDING_GAP;
    const safe = Math.sqrt(2 * BRAKING * Math.max(0, room));
    const target = Math.min(wanted, safe);

    driver.speed =
      target > driver.speed
        ? Math.min(target, driver.speed + ACCELERATION * dt)
        : Math.max(target, driver.speed - BRAKING * 1.5 * dt);
    driver.along += driver.speed * dt;

    const overshoot = driver.along - this.lengthOf(driver.lane);
    if (overshoot >= 0 && driver.next) {
      driver.lane = driver.next;
      driver.along = overshoot;
      driver.next = this.pickNext(driver.lane);
    }
  }

  /** Metres from the car's nose to the nearest thing it must stop for. */
  private roomAhead(driver: Driver, hazards: Hazard[], closed: Set<number>) {
    const nose = driver.along + SIZES.car.length / 2;
    const toLaneEnd = this.lengthOf(driver.lane) - nose;
    const ahead = (laneId: number, offset: number) =>
      hazards
        .filter((hazard) => hazard.laneId === laneId && offset + hazard.along > 0.1)
        .map((hazard) => offset + hazard.along);

    const light = driver.next && this.lightOfLane.get(driver.next.id);
    const stops = [
      ...ahead(driver.lane.id, -nose),
      ...(driver.next ? ahead(driver.next.id, toLaneEnd) : []),
      ...(light !== undefined && closed.has(light) ? [toLaneEnd + STANDING_GAP - 1] : []),
    ];
    return Math.min(LOOK_AHEAD, ...stops);
  }

  private spawn(now: number, hazards: Hazard[]) {
    if (this.drivers.length >= CARS[this.level] || now < this.nextSpawnAt) return;
    this.nextSpawnAt = now + SPAWN_INTERVAL_S * 1000;

    const entrances = this.graph.entrances;
    const lane = entrances[Math.floor(this.random() * entrances.length)];
    if (!lane) return;
    const blocked = hazards.some(
      (hazard) => hazard.laneId === lane.id && hazard.along < ENTRY_CLEARANCE,
    );
    if (blocked) return;

    this.drivers.push({
      id: this.nextId(),
      lane,
      next: this.pickNext(lane),
      along: 0,
      speed: Math.min(lane.speedLimit * SHARE_OF_LIMIT, TURN_SPEED),
    });
  }

  private pickNext(lane: RoadLanelet) {
    const options = this.graph.successors.get(lane.id) ?? [];
    return options[Math.floor(this.random() * options.length)];
  }

  private hazardsFrom(points: Point[]): Hazard[] {
    return points.flatMap((point) =>
      this.graph.lanes.flatMap((lane) => {
        const { along, aside } = locateOn(lane.centerline, point);
        return aside <= LANE_HALF_WIDTH ? [{ laneId: lane.id, along: along - 1 }] : [];
      }),
    );
  }

  private lengthOf(lane: RoadLanelet) {
    return this.graph.lengths.get(lane.id)!;
  }
}

function tailOf(driver: Driver): Hazard {
  return { laneId: driver.lane.id, along: driver.along - SIZES.car.length / 2 };
}
