import {
  CAR_LINK_VERSION,
  type CarSetup,
  type CarState,
  type FromCar,
  type ToCar,
} from "@steady-taxi/protocol";
import type { FastifyBaseLogger } from "fastify";
import type { Fleet } from "./fleet.ts";
import { RemoteBridge } from "./remoteBridge.ts";

/** One end of a car's link, as much of a WebSocket as is used. */
export type LinkSocket = {
  send(data: string): void;
  close(code?: number, reason?: string): void;
  on(event: "message", listener: (data: { toString(): string }) => void): void;
  on(event: "close", listener: () => void): void;
};

type Hooks = {
  /** A car has become a taxi; `owner` is the name of the player it is meant for, if it gave one. */
  joined(taxi: number, owner: string | undefined): void;
  /** A taxi has reported its state, or lost its link (null). */
  state(taxi: number, state: CarState | null): void;
  /** A taxi whose link stayed down is one no longer. */
  left(taxi: number): void;
};

/** A linked car: its taxi, the socket its link is on now, and the wait for it to come back when that has dropped. */
type Linked = {
  taxi: number;
  remote: RemoteBridge;
  socket: LinkSocket;
  leaving: NodeJS.Timeout | null;
};

/** Close code for a car that speaks another version of the link, or out of turn. */
const REFUSED = 4000;
/** Close code for links dropped because the city is being started again or put away. */
const RESTARTING = 1012;

/**
 * The cars that have linked themselves to the city. Each becomes a taxi of the fleet when it
 * says hello, and stays one across a dropped link if it comes back soon enough.
 */
export class CarLinks {
  private readonly byKey = new Map<string, Linked>();
  private closed = false;

  private readonly fleet: Fleet;
  private readonly setup: CarSetup;
  private readonly hooks: Hooks;
  private readonly graceMs: number;
  private readonly log: FastifyBaseLogger;

  /** `graceMs` is how long a taxi whose link has dropped is kept for its car to come back. */
  constructor(
    fleet: Fleet,
    setup: CarSetup,
    hooks: Hooks,
    graceMs: number,
    log: FastifyBaseLogger,
  ) {
    this.fleet = fleet;
    this.setup = setup;
    this.hooks = hooks;
    this.graceMs = graceMs;
    this.log = log;
  }

  accept(socket: LinkSocket) {
    let linked: Linked | undefined;
    const send = (message: ToCar) => socket.send(JSON.stringify(message));

    socket.on("message", (data) => {
      const message = JSON.parse(data.toString()) as FromCar;
      if (message.type === "hello") {
        if (message.link !== CAR_LINK_VERSION) {
          return socket.close(REFUSED, `this city speaks version ${CAR_LINK_VERSION} of the link`);
        }
        linked = this.welcome(message.key, message.owner, socket);
        linked.remote.attach(send);
        send({ type: "welcome", taxi: linked.taxi, setup: this.setup });
      } else if (!linked) {
        socket.close(REFUSED, "say hello first");
      } else if (message.type === "state") {
        this.fleet.car(linked.taxi).state = message.state;
        this.hooks.state(linked.taxi, message.state);
      } else {
        linked.remote.settle(message.id, message.error);
      }
    });

    socket.on("close", () => {
      if (this.closed || linked?.socket !== socket) return;
      const { taxi, remote } = linked;
      remote.detach();
      this.fleet.car(taxi).state = null;
      this.hooks.state(taxi, null);
      this.log.warn({ taxi }, "taxi's link dropped");
      linked.leaving = setTimeout(() => this.dismiss(taxi), this.graceMs);
    });
  }

  /** Drops every link and forgets the cars; each is left to link itself again to whatever comes next. */
  close() {
    this.closed = true;
    for (const { socket, leaving } of this.byKey.values()) {
      if (leaving) clearTimeout(leaving);
      else socket.close(RESTARTING, "the city is starting again");
    }
    this.byKey.clear();
  }

  private welcome(key: string, owner: string | undefined, socket: LinkSocket): Linked {
    const known = this.byKey.get(key);
    if (known) {
      if (known.leaving) clearTimeout(known.leaving);
      known.leaving = null;
      known.socket = socket;
      this.log.info({ taxi: known.taxi }, "taxi's link is back");
      return known;
    }
    const remote = new RemoteBridge();
    const { id } = this.fleet.add(remote.bridge);
    const linked = { taxi: id, remote, socket, leaving: null };
    this.byKey.set(key, linked);
    this.log.info({ taxi: id, owner }, "car linked as a taxi");
    this.hooks.joined(id, owner);
    return linked;
  }

  private dismiss(taxi: number) {
    for (const [key, linked] of this.byKey) if (linked.taxi === taxi) this.byKey.delete(key);
    this.fleet.remove(taxi);
    this.log.info({ taxi }, "taxi has left");
    this.hooks.left(taxi);
  }
}
