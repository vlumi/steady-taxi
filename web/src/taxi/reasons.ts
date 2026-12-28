import type { SlowDownReason } from "@steady-taxi/protocol";

/** What the AD API's planning behaviours mean to someone watching the taxi. */
const THINGS: Record<string, string> = {
  crosswalk: "a crossing",
  "traffic-signal": "a traffic light",
  "virtual-traffic-light": "a traffic light",
  "stop-sign": "a stop sign",
  intersection: "a junction",
  merge: "merging traffic",
  roundabout: "a roundabout",
  "route-obstacle": "something in its way",
  "surrounding-obstacle": "something close by",
  "run-out": "someone who might step out",
  "adaptive-cruise": "the vehicle ahead",
  avoidance: "something to steer round",
  "lane-change": "a lane change",
  "no-stopping-area": "an area it must keep clear",
  "user-defined-attention-area": "an area it must check",
  "rear-check": "traffic behind",
  sidewalk: "a pavement to cross",
  "goal-planner": "its stop",
  "start-planner": "a gap to pull out into",
};

/** The reason nearest ahead, in words: what the taxi is slowing or waiting for. */
export function describeSlowDown(reasons: SlowDownReason[]): string | null {
  const nearest = reasons.toSorted((a, b) => a.distance - b.distance)[0];
  if (!nearest) return null;
  const thing = THINGS[nearest.behavior] ?? nearest.behavior.replaceAll("-", " ");
  return nearest.status === "stopped" ? `waiting at ${thing}` : `slowing for ${thing}`;
}
