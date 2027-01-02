import type { CarState, Plan, Pose, SignalState, WorldObject } from "./index.ts";
import { gamePath } from "./index.ts";

/**
 * How a car and the city talk. The car, wherever it runs and whatever drives it, opens one
 * WebSocket to the city and says hello; the city welcomes it as a taxi and tells it what it
 * must be set up with. From then on the car reports its state, and does what the city asks.
 */
export const CAR_LINK_VERSION = 2;

/** Where a car opens its link to a game's city, and where it fetches the files of the map it is to drive on. */
export const carLinkPath = (game: string) => `${gamePath(game)}/cars`;
export const carMapPath = (game: string) => `${gamePath(game)}/car/map`;
export const CAR_MAP_FILES = ["lanelet2_map.osm", "map_projector_info.yaml", "map_config.yaml"];

/** What a car has to be started with to drive in this city: its map, by version, and the speed of its time. */
export type CarSetup = { mapVersion: string; timeScale: number };

/** One thing the city asks of a car. */
export type CarCommand =
  | { do: "initialize"; pose: Pose }
  | { do: "setRoute"; plan: Plan }
  | { do: "changeRoute"; plan: Plan }
  | { do: "clearRoute" }
  | { do: "engage" }
  | { do: "stop" }
  | { do: "setDoors"; open: boolean }
  /** Makes the objects the car perceives exactly these. */
  | { do: "syncObjects"; objects: WorldObject[] }
  /** What the traffic lights show; a car has to be told again every moment. */
  | { do: "showSignals"; signals: SignalState[] };

export type FromCar =
  /**
   * The first message. `key` is the car's own secret name for itself, by which the city knows
   * it again when the link has dropped; `owner` is the name of the player it is meant for.
   */
  | { type: "hello"; link: number; key: string; owner?: string }
  /** The car's latest state, or null while it is not running. */
  | { type: "state"; state: CarState | null }
  /** A command has been carried out, or refused with the reason. */
  | { type: "done"; id: number; error?: string };

export type ToCar =
  | { type: "welcome"; taxi: number; setup: CarSetup }
  | { type: "command"; id: number; command: CarCommand };
