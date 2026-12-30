import type { CarState, Pose } from "@steady-taxi/protocol";
import type { FastifyBaseLogger } from "fastify";
import { lengthOf, locateOn, poseAlong } from "../map/geometry.ts";
import type { RoadLanelet } from "../map/lanelet2.ts";
import type { Fleet } from "./fleet.ts";

/** A taxi standing further than this from every lane of its route has left the road. */
const OFF_ROUTE = 2;
/** Metres along its route a taxi that can get no further is lifted. */
const LIFT = 8;
/** Seconds it must have stood there before it is put back, and before a failed try is repeated. */
const SETTLE_S = 3;
const RETRY_S = 20;

/**
 * Puts back taxis that have run off their route, and lifts on those that can get no further
 * along it. The first happens when the machine is too busy for Autoware to keep steering:
 * the taxi coasts off the road, makes an emergency stop there, and cannot plan its way back
 * by itself. The second happens where lanes meet at a kink that asks for more steering than
 * the car has: Autoware plans a standstill before it and waits there for good.
 */
export class Rescuer {
  private readonly strandedSince = new Map<number, number>();
  private readonly busy = new Set<number>();

  private readonly fleet: Fleet;
  private readonly lanelets: Map<number, RoadLanelet>;
  private readonly isStuck: (taxi: number) => boolean;
  private readonly log: FastifyBaseLogger;

  /** `isStuck` tells of a taxi that stands on its route with nothing in its way and gets nowhere. */
  constructor(
    fleet: Fleet,
    lanelets: RoadLanelet[],
    isStuck: (taxi: number) => boolean,
    log: FastifyBaseLogger,
  ) {
    this.fleet = fleet;
    this.lanelets = new Map(lanelets.map((lanelet) => [lanelet.id, lanelet]));
    this.isStuck = isStuck;
    this.log = log;
  }

  tick(now: number) {
    for (const { id, car } of this.fleet.taxis) {
      const backOn = car.state && !this.busy.has(id) ? this.wayBack(id, car.state) : undefined;
      if (!backOn) {
        this.strandedSince.delete(id);
        continue;
      }
      const since = this.strandedSince.get(id) ?? now;
      this.strandedSince.set(id, since);
      if (now - since < SETTLE_S * 1000) continue;

      this.busy.add(id);
      this.log.warn({ taxi: id, backOn }, "taxi is off its route or stuck on it, putting it back");
      car
        .putBack(backOn)
        .then(
          () => this.strandedSince.delete(id),
          (error: unknown) => {
            this.log.warn({ err: error, taxi: id }, "could not put the taxi back");
            this.strandedSince.set(id, now + (RETRY_S - SETTLE_S) * 1000);
          },
        )
        .finally(() => this.busy.delete(id));
    }
  }

  /**
   * Where to put a taxi that needs it: the nearest pose on its route if it stands off it,
   * a pose a little further along if it stands on it and is stuck; nothing otherwise.
   */
  private wayBack(taxi: number, car: CarState): Pose | undefined {
    if (car.localization !== "initialized" || car.routing !== "set") return undefined;
    if (!car.pose || car.motion !== "stopped") return undefined;
    const pose = car.pose;
    const route = car.routeLanelets.flatMap((id) => this.lanelets.get(id) ?? []);
    const nearest = route
      .map((lanelet, index) => ({ index, ...locateOn(lanelet.centerline, pose) }))
      .sort((a, b) => a.aside - b.aside)[0];
    if (!nearest) return undefined;
    if (nearest.aside > OFF_ROUTE)
      return poseAlong(route[nearest.index]!.centerline, nearest.along);
    return this.isStuck(taxi)
      ? furtherAlong(route, nearest.index, nearest.along + LIFT)
      : undefined;
  }
}

/** The pose some metres along a lane of a route, carried over into the lanes after it as far as they go. */
function furtherAlong(route: RoadLanelet[], index: number, metres: number): Pose {
  const length = lengthOf(route[index]!.centerline);
  if (metres > length && index + 1 < route.length) {
    return furtherAlong(route, index + 1, metres - length);
  }
  return poseAlong(route[index]!.centerline, Math.min(metres, length));
}
