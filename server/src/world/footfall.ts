import type { FootfallLevel } from "@steady-taxi/protocol";
import { walkAcross, type Crosswalk } from "../map/crosswalks.ts";
import type { World } from "./world.ts";

/** Seconds between pedestrians setting out, lowest and highest, across the whole map. */
const EVERY: Record<Exclude<FootfallLevel, "none">, [number, number]> = {
  some: [15, 40],
  many: [4, 12],
};

/** Metres back from the kerb at which a pedestrian starts and ends a crossing. */
export const KERB_SET_BACK = 2;

/** Sends pedestrians over the map's crossings at random, as often as the level asks. */
export class Footfall {
  level: FootfallLevel = "none";
  private nextAt = 0;

  private readonly world: World;
  private readonly crosswalks: Crosswalk[];
  private readonly random: () => number;

  constructor(world: World, crosswalks: Crosswalk[], random: () => number = Math.random) {
    this.world = world;
    this.crosswalks = crosswalks;
    this.random = random;
  }

  tick(now: number) {
    if (this.level === "none" || now < this.nextAt) return;
    const crosswalk = this.crosswalks[Math.floor(this.random() * this.crosswalks.length)];
    if (!crosswalk) return;

    const [near, far] = walkAcross(crosswalk, KERB_SET_BACK);
    if (this.random() < 0.5) this.world.walk(near, far, now);
    else this.world.walk(far, near, now);

    const [soonest, latest] = EVERY[this.level];
    this.nextAt = now + (soonest + this.random() * (latest - soonest)) * 1000;
  }
}
