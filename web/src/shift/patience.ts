import type { Ride } from "@steady-taxi/protocol";

/** The share of a waiting passenger's patience that is left, from 1 down to 0. */
export function patienceLeft(ride: Ride, now: number) {
  const share = (ride.expiresAt - now) / (ride.expiresAt - ride.requestedAt);
  return Math.min(1, Math.max(0, share));
}

export function patienceLevel(share: number): "calm" | "restless" | "leaving" {
  if (share > 0.5) return "calm";
  return share > 0.2 ? "restless" : "leaving";
}
