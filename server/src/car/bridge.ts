import type { CarState, Pose } from "@steady-taxi/protocol";
import type { FastifyBaseLogger } from "fastify";

type CommandResult = { success: boolean; code: number; message: string };

export class CommandError extends Error {}

export type Bridge = {
  initialize(pose: Pose): Promise<void>;
  setRoute(goal: Pose): Promise<void>;
  changeRoute(goal: Pose): Promise<void>;
  clearRoute(): Promise<void>;
  engage(): Promise<void>;
};

export function connectBridge(baseUrl: string): Bridge {
  const command = async (path: string, body?: unknown) => {
    const response = await fetch(new URL(path, baseUrl), {
      method: "POST",
      body: JSON.stringify(body ?? {}),
    });
    const result = (await response.json()) as CommandResult;
    if (!result.success) throw new CommandError(`${path}: ${result.message} (${result.code})`);
  };
  return {
    initialize: (pose) => command("/initialize", pose),
    setRoute: (goal) => command("/route", goal),
    changeRoute: (goal) => command("/route/change", goal),
    clearRoute: () => command("/route/clear"),
    engage: () => command("/engage"),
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
