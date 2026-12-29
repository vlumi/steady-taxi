import type { SignalColor, SignalState } from "@steady-taxi/protocol";
import { distance } from "../map/geometry.ts";
import type { TrafficLight } from "../map/trafficLights.ts";

/** Seconds. A green lasts `green`, or as little as `minGreen` and as long as `maxGreen` for a taxi. */
export type SignalTiming = {
  minGreen: number;
  green: number;
  maxGreen: number;
  amber: number;
  allRed: number;
};

export const DEFAULT_TIMING: SignalTiming = {
  minGreen: 4,
  green: 9,
  maxGreen: 30,
  amber: 2,
  allRed: 1,
};

/** Lights whose lamps are within this many metres of each other share a junction. */
const JUNCTION_SPAN = 45;
/** Approaches within this angle of the same axis get green together. */
const SAME_AXIS = Math.PI / 6;
/** Junctions start this many seconds into their first green, one after another, so they do not change in step. */
const JUNCTION_STAGGER = 7;

/** Each phase is the lights that are green together. */
type Phase = TrafficLight[];

type Junction = {
  phases: Phase[];
  active: number;
  /** Milliseconds: when the active phase went green, and when that green ended if it has. */
  greenSince: number;
  greenEnded: number | null;
};

/**
 * Runs every junction's lights. Opposing approaches share a phase; each phase
 * gets green, then amber, then a moment with every light red. A light that is
 * wanted, because a taxi is coming up to it, turns green sooner and stays green
 * longer than the fixed cycle would have it.
 */
export class Signals {
  enabled = true;
  /** What every light showed when the lights were last advanced. */
  shown: SignalState[] = [];

  private readonly junctions: Junction[];
  private readonly timing: SignalTiming;
  private advancedAt: number | null = null;

  constructor(lights: TrafficLight[], timing = DEFAULT_TIMING) {
    this.junctions = junctionsOf(lights).map((junction) => ({
      phases: phasesOf(junction),
      active: 0,
      greenSince: 0,
      greenEnded: null,
    }));
    this.timing = timing;
  }

  /** Moves the lights on to this moment, in milliseconds; none show anything when switched off. */
  advance(now: number, wanted: number[] = []): SignalState[] {
    const since = this.advancedAt ?? this.start(now);
    const wantedIds = new Set(wanted);
    for (const junction of this.junctions) {
      while (this.step(junction, since, now, wantedIds));
    }
    this.advancedAt = now;
    this.shown = this.enabled
      ? this.junctions.flatMap((junction) => this.colorsOf(junction, now))
      : [];
    return this.shown;
  }

  private start(now: number) {
    this.junctions.forEach((junction, i) => {
      junction.greenSince = now - ((i * JUNCTION_STAGGER) % this.timing.green) * 1000;
    });
    return now;
  }

  /**
   * Makes the one change of lights that is due at a junction, if any, and says whether it did.
   * A green cut short for a taxi ends no earlier than the last time the lights were advanced,
   * so that its amber is still shown in full.
   */
  private step(junction: Junction, since: number, now: number, wanted: Set<number>) {
    const clearing = (this.timing.amber + this.timing.allRed) * 1000;
    if (junction.greenEnded === null) {
      const due = junction.greenSince + this.greenFor(junction, wanted) * 1000;
      if (now < due) return false;
      junction.greenEnded = Math.max(due, since);
    } else {
      if (now < junction.greenEnded + clearing) return false;
      junction.active = nextPhase(junction, wanted);
      junction.greenSince = junction.greenEnded + clearing;
      junction.greenEnded = null;
    }
    return true;
  }

  /** Seconds the active phase should stay green, given who is waiting for what. */
  private greenFor({ phases, active }: Junction, wanted: Set<number>) {
    const isWanted = (phase: Phase) => phase.some((light) => wanted.has(light.id));
    const here = isWanted(phases[active]!);
    const elsewhere = phases.some((phase, i) => i !== active && isWanted(phase));
    if (here === elsewhere) return this.timing.green;
    return here ? this.timing.maxGreen : this.timing.minGreen;
  }

  private colorsOf({ phases, active, greenEnded }: Junction, now: number): SignalState[] {
    const shown: SignalColor =
      greenEnded === null ? "green" : now - greenEnded < this.timing.amber * 1000 ? "amber" : "red";
    return phases.flatMap((lights, i) =>
      lights.map((light) => ({ id: light.id, color: i === active ? shown : "red" })),
    );
  }
}

/** The phase after the active one: the first other phase a taxi wants, or else the next in turn. */
function nextPhase({ phases, active }: Junction, wanted: Set<number>) {
  const inTurn = phases.map((_, i) => (active + 1 + i) % phases.length);
  return (
    inTurn.find((i) => i !== active && phases[i]!.some((light) => wanted.has(light.id))) ??
    inTurn[0]!
  );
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

function phasesOf(junction: TrafficLight[]): Phase[] {
  const phases: Phase[] = [];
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
