import type { SignalColor, SignalState } from "@steady-taxi/protocol";
import { distance } from "../map/geometry.ts";
import type { TrafficLight } from "../map/trafficLights.ts";

export type SignalTiming = { green: number; amber: number; allRed: number };

export const DEFAULT_TIMING: SignalTiming = { green: 14, amber: 3, allRed: 2 };

/** Lights whose lamps are within this many metres of each other share a junction. */
const JUNCTION_SPAN = 45;
/** Approaches within this angle of the same axis get green together. */
const SAME_AXIS = Math.PI / 6;
/** Junctions start their cycles this many seconds apart, so they do not change in step. */
const JUNCTION_STAGGER = 7;

/** The phases of one junction: each phase is the lights that are green together. */
type Junction = TrafficLight[][];

/**
 * Runs every junction's lights on a fixed cycle. Opposing approaches share a
 * phase; each phase gets green, then amber, then a moment with every light red.
 */
export class Signals {
  enabled = true;

  private readonly junctions: Junction[];
  private readonly timing: SignalTiming;

  constructor(lights: TrafficLight[], timing = DEFAULT_TIMING) {
    this.junctions = junctionsOf(lights).map(phasesOf);
    this.timing = timing;
  }

  /** The colour of every light at this moment, in milliseconds; none when switched off. */
  at(now: number): SignalState[] {
    if (!this.enabled) return [];
    const { green, amber, allRed } = this.timing;
    const phaseLength = green + amber + allRed;

    return this.junctions.flatMap((phases, junctionIndex) => {
      const cycle = phaseLength * phases.length;
      const elapsed = (now / 1000 + junctionIndex * JUNCTION_STAGGER) % cycle;
      const active = Math.floor(elapsed / phaseLength);
      const intoPhase = elapsed - active * phaseLength;
      const shown: SignalColor =
        intoPhase < green ? "green" : intoPhase < green + amber ? "amber" : "red";

      return phases.flatMap((lights, phaseIndex) =>
        lights.map((light) => ({ id: light.id, color: phaseIndex === active ? shown : "red" })),
      );
    });
  }
}

function junctionsOf(lights: TrafficLight[]): TrafficLight[][] {
  const junctions: TrafficLight[][] = [];
  for (const light of lights) {
    const home = junctions.find((junction) =>
      junction.some((other) => distance(other.lamp, light.lamp) <= JUNCTION_SPAN),
    );
    if (home) home.push(light);
    else junctions.push([light]);
  }
  return junctions;
}

function phasesOf(junction: TrafficLight[]): Junction {
  const phases: Junction = [];
  for (const light of junction) {
    const phase = phases.find((lights) => sameAxis(lights[0]!.heading, light.heading));
    if (phase) phase.push(light);
    else phases.push([light]);
  }
  return phases;
}

function sameAxis(a: number, b: number) {
  const apart = Math.abs(((a - b) % Math.PI) + Math.PI) % Math.PI;
  return Math.min(apart, Math.PI - apart) <= SAME_AXIS;
}
