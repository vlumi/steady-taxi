import type { Point, SignalState, TrafficLevel, WorldObject } from "@steady-taxi/protocol";
import { locateOn, poseAlong } from "../map/geometry.ts";
import type { LaneGraph } from "../map/graph.ts";
import type { RoadLanelet } from "../map/lanelet2.ts";
import type { TrafficLight } from "../map/trafficLights.ts";
import { junctionConflicts } from "./junctionConflicts.ts";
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
type Hazard = { laneId: number; along: number; vehicle: boolean };

/** A driver this many seconds from the end of its lane is about to drive into the junction ahead. */
const ABOUT_TO_ENTER_S = 6;
/** Vehicles within this many metres of where two lanes run into one take their turns there. */
const MERGE_ZONE = 25;

/**
 * Other cars: each follows its lane at the limit, picks a way at every branch,
 * keeps its distance, waits at red lights, gives way at junctions to whoever
 * is on them or nearer to them, and leaves where the map ends.
 */
export class Traffic {
  level: TrafficLevel = "none";

  private drivers: Driver[] = [];
  private lastTick: number | null = null;
  private nextSpawnAt = 0;
  private readonly lightOfLane: Map<number, number>;
  /** Where cars come onto the road: the map's ways in, or on a map with none, any empty road lane. */
  private readonly entrances: RoadLanelet[];
  private readonly closedMap: boolean;
  private readonly conflicts: Map<number, Set<number>>;
  /** For a lane that several lanes run into, those lanes. */
  private readonly mergingInto: Map<number, Set<number>>;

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
    this.conflicts = junctionConflicts(graph.lanes);
    this.closedMap = graph.entrances.length === 0;
    this.entrances = this.closedMap
      ? graph.lanes.filter(
          (lane) => !lane.junction && graph.lengths.get(lane.id)! >= ENTRY_CLEARANCE,
        )
      : graph.entrances;
    this.mergingInto = new Map();
    for (const [laneId, nexts] of graph.successors) {
      for (const next of nexts) {
        this.mergingInto.set(next.id, (this.mergingInto.get(next.id) ?? new Set()).add(laneId));
      }
    }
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
   * Moves every car on to this moment. Besides one another the cars keep clear of
   * the taxis and of `others`: parked cars and pedestrians.
   */
  tick(now: number, signals: SignalState[], others: Point[], taxis: Point[] = []) {
    const dt = this.lastTick === null ? 0 : Math.min(1, (now - this.lastTick) / 1000);
    this.lastTick = now;
    if (this.level === "none") this.drivers = [];

    const closed = new Set(
      signals.filter((signal) => signal.color !== "green").map((signal) => signal.id),
    );
    const hazards = [
      ...this.hazardsFrom(others, false),
      ...this.hazardsFrom(taxis, true),
      ...this.drivers.map(tailOf),
    ];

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

    const held = this.heldAtLight(driver, closed) || this.givesWay(driver, hazards, closed);
    const stops = [
      ...ahead(driver.lane.id, -nose),
      ...(driver.next ? ahead(driver.next.id, toLaneEnd) : []),
      ...this.mergingAhead(driver, hazards, toLaneEnd),
      ...(held ? [toLaneEnd + STANDING_GAP - 1] : []),
    ];
    return Math.min(LOOK_AHEAD, ...stops);
  }

  /**
   * The room to vehicles on other lanes that run into the same lane ahead, as if they
   * were in this one: whichever has its nose nearer the merge is ahead of the other.
   */
  private mergingAhead(driver: Driver, hazards: Hazard[], noseToMerge: number) {
    const lanes = driver.next && this.mergingInto.get(driver.next.id);
    if (!lanes || noseToMerge > MERGE_ZONE) return [];
    return hazards.flatMap((hazard) => {
      if (!hazard.vehicle || hazard.laneId === driver.lane.id || !lanes.has(hazard.laneId))
        return [];
      const tailToMerge = this.graph.lengths.get(hazard.laneId)! - hazard.along;
      const theirNoseToMerge = tailToMerge - SIZES.car.length;
      return tailToMerge <= MERGE_ZONE && theirNoseToMerge < noseToMerge
        ? [Math.max(0, noseToMerge - tailToMerge)]
        : [];
    });
  }

  private heldAtLight(driver: Driver, closed: Set<number>) {
    const light = driver.next && this.lightOfLane.get(driver.next.id);
    return light !== undefined && closed.has(light);
  }

  /**
   * Whether a driver must wait before the junction ahead: a vehicle is on a lane that
   * conflicts with its way through, or another driver free to go will reach such a lane sooner.
   * A driver already in the junction gives way only to what is in its way, not to those
   * still coming, or the two would wait for each other.
   */
  private givesWay(driver: Driver, hazards: Hazard[], closed: Set<number>) {
    const conflicting = driver.next && this.conflicts.get(driver.next.id);
    if (!conflicting || conflicting.size === 0) return false;
    const inTheWay = (hazard: Hazard) =>
      hazard.vehicle && hazard.laneId !== driver.lane.id && conflicting.has(hazard.laneId);
    if (hazards.some(inTheWay)) return true;

    if (driver.lane.junction) return false;
    const mine = this.secondsToLaneEnd(driver);
    return this.drivers.some((other) => {
      if (other === driver || !other.next || !conflicting.has(other.next.id)) return false;
      if (other.lane.junction || this.heldAtLight(other, closed)) return false;
      const theirs = this.secondsToLaneEnd(other);
      return (
        theirs <= ABOUT_TO_ENTER_S && (theirs < mine || (theirs === mine && other.id < driver.id))
      );
    });
  }

  /** Reckoned at no less than the speed of a turn, so that a car standing far off is not expected soon. */
  private secondsToLaneEnd(driver: Driver) {
    return (this.lengthOf(driver.lane) - driver.along) / Math.max(driver.speed, TURN_SPEED);
  }

  private spawn(now: number, hazards: Hazard[]) {
    if (this.drivers.length >= CARS[this.level] || now < this.nextSpawnAt) return;
    this.nextSpawnAt = now + SPAWN_INTERVAL_S * 1000;

    const lane = this.entrances[Math.floor(this.random() * this.entrances.length)];
    if (!lane) return;
    const comingIn = this.mergingInto.get(lane.id);
    const blocked = hazards.some((hazard) =>
      hazard.laneId === lane.id
        ? this.closedMap || hazard.along < ENTRY_CLEARANCE
        : comingIn?.has(hazard.laneId) &&
          this.graph.lengths.get(hazard.laneId)! - hazard.along < ENTRY_CLEARANCE,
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

  private hazardsFrom(points: Point[], vehicle: boolean): Hazard[] {
    return points.flatMap((point) =>
      this.graph.lanes.flatMap((lane) => {
        const { along, aside } = locateOn(lane.centerline, point);
        return aside <= LANE_HALF_WIDTH ? [{ laneId: lane.id, along: along - 1, vehicle }] : [];
      }),
    );
  }

  private lengthOf(lane: RoadLanelet) {
    return this.graph.lengths.get(lane.id)!;
  }
}

function tailOf(driver: Driver): Hazard {
  return { laneId: driver.lane.id, along: driver.along - SIZES.car.length / 2, vehicle: true };
}
