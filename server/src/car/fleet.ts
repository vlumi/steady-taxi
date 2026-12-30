import type { WorldObject } from "@steady-taxi/protocol";
import type { Bridge } from "./bridge.ts";
import { Car } from "./car.ts";

// Autoware's sample vehicle; a taxi's pose is at its rear axle, this far behind its middle.
const BODY = { length: 4.89, width: 1.9, height: 1.5 };
const REAR_AXLE_TO_MIDDLE = 1.345;

export class UnknownTaxiError extends Error {}

export type FleetTaxi = { id: number; car: Car; bridge: Bridge };

/** The taxis, each a car somewhere that the city reaches through its bridge. They come and go. */
export class Fleet {
  taxis: FleetTaxi[] = [];
  private readonly objectIds = new Map<number, number>();
  private readonly nextId: () => number;

  /** `nextId` supplies the ids under which the taxis appear to one another as objects. */
  constructor(bridges: Bridge[], nextId: () => number) {
    this.nextId = nextId;
    bridges.forEach((bridge) => this.add(bridge));
  }

  /** Takes a car on as a taxi, under the lowest number no taxi has. */
  add(bridge: Bridge): FleetTaxi {
    let id = 1;
    while (this.taxis.some((taxi) => taxi.id === id)) id++;
    const taxi = { id, car: new Car(bridge), bridge };
    this.taxis = [...this.taxis, taxi].sort((a, b) => a.id - b.id);
    this.objectIds.set(id, this.nextId());
    return taxi;
  }

  remove(id: number) {
    this.taxis = this.taxis.filter((taxi) => taxi.id !== id);
    this.objectIds.delete(id);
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
