import type { Point, Pose, WorldObject } from "@steady-taxi/protocol";
import { distance } from "../map/geometry.ts";

type Kind = WorldObject["kind"];

const SIZES: Record<Kind, Pick<WorldObject, "length" | "width" | "height">> = {
  car: { length: 4.4, width: 1.8, height: 1.5 },
  pedestrian: { length: 0.6, width: 0.6, height: 1.7 },
};

/** Everything on the road besides the taxi. */
export class World {
  private readonly placed = new Map<number, WorldObject>();
  private nextId = 1;

  get objects(): WorldObject[] {
    return [...this.placed.values()];
  }

  place(kind: Kind, pose: Pose): WorldObject {
    const object = { id: this.nextId++, kind, ...pose, speed: 0, ...SIZES[kind] };
    this.placed.set(object.id, object);
    return object;
  }

  /** Removes the object nearest the point, if one is within reach. */
  removeNear(point: Point, reach: number): WorldObject | undefined {
    const nearest = this.objects
      .filter((object) => distance(object, point) <= reach)
      .sort((a, b) => distance(a, point) - distance(b, point))[0];
    if (nearest) this.placed.delete(nearest.id);
    return nearest;
  }

  clear() {
    this.placed.clear();
  }
}
