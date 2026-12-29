import type { CarState, Pose } from "@steady-taxi/protocol";
import type { FastifyBaseLogger } from "fastify";
import { locateOn, poseAlong } from "../map/geometry.ts";
import type { RoadLanelet } from "../map/lanelet2.ts";
import type { Fleet } from "./fleet.ts";

/** A taxi standing further than this from every lane of its route has left the road. */
const OFF_ROUTE = 2;
/** Seconds it must have stood there before it is put back, and before a failed try is repeated. */
const SETTLE_S = 3;
const RETRY_S = 20;

/**
 * Puts back taxis that have run off their route. It happens when the machine is too busy
 * for Autoware to keep steering: the taxi coasts off the road, makes an emergency stop
 * there, and cannot plan its way back by itself.
 */
export class Rescuer {
  private readonly strandedSince = new Map<number, number>();
  private readonly busy = new Set<number>();

  private readonly fleet: Fleet;
  private readonly lanelets: Map<number, RoadLanelet>;
  private readonly log: FastifyBaseLogger;

  constructor(fleet: Fleet, lanelets: RoadLanelet[], log: FastifyBaseLogger) {
    this.fleet = fleet;
    this.lanelets = new Map(lanelets.map((lanelet) => [lanelet.id, lanelet]));
    this.log = log;
  }

  tick(now: number) {
    for (const { id, car } of this.fleet.taxis) {
      const backOn = car.state && !this.busy.has(id) ? this.wayBack(car.state) : undefined;
      if (!backOn) {
        this.strandedSince.delete(id);
        continue;
      }
      const since = this.strandedSince.get(id) ?? now;
      this.strandedSince.set(id, since);
      if (now - since < SETTLE_S * 1000) continue;

      this.busy.add(id);
      this.log.warn({ taxi: id, backOn }, "taxi has left its route, putting it back");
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

  /** The nearest pose on the route of a taxi that stands off it with a route to drive; nothing otherwise. */
  private wayBack(car: CarState): Pose | undefined {
    if (car.localization !== "initialized" || car.routing !== "set") return undefined;
    if (!car.pose || car.motion !== "stopped") return undefined;
    const pose = car.pose;
    const nearest = car.routeLanelets
      .flatMap((id) => this.lanelets.get(id) ?? [])
      .map((lanelet) => ({ lanelet, ...locateOn(lanelet.centerline, pose) }))
      .sort((a, b) => a.aside - b.aside)[0];
    if (!nearest || nearest.aside <= OFF_ROUTE) return undefined;
    return poseAlong(nearest.lanelet.centerline, nearest.along);
  }
}
