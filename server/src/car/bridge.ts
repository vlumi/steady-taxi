import type { CarState, Plan, Pose, SignalState, WorldObject } from "@steady-taxi/protocol";
import type { FastifyBaseLogger } from "fastify";

type CommandResult = { success: boolean; code: number; message: string };

/** The car refused a command; the message is the AD API's own. */
export class CommandError extends Error {}

export type Bridge = {
  initialize(pose: Pose): Promise<void>;
  setRoute(plan: Plan): Promise<void>;
  changeRoute(plan: Plan): Promise<void>;
  clearRoute(): Promise<void>;
  engage(): Promise<void>;
  stop(): Promise<void>;
  setDoors(open: boolean): Promise<void>;
  /** Makes the objects the car perceives exactly these. */
  syncObjects(objects: WorldObject[]): Promise<void>;
  /** Tells the car what the traffic lights show; it has to be told again every moment. */
  showSignals(signals: SignalState[]): Promise<void>;
};

export function connectBridge(baseUrl: string): Bridge {
  const command = async (path: string, body?: unknown, method = "POST") => {
    const response = await fetch(new URL(path, baseUrl), {
      method,
      body: JSON.stringify(body ?? {}),
    });
    const result = (await response.json()) as CommandResult;
    if (!result.success) throw new CommandError(result.message || `${path} failed`);
  };
  const route = ({ goal, waypoints }: Plan) => ({ ...goal, waypoints });
  return {
    initialize: (pose) => command("/initialize", pose),
    setRoute: (plan) => command("/route", route(plan)),
    changeRoute: (plan) => command("/route/change", route(plan)),
    clearRoute: () => command("/route/clear"),
    engage: () => command("/engage"),
    stop: () => command("/stop"),
    setDoors: (open) => command("/doors", { open }),
    syncObjects: (objects) => command("/objects", objects, "PUT"),
    showSignals: (signals) => command("/signals", signals, "PUT"),
  };
}

const RECONNECT_DELAY_MS = 1000;

/** Follows the bridge's state stream, reconnecting for as long as the process lives. */
export function followState(
  baseUrl: string,
  log: FastifyBaseLogger,
  onState: (state: CarState | null) => void,
) {
  const url = new URL("/state", baseUrl);
  url.protocol = "ws:";

  const connect = () => {
    const socket = new WebSocket(url);
    socket.addEventListener("open", () => log.info({ url: url.href }, "bridge connected"));
    socket.addEventListener("message", (event) => onState(JSON.parse(String(event.data))));
    socket.addEventListener("close", () => {
      onState(null);
      setTimeout(connect, RECONNECT_DELAY_MS);
    });
  };
  connect();
}
