import type { CarCommand, ToCar } from "@steady-taxi/protocol";
import { CommandError, type Bridge } from "./bridge.ts";

/** Seconds a car is given to answer a command before it is taken not to have. */
const ANSWER_WITHIN_S = 20;

type Waiting = { resolve: () => void; reject: (error: Error) => void; timer: NodeJS.Timeout };

/**
 * The bridge to a car that has linked itself to the city: every command is sent down
 * the link and is done when the car says so.
 */
export class RemoteBridge {
  private send: ((message: ToCar) => void) | null = null;
  private nextId = 1;
  private readonly waiting = new Map<number, Waiting>();

  readonly bridge: Bridge = {
    initialize: (pose) => this.ask({ do: "initialize", pose }),
    setRoute: (plan) => this.ask({ do: "setRoute", plan }),
    changeRoute: (plan) => this.ask({ do: "changeRoute", plan }),
    clearRoute: () => this.ask({ do: "clearRoute" }),
    engage: () => this.ask({ do: "engage" }),
    stop: () => this.ask({ do: "stop" }),
    setDoors: (open) => this.ask({ do: "setDoors", open }),
    syncObjects: (objects) => this.ask({ do: "syncObjects", objects }),
    showSignals: (signals) => this.ask({ do: "showSignals", signals }),
  };

  /** Uses a link, newly opened, for everything from now on. */
  attach(send: (message: ToCar) => void) {
    this.send = send;
  }

  /** The link has dropped: whatever was asked over it will not be answered. */
  detach() {
    this.send = null;
    for (const id of [...this.waiting.keys()]) this.settle(id, "the car's link dropped");
  }

  /** The car's answer to a command. */
  settle(id: number, error?: string) {
    const asked = this.waiting.get(id);
    if (!asked) return;
    this.waiting.delete(id);
    clearTimeout(asked.timer);
    if (error === undefined) asked.resolve();
    else asked.reject(new CommandError(error));
  }

  private ask(command: CarCommand) {
    return new Promise<void>((resolve, reject) => {
      if (!this.send) return reject(new CommandError("the car is not linked"));
      const id = this.nextId++;
      const timer = setTimeout(
        () => this.settle(id, `the car did not answer ${command.do}`),
        ANSWER_WITHIN_S * 1000,
      );
      this.waiting.set(id, { resolve, reject, timer });
      this.send({ type: "command", id, command });
    });
  }
}
