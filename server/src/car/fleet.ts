import type { WorldObject } from "@steady-taxi/protocol";
import type { Bridge } from "./bridge.ts";
import { Car } from "./car.ts";

// Autoware's sample vehicle; a taxi's pose is at its rear axle, this far behind its middle.
const BODY = { length: 4.89, width: 1.9, height: 1.5 };
const REAR_AXLE_TO_MIDDLE = 1.345;

export class UnknownTaxiError extends Error {}

export type FleetTaxi = { id: number; car: Car; bridge: Bridge };

/** The taxis, each with its own simulator behind its own bridge. */
export class Fleet {
  readonly taxis: FleetTaxi[];
  private readonly objectIds: Map<number, number>;

  /** `nextId` supplies the ids under which the taxis appear to one another as objects. */
  constructor(bridges: Bridge[], nextId: () => number) {
    this.taxis = bridges.map((bridge, i) => ({ id: i + 1, car: new Car(bridge), bridge }));
    this.objectIds = new Map(this.taxis.map((taxi) => [taxi.id, nextId()]));
  }

  car(id: number): Car {
    const taxi = this.taxis.find((other) => other.id === id);
    if (!taxi) throw new UnknownTaxiError(`there is no taxi ${id}`);
    return taxi.car;
  }

  /** The placed taxis other than one, as the cars that one should perceive. */
  seenBy(id: number): WorldObject[] {
    return this.taxis.flatMap(({ id: other, car }) => {
      const pose = car.state?.localization === "initialized" ? car.state.pose : null;
      if (other === id || !pose) return [];
      return {
        ...pose,
        x: pose.x + REAR_AXLE_TO_MIDDLE * Math.cos(pose.yaw),
        y: pose.y + REAR_AXLE_TO_MIDDLE * Math.sin(pose.yaw),
        id: this.objectIds.get(other)!,
        kind: "car" as const,
        placed: false,
        speed: car.state?.speed ?? 0,
        ...BODY,
      };
    });
  }

  /** Where every placed taxi is. */
  get positions() {
    return this.taxis.flatMap(({ car }) => car.state?.pose ?? []);
  }
}
