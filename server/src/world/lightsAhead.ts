import type { CarState } from "@steady-taxi/protocol";
import type { LaneGraph } from "../map/graph.ts";
import { laneAt } from "../map/roadPosition.ts";
import type { TrafficLight } from "../map/trafficLights.ts";

/** Metres ahead within which a taxi on its way wants the next light on its route green. */
const REACH = 100;

/** For a taxi's state, the lights it is driving up to along its route. */
export function lightsAheadOn(graph: LaneGraph, lights: TrafficLight[], reach = REACH) {
  const lightOfLane = new Map(
    lights.flatMap((light) => light.laneletIds.map((laneId) => [laneId, light.id])),
  );

  return (car: CarState): number[] => {
    if (!car.pose || car.routing !== "set" || car.operationMode !== "autonomous") return [];
    const route = new Set(car.routeLanelets);
    const here = laneAt(
      graph.lanes.filter((lane) => route.has(lane.id)),
      car.pose,
    );
    if (!here) return [];

    const found = new Set<number>();
    const pending = [{ laneId: here.laneId, travelled: -here.along }];
    for (let lane = pending.pop(); lane; lane = pending.pop()) {
      const atEnd = lane.travelled + graph.lengths.get(lane.laneId)!;
      if (atEnd > reach) continue;
      for (const next of graph.successors.get(lane.laneId) ?? []) {
        if (!route.has(next.id)) continue;
        const light = lightOfLane.get(next.id);
        if (light === undefined) pending.push({ laneId: next.id, travelled: atEnd });
        else found.add(light);
      }
    }
    return [...found];
  };
}
