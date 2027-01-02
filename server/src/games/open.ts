import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { CAR_MAP_FILES } from "@steady-taxi/protocol";
import type { FastifyBaseLogger } from "fastify";
import { CarLinks } from "../car/carLinks.ts";
import { Fleet } from "../car/fleet.ts";
import { Journeys } from "../car/journeys.ts";
import { Rescuer } from "../car/rescuer.ts";
import { gameClock } from "../clock.ts";
import { shiftBeginner } from "../game/beginShift.ts";
import { Dispatcher } from "../game/dispatcher.ts";
import { doorkeeper } from "../game/doors.ts";
import { LEVEL_RULES } from "../game/levels.ts";
import { Round } from "../game/round.ts";
import { Shift } from "../game/shift.ts";
import { kerbsideLanes } from "../game/spots.ts";
import { drivingDistance } from "../map/drivingDistance.ts";
import { laneGraphOf, roundTripLanes } from "../map/graph.ts";
import { prepareMap } from "../map/library.ts";
import { carLaneletMap, loadMap, type MapOptions } from "../map/load.ts";
import { lanePosesNear } from "../map/snap.ts";
import { crossingOnRed } from "../world/crossingLights.ts";
import { Footfall } from "../world/footfall.ts";
import { idSource } from "../world/ids.ts";
import { lightsAheadOn } from "../world/lightsAhead.ts";
import { Signals } from "../world/signals.ts";
import { keepFleetInformed } from "../world/sync.ts";
import { Traffic } from "../world/traffic.ts";
import { World } from "../world/world.ts";
import { gameFrom, MAX_SNAP_DISTANCE, type Game } from "./game.ts";
import type { LiveSettings, SavedGame } from "./store.ts";

/** Real seconds the round's timed steps last, whatever the speed of time. */
const COUNTDOWN_S = 5;
const RESULTS_S = 30;
const WAIT_FOR_UNREADY_S = 120;
/** How often the world moves on and the taxis are told of it. */
const WORLD_SYNC_MS = 200;
/** How long a taxi whose car has lost its link is kept for it to come back. */
const CAR_GRACE_MS = 30_000;

export type OpenOptions = {
  /** The library of maps, and the script that fetches the sample map into it. */
  mapsDir: string;
  fetchMapScript: string;
  recordingsDir: string;
  /** Keeps what has been chosen while the game runs, whenever it has changed. */
  keepLive(live: LiveSettings): void;
  log: FastifyBaseLogger;
};

