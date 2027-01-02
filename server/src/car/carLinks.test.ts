import { CAR_LINK_VERSION, type FromCar, type ToCar } from "@steady-taxi/protocol";
import { pino } from "pino";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { CarLinks, type LinkSocket } from "./carLinks.ts";
import { parked } from "./carStates.ts";
import { Fleet } from "./fleet.ts";

const SETUP = { mapVersion: "abc", timeScale: 1 };
const GRACE_MS = 30_000;

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

function setUp() {
  const fleet = new Fleet([], () => 100);
  const hooks = { joined: vi.fn(), state: vi.fn(), left: vi.fn() };
  const links = new CarLinks(fleet, SETUP, hooks, GRACE_MS, pino({ level: "silent" }));
  return { fleet, hooks, links };
}

/** A car's end of a link, as the city sees it. */
function car(links: CarLinks) {
  const listeners: { message?: (data: string) => void; close?: () => void } = {};
  const sent: ToCar[] = [];
  const closed = vi.fn();
  const socket: LinkSocket = {
    send: (data) => sent.push(JSON.parse(data)),
    close: closed,
    on: (event: "message" | "close", listener: never) => {
      listeners[event] = listener;
    },
  };
  links.accept(socket);
  return {
    sent,
    closed,
    says: (message: FromCar) => listeners.message!(JSON.stringify(message)),
    drops: () => listeners.close!(),
    hello: (key: string, owner?: string) =>
      listeners.message!(
        JSON.stringify({ type: "hello", link: CAR_LINK_VERSION, key, owner } satisfies FromCar),
      ),
  };
}

test("a car that says hello becomes a taxi and is told what to set itself up with", () => {
  const { fleet, hooks, links } = setUp();
  const ann = car(links);

  ann.hello("a", "Ann");

  expect(fleet.taxis.map((taxi) => taxi.id)).toEqual([1]);
  expect(ann.sent).toEqual([{ type: "welcome", taxi: 1, setup: SETUP }]);
  expect(hooks.joined).toHaveBeenCalledWith(1, "Ann");
});

test("the state a car reports is its taxi's", () => {
  const { fleet, hooks, links } = setUp();
  const ann = car(links);
  ann.hello("a");

  ann.says({ type: "state", state: parked });

  expect(fleet.car(1).state).toEqual(parked);
  expect(hooks.state).toHaveBeenCalledWith(1, parked);
});

test("a command goes down the link and is done when the car says so", async () => {
  const { fleet, links } = setUp();
  const ann = car(links);
  ann.hello("a");
  ann.says({ type: "state", state: parked });

  const stopping = fleet.car(1).stop();
  expect(ann.sent.at(-1)).toEqual({ type: "command", id: 1, command: { do: "stop" } });
  ann.says({ type: "done", id: 1 });
  await stopping;

  const engaging = fleet.taxis[0]!.bridge.engage();
  ann.says({ type: "done", id: 2, error: "not now" });
  await expect(engaging).rejects.toThrow("not now");
});

test("a car that never answers is taken not to have done it", async () => {
  const { fleet, links } = setUp();
  const ann = car(links);
  ann.hello("a");

  const engaging = fleet.taxis[0]!.bridge.engage();
  vi.advanceTimersByTime(20_000);

  await expect(engaging).rejects.toThrow("the car did not answer engage");
});

test("a taxi whose link drops is kept for a while, and is the same taxi when its car comes back", async () => {
  const { fleet, hooks, links } = setUp();
  const ann = car(links);
  ann.hello("a");
  ann.says({ type: "state", state: parked });
  const asked = fleet.taxis[0]!.bridge.engage();

  ann.drops();
  await expect(asked).rejects.toThrow("the car's link dropped");
  expect(fleet.car(1).state).toBeNull();

  vi.advanceTimersByTime(GRACE_MS - 1);
  const back = car(links);
  back.hello("a");
  vi.advanceTimersByTime(GRACE_MS);

  expect(back.sent[0]).toMatchObject({ type: "welcome", taxi: 1 });
  expect(fleet.taxis.map((taxi) => taxi.id)).toEqual([1]);
  expect(hooks.joined).toHaveBeenCalledTimes(1);
  expect(hooks.left).not.toHaveBeenCalled();
});

test("a taxi whose car stays away is one no longer", () => {
  const { fleet, hooks, links } = setUp();
  const ann = car(links);
  ann.hello("a");
  car(links).hello("b");

  ann.drops();
  vi.advanceTimersByTime(GRACE_MS);

  expect(fleet.taxis.map((taxi) => taxi.id)).toEqual([2]);
  expect(hooks.left).toHaveBeenCalledWith(1);
});

test("a car that speaks another version, or before saying hello, is turned away", () => {
  const { fleet, links } = setUp();
  const old = car(links);
  const rude = car(links);

  old.says({ type: "hello", link: CAR_LINK_VERSION + 1, key: "a" });
  rude.says({ type: "state", state: parked });

  expect(old.closed).toHaveBeenCalled();
  expect(rude.closed).toHaveBeenCalled();
  expect(fleet.taxis).toEqual([]);
});

test("closing drops every link, and the cars are not counted as having left", () => {
  const { hooks, links } = setUp();
  const ann = car(links);
  const bo = car(links);
  ann.hello("a");
  bo.hello("b");
  bo.drops();

  links.close();
  ann.drops();
  vi.advanceTimersByTime(GRACE_MS);

  expect(ann.closed).toHaveBeenCalledWith(1012, "the city is starting again");
  expect(bo.closed).not.toHaveBeenCalled();
  expect(hooks.left).not.toHaveBeenCalled();
});
