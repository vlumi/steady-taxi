import type {
  CitySettings,
  ClickRequest,
  Point,
  Pose,
  RoadMap,
  StreamMessage,
} from "@steady-taxi/protocol";
import type { CarLinks } from "../car/carLinks.ts";
import { estimateArrival } from "../car/eta.ts";
import type { Fleet } from "../car/fleet.ts";
import type { Journeys } from "../car/journeys.ts";
import type { GameClock } from "../clock.ts";
import type { Dispatcher } from "../game/dispatcher.ts";
import type { Round } from "../game/round.ts";
import type { Shift } from "../game/shift.ts";
import type { Crosswalk } from "../map/crosswalks.ts";
import type { RoadLanelet } from "../map/lanelet2.ts";
import { lanePosesNear } from "../map/snap.ts";
import type { StopLine } from "../map/stopLines.ts";
import type { TrafficLight } from "../map/trafficLights.ts";
import { Recorder } from "../recording/recorder.ts";
import type { Footfall } from "../world/footfall.ts";
import type { Signals } from "../world/signals.ts";
import type { Traffic } from "../world/traffic.ts";
import type { World } from "../world/world.ts";

export class OffRoadError extends Error {}

/** How far, in metres, a click may be from a lane. */
export const MAX_SNAP_DISTANCE = 10;
const KMH_PER_MS = 3.6;

/** What a game is made of: its city's map, and everything that goes on in it. */
export type GameParts = {
  id: string;
  name: string;
  settings: CitySettings;
  clock: GameClock;
  fleet: Fleet;
  /** How cars become taxis of the fleet, and the map's files as they load them; absent when none can. */
  cars?: { links: CarLinks; mapFiles: Map<string, string | Buffer> };
  journeys: Journeys;
  shift: Shift;
  round: Round;
  dispatcher: Dispatcher;
  world: World;
  footfall: Footfall;
  signals: Signals;
  traffic: Traffic;
  lanelets: RoadLanelet[];
  crosswalks: Crosswalk[];
  trafficLights: TrafficLight[];
  stopLines: StopLine[];
  recordingsDir: string;
};

type Page = { send(data: string): void; close(): void };

/** One game as the server runs it: its parts, the pages watching it, and what they are told. */
export type Game = GameParts & {
  startedAt: number;
  roadMap: RoadMap;
  recorder: Recorder;
  /** The lane pose a click would use. */
  lanePoseAt(click: ClickRequest): Pose;
  /** Takes on a page to be told of everything that changes, until it closes. */
  watch(page: Page & { on(event: "close", listener: () => void): void }): void;
  /** Tells every page how things stand. */
  broadcast(): void;
  /** Whether any page watches or any car is linked. */
  inUse(): boolean;
  /** Tells the pages that the city is about to start again. */
  announceRestart(): void;
  /** Lets go of the pages and the cars, for good. */
  close(): Promise<void>;
};

export function gameFrom(parts: GameParts, stop: () => void = () => {}): Game {
  const { clock, fleet, journeys, dispatcher, round, shift, world, traffic, footfall, signals } =
    parts;
  const startedAt = Date.now();
  const roadMap = roadMapOf(parts);
  const recorder = new Recorder(parts.recordingsDir, roadMap);
  const laneletsById = new Map(parts.lanelets.map((lanelet) => [lanelet.id, lanelet]));
  const pages = new Set<Page>();
  let restarting = false;

  const broadcast = () => {
    const now = clock.now();
    const message: StreamMessage = {
      city: { name: parts.name, settings: parts.settings, startedAt, restarting },
      clock: { now, scale: clock.scale },
      taxis: fleet.taxis.map(({ id, car }) => ({
        id,
        car: car.state,
        plan: car.plan,
        journey: journeys.of(id),
        eta: car.state && estimateArrival(car.state, laneletsById),
        dispatched: dispatcher.drives(id),
      })),
      round: round.snapshot,
      shift: shift.snapshot,
      objects: [...world.objects, ...traffic.objects],
      footfall: footfall.level,
      signals: signals.shown,
      traffic: traffic.level,
      recording: recorder.recording,
    };
    recorder.capture(message, now);
    const text = JSON.stringify(message);
    for (const page of pages) page.send(text);
  };

  return {
    ...parts,
    startedAt,
    roadMap,
    recorder,
    lanePoseAt: (click) => {
      const [nearest] = lanePosesNear(parts.lanelets, click, MAX_SNAP_DISTANCE);
      if (!nearest) throw new OffRoadError("no lane near that point");
      return nearest.pose;
    },
    watch: (page) => {
      pages.add(page);
      page.on("close", () => pages.delete(page));
    },
    broadcast,
    inUse: () => pages.size > 0 || fleet.taxis.length > 0,
    announceRestart: () => {
      restarting = true;
      broadcast();
    },
    close: async () => {
      stop();
      parts.cars?.links.close();
      for (const page of pages) page.close();
      pages.clear();
      await recorder.stop();
    },
  };
}

function roadMapOf({ lanelets, crosswalks, trafficLights, stopLines }: GameParts): RoadMap {
  const outline = <T extends { id: number; left: Point[]; right: Point[] }>(shape: T) => ({
    id: shape.id,
    left: shape.left.map(flatten),
    right: shape.right.map(flatten),
  });
  return {
    lanelets: lanelets.map((lanelet) => ({
      ...outline(lanelet),
      junction: lanelet.junction,
      speedLimit: Math.round(lanelet.speedLimit * KMH_PER_MS),
    })),
    crossings: crosswalks.map(outline),
    trafficLights: trafficLights.map(({ id, stopLine }) => ({
      id,
      stopLine: stopLine.map(flatten),
    })),
    stopLines: stopLines.map(({ id, line, sign }) => ({
      id,
      line: line.map(flatten),
      sign: flatten(sign),
    })),
  };
}

function flatten({ x, y }: { x: number; y: number }) {
  return { x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100 };
}