/** Brings a saved game to life: loads its city's map and sets everything in it going. */
export async function openGame(saved: SavedGame, options: OpenOptions): Promise<Game> {
  const { settings } = saved;
  const log = options.log.child({ game: saved.id });
  const mapOptions: MapOptions = {
    speedLimits: { factor: settings.speedLimitFactor, atLeast: settings.speedLimitFloor },
    addedCrossings: settings.addedCrossings,
  };
  const mapPath = await prepareMap(settings.map, options.mapsDir, options.fetchMapScript);
  const { lanelets, crosswalks, trafficLights, stopLines } = await loadMap(mapPath, mapOptions);
  const carMapFiles = await carMapFilesOf(mapPath, mapOptions);
  log.info(
    {
      settings,
      lanelets: lanelets.length,
      crosswalks: crosswalks.length,
      trafficLights: trafficLights.length,
      stopLines: stopLines.length,
    },
    "game opened",
  );

  const clock = gameClock(settings.timeScale);
  const nextId = idSource();
  const fleet = new Fleet([], nextId);
  const laneGraph = laneGraphOf(lanelets);
  const shift = new Shift(
    kerbsideLanes(roundTripLanes(laneGraph)),
    (from, to) => drivingDistance(laneGraph, from, to),
    LEVEL_RULES,
  );
  const dispatcher = new Dispatcher(
    fleet,
    shift,
    (point) => lanePosesNear(lanelets, point, MAX_SNAP_DISTANCE)[0]?.pose,
    (from, to) => drivingDistance(laneGraph, from, to),
    log,
  );
  const journeys = new Journeys(
    fleet,
    (taxi) =>
      shift.snapshot.boarding.includes(taxi) || (shift.snapshot.running && dispatcher.drives(taxi)),
    log,
  );
  const rescuer = new Rescuer(fleet, lanelets, (taxi) => journeys.isStuck(taxi), log);
  const world = new World(nextId);
  const traffic = new Traffic(laneGraph, trafficLights, nextId);
  const signals = new Signals(trafficLights);
  const footfall = new Footfall(
    world,
    crosswalks,
    crossingOnRed(crosswalks, trafficLights, lanelets, signals),
  );
  const lightsAhead = lightsAheadOn(laneGraph, trafficLights);
  const round = new Round(
    {
      taxis: () => fleet.taxis.map((taxi) => taxi.id),
      isPlaced: (taxi) => fleet.car(taxi).state?.localization === "initialized",
      shift: () => shift.snapshot,
      beginShift: shiftBeginner(shift, traffic, footfall),
    },
    {
      countdown: COUNTDOWN_S * 1000 * clock.scale,
      results: RESULTS_S * 1000 * clock.scale,
      waitForUnready: WAIT_FOR_UNREADY_S * 1000 * clock.scale,
    },
  );

  const live = (): LiveSettings => ({
    traffic: traffic.level,
    footfall: footfall.level,
    signalsEnabled: signals.enabled,
    level: round.level,
    automatic: round.automatic,
  });
  const lastChosen = { ...live(), ...saved.live };
  traffic.level = lastChosen.traffic;
  footfall.level = lastChosen.footfall;
  signals.enabled = lastChosen.signalsEnabled;
  round.level = lastChosen.level;
  round.automatic = lastChosen.automatic;
  let kept = JSON.stringify(live());
  const keepLiveSettings = () => {
    const now = JSON.stringify(live());
    if (now === kept) return;
    kept = now;
    options.keepLive(live());
  };

  const doors = new Map<number, () => void>();
  let broadcast = () => {};
  const links = new CarLinks(
    fleet,
    { mapVersion: versionOf(carMapFiles), timeScale: settings.timeScale },
    {
      joined: (taxi, owner) => {
        doors.set(taxi, doorkeeper(shift, taxi, fleet.car(taxi), log));
        round.taxiJoined(taxi, owner);
        broadcast();
      },
      state: (taxi, state) => {
        if (state) {
          shift.tick(taxi, state, clock.now());
          doors.get(taxi)?.();
        }
        broadcast();
      },
      left: (taxi) => {
        doors.delete(taxi);
        round.taxiLeft(taxi);
        shift.abandon(taxi);
        journeys.forget(taxi);
        dispatcher.setDriving(taxi, false);
        broadcast();
      },
    },
    CAR_GRACE_MS,
    log,
  );

  const advanceWorld = () => {
    const now = clock.now();
    const wanted = fleet.taxis.flatMap(({ car }) => (car.state ? lightsAhead(car.state) : []));
    const shown = signals.advance(now, wanted);
    footfall.tick(now);
    round.tick(now);
    keepLiveSettings();
    dispatcher.tick(now);
    journeys.tick(now);
    rescuer.tick(now);
    world.tick(now);
    traffic.tick(now, shown, world.objects, fleet.positions);
    // The taxis' reports are what the pages are told by; with none coming in, this beat is.
    if (!fleet.taxis.some(({ car }) => car.state)) broadcast();
    return { objects: [...world.objects, ...traffic.objects], signals: shown };
  };
  const stop = keepFleetInformed(advanceWorld, fleet, WORLD_SYNC_MS, log);

  const game = gameFrom(
    {
      id: saved.id,
      name: saved.name,
      settings,
      clock,
      fleet,
      cars: { links, mapFiles: carMapFiles },
      journeys,
      shift,
      round,
      dispatcher,
      world,
      footfall,
      signals,
      traffic,
      lanelets,
      crosswalks,
      trafficLights,
      stopLines,
      recordingsDir: join(options.recordingsDir, saved.id),
    },
    stop,
  );
  broadcast = game.broadcast;
  return game;
}

/** The map's files as the cars load them: the lanes with this city's changes, the rest as they are. */
async function carMapFilesOf(directory: string, options: MapOptions) {
  const files = new Map<string, string | Buffer>();
  for (const name of CAR_MAP_FILES) {
    if (name === "lanelet2_map.osm") files.set(name, await carLaneletMap(directory, options));
    else {
      await readFile(join(directory, name)).then(
        (content) => files.set(name, content),
        () => undefined,
      );
    }
  }
  return files;
}

function versionOf(files: Map<string, string | Buffer>) {
  const hash = createHash("sha256");
  for (const [name, content] of files) hash.update(name).update(content);
  return hash.digest("hex").slice(0, 16);
}
