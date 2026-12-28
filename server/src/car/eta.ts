import type { CarState, Eta } from "@steady-taxi/protocol";
import { lengthOf } from "../map/geometry.ts";
import type { RoadLanelet } from "../map/lanelet2.ts";

/** The planner takes junction turns well under the limit, whatever the lane allows. */
const TURN_SPEED = 3.2;
/** On other lanes it averages this share of the limit, easing off for bends. */
const SHARE_OF_LIMIT = 0.85;
/** Seconds lost getting up to speed from rest, and coming to rest at the goal. */
const SETTING_OFF = 3;
const PULLING_UP = 4;

/**
 * Time left on the route, from Autoware's remaining distance and the speed
 * each remaining lane allows. The distance is spread over the route's lanes
 * from the goal backwards, since the goal's lane is the one certainly left.
 */
export function estimateArrival(car: CarState, lanelets: Map<number, RoadLanelet>): Eta | null {
  if (car.routing !== "set" || !car.remaining) return null;

  let left = car.remaining.distance;
  let seconds = PULLING_UP + (car.motion === "moving" ? 0 : SETTING_OFF);
  for (const id of car.routeLanelets.toReversed()) {
    const lanelet = lanelets.get(id);
    if (!lanelet || left <= 0) break;
    const covered = Math.min(left, lengthOf(lanelet.centerline));
    const cruise = lanelet.speedLimit * SHARE_OF_LIMIT;
    const speed = lanelet.turn === "straight" ? cruise : Math.min(cruise, TURN_SPEED);
    seconds += covered / speed;
    left -= covered;
  }
  return { distance: car.remaining.distance, seconds };
}
