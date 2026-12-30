import type { CarCommand, CarState, Plan } from "@steady-taxi/protocol";

type CommandResult = { success: boolean; code: number; message: string };

/** The Autoware car's bridge on this machine: what it is asked over HTTP, and its state stream. */
export type LocalBridge = {
  /** Carries out a command; a refusal is an error with the AD API's own message. */
  perform(command: CarCommand): Promise<void>;
  /** Follows the car's state until told to stop; null means the bridge is not answering. */
  follow(onState: (state: CarState | null) => void): () => void;
};

const RECONNECT_DELAY_MS = 1000;

export function localBridge(baseUrl: string): LocalBridge {
  const call = async (path: string, body?: unknown, method = "POST") => {
    const response = await fetch(new URL(path, baseUrl), {
      method,
      body: JSON.stringify(body ?? {}),
    });
    const result = (await response.json()) as CommandResult;
    if (!result.success) throw new Error(result.message || `${path} failed`);
  };
  const route = ({ goal, waypoints }: Plan) => ({ ...goal, waypoints });

  return {
    perform(command) {
      switch (command.do) {
        case "initialize":
          return call("/initialize", command.pose);
        case "setRoute":
          return call("/route", route(command.plan));
        case "changeRoute":
          return call("/route/change", route(command.plan));
        case "clearRoute":
          return call("/route/clear");
        case "engage":
          return call("/engage");
        case "stop":
          return call("/stop");
        case "setDoors":
          return call("/doors", { open: command.open });
        case "syncObjects":
          return call("/objects", command.objects, "PUT");
        case "showSignals":
          return call("/signals", command.signals, "PUT");
      }
    },

    follow(onState) {
      const url = new URL("/state", baseUrl);
      url.protocol = "ws:";
      let socket: WebSocket | null = null;
      let following = true;

      const connect = () => {
        socket = new WebSocket(url);
        socket.addEventListener("message", (event) => onState(JSON.parse(String(event.data))));
        socket.addEventListener("close", () => {
          if (!following) return;
          onState(null);
          setTimeout(connect, RECONNECT_DELAY_MS);
        });
      };
      connect();
      return () => {
        following = false;
        socket?.close();
      };
    },
  };
}
