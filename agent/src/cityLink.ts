import {
  CAR_LINK_VERSION,
  carLinkPath,
  type CarSetup,
  type FromCar,
  type ToCar,
} from "@steady-taxi/protocol";
import type { Logger } from "pino";
import type { LocalBridge } from "./bridge.ts";

const RETRY_DELAY_MS = 2000;

type Options = {
  /** The server's address, and the id of the game on it whose city the car is for. */
  city: string;
  game: string;
  /** The car's secret name for itself, by which the city knows it again. */
  key: string;
  /** The name of the player the car is for, if it is for somebody. */
  owner?: string;
  bridge: LocalBridge;
  /** Gets the car running as the city asks; the car's state is passed on once it does. */
  ensureCar: (setup: CarSetup) => Promise<void>;
  log: Logger;
};

/**
 * Keeps one car linked to the city as a taxi, for as long as the process lives: says hello,
 * gets the car running the way the city wants it, then passes its state up and the city's
 * commands down. A link that drops, or a city that is not there yet, is tried again.
 */
export function keepLinked({ city, game, key, owner, bridge, ensureCar, log }: Options) {
  const url = new URL(carLinkPath(game), city);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";

  const link = () => {
    const socket = new WebSocket(url);
    const send = (message: FromCar) => {
      if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
    };
    let unfollow = () => {};

    socket.addEventListener("open", () =>
      send({ type: "hello", link: CAR_LINK_VERSION, key, owner }),
    );
    socket.addEventListener("message", (event) => {
      const message = JSON.parse(String(event.data)) as ToCar;
      if (message.type === "welcome") {
        log.info(
          { taxi: message.taxi, setup: message.setup },
          "linked to the city, starting the car",
        );
        ensureCar(message.setup).then(
          () => {
            log.info({ taxi: message.taxi }, "the car is running");
            if (socket.readyState === WebSocket.OPEN) {
              unfollow = bridge.follow((state) => send({ type: "state", state }));
            }
          },
          (error: unknown) => {
            log.error({ err: error }, "the car could not be started");
            socket.close();
          },
        );
      } else {
        bridge.perform(message.command).then(
          () => send({ type: "done", id: message.id }),
          (error: Error) => send({ type: "done", id: message.id, error: error.message }),
        );
      }
    });
    socket.addEventListener("close", (event) => {
      unfollow();
      log.warn({ city, reason: event.reason || undefined }, "no link to the city, trying again");
      setTimeout(link, RETRY_DELAY_MS);
    });
  };
  link();
}
