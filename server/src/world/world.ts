import type { Point, Pose, WorldObject } from "@steady-taxi/protocol";
import { distance, lerp, type Point3 } from "../map/geometry.ts";
import { idSource } from "./ids.ts";

type Kind = WorldObject["kind"];

export const SIZES: Record<Kind, Pick<WorldObject, "length" | "width" | "height">> = {
  car: { length: 4.4, width: 1.8, height: 1.5 },
  pedestrian: { length: 0.6, width: 0.6, height: 1.7 },
};

export const WALKING_SPEED = 1.3;

type Way = { from: Point3; to: Point3 };
type Walk = Way & { startedAt: number };

/** Everything on the road besides the taxi. */
export class World {
  private readonly things = new Map<number, WorldObject>();
  private readonly walks = new Map<number, Walk>();
  private readonly waits = new Map<number, Way>();
  private readonly nextId: () => number;

  constructor(nextId = idSource()) {
    this.nextId = nextId;
  }

  get objects(): WorldObject[] {
    return [...this.things.values()];
  }

  place(kind: Kind, pose: Pose): WorldObject {
    const object = { id: this.nextId(), kind, placed: true, ...pose, speed: 0, ...SIZES[kind] };
    this.things.set(object.id, object);
    return object;
  }

  /** Sends a pedestrian walking from one point to another, to vanish on arrival. */
  walk(from: Point3, to: Point3, now: number): WorldObject {
    const { id } = this.stand(from, to);
    this.setOff(id, now);
    return this.things.get(id)!;
  }

  /** Stands a pedestrian at one point, facing another, to wait there until set off. */
  stand(from: Point3, to: Point3): WorldObject {
    const yaw = Math.atan2(to.y - from.y, to.x - from.x);
    const waiting = this.place("pedestrian", { ...from, yaw });
    this.waits.set(waiting.id, { from, to });
    return waiting;
  }

  isWaiting(id: number) {
    return this.waits.has(id);
  }

  /** Starts a waiting pedestrian walking; one who has been removed meanwhile stays gone. */
  setOff(id: number, now: number) {
    const way = this.waits.get(id);
    if (!way) return;
    this.waits.delete(id);
    this.walks.set(id, { ...way, startedAt: now });
    this.things.set(id, { ...this.things.get(id)!, speed: WALKING_SPEED });
  }

  /** Moves everything that moves to where it is at this moment. */
  tick(now: number) {
    for (const [id, { from, to, startedAt }] of this.walks) {
      const progress = (WALKING_SPEED * (now - startedAt)) / 1000 / distance(from, to);
      if (progress >= 1) this.remove(id);
      else this.things.set(id, { ...this.things.get(id)!, ...lerp(from, to, progress) });
    }
  }

  /** Removes the object nearest the point, if one is within reach. */
  removeNear(point: Point, reach: number): WorldObject | undefined {
    const nearest = this.objects
      .filter((object) => distance(object, point) <= reach)
      .sort((a, b) => distance(a, point) - distance(b, point))[0];
    if (nearest) this.remove(nearest.id);
    return nearest;
  }

  clear() {
    this.things.clear();
    this.walks.clear();
    this.waits.clear();
  }

  private remove(id: number) {
    this.things.delete(id);
    this.walks.delete(id);
    this.waits.delete(id);
  }
}
