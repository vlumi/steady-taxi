import type { FootfallLevel } from "@steady-taxi/protocol";
import { walkAcross, type Crosswalk } from "../map/crosswalks.ts";
import type { World } from "./world.ts";

/** Whether a pedestrian at the kerb of a crossing may set out now. */
export type MayCross = (crosswalk: Crosswalk) => boolean;

/** Seconds between pedestrians setting out, lowest and highest, across the whole map. */
const EVERY: Record<Exclude<FootfallLevel, "none">, [number, number]> = {
  some: [15, 40],
  many: [4, 12],
};

/** Metres back from the kerb at which a pedestrian starts and ends a crossing. */
export const KERB_SET_BACK = 2;

/**
 * Brings pedestrians to the map's crossings at random, as often as the level asks.
 * Each waits behind the kerb until they may cross.
 */
export class Footfall {
  level: FootfallLevel = "none";
  private nextAt = 0;
  private waiting: { id: number; crosswalk: Crosswalk }[] = [];

  private readonly world: World;
  private readonly crosswalks: Crosswalk[];
  private readonly mayCross: MayCross;
  private readonly random: () => number;

  constructor(
    world: World,
    crosswalks: Crosswalk[],
    mayCross: MayCross = () => true,
    random: () => number = Math.random,
  ) {
    this.world = world;
    this.crosswalks = crosswalks;
    this.mayCross = mayCross;
    this.random = random;
  }

  tick(now: number) {
    this.arrive(now);
    this.waiting = this.waiting.filter(({ id, crosswalk }) => {
      if (this.mayCross(crosswalk)) this.world.setOff(id, now);
      return this.world.isWaiting(id);
    });
  }

  private arrive(now: number) {
    if (this.level === "none" || now < this.nextAt) return;
    const crosswalk = this.crosswalks[Math.floor(this.random() * this.crosswalks.length)];
    if (!crosswalk) return;

    const [near, far] = walkAcross(crosswalk, KERB_SET_BACK);
    const { id } = this.random() < 0.5 ? this.world.stand(near, far) : this.world.stand(far, near);
    this.waiting.push({ id, crosswalk });

    const [soonest, latest] = EVERY[this.level];
    this.nextAt = now + (soonest + this.random() * (latest - soonest)) * 1000;
  }
}
