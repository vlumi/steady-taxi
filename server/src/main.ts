import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { CAR_MAP_FILES } from "@steady-taxi/protocol";
import { pino } from "pino";
import { CarLinks } from "./car/carLinks.ts";
import { Fleet } from "./car/fleet.ts";
import { Journeys } from "./car/journeys.ts";
import { gameClock } from "./clock.ts";
import { Rescuer } from "./car/rescuer.ts";
import { loadConfig, RESTART_EXIT_CODE } from "./config.ts";
import { doorkeeper } from "./game/doors.ts";
import { shiftBeginner } from "./game/beginShift.ts";
import { Dispatcher } from "./game/dispatcher.ts";
import { LEVEL_RULES } from "./game/levels.ts";
import { Round } from "./game/round.ts";
import { Shift } from "./game/shift.ts";
import { buildApp } from "./http/app.ts";
import { kerbsideLanes } from "./game/spots.ts";
import { drivingDistance } from "./map/drivingDistance.ts";
import { laneGraphOf, roundTripLanes } from "./map/graph.ts";
import { listMaps, prepareMap } from "./map/library.ts";
import { carLaneletMap, loadMap } from "./map/load.ts";
import { lanePosesNear } from "./map/snap.ts";
import { crossingOnRed } from "./world/crossingLights.ts";
import { savedSettings, saveSettings, settingsOf, type LiveSettings } from "./settings.ts";
import { Footfall } from "./world/footfall.ts";
import { idSource } from "./world/ids.ts";
import { lightsAheadOn } from "./world/lightsAhead.ts";
import { Signals } from "./world/signals.ts";
import { keepFleetInformed } from "./world/sync.ts";
import { Traffic } from "./world/traffic.ts";
import { World } from "./world/world.ts";

/** Real seconds the round's timed steps last, whatever the speed of time. */
const COUNTDOWN_S = 5;
const RESULTS_S = 30;
const WAIT_FOR_UNREADY_S = 120;
/** Long enough for the pages to be told that the city is starting again. */
const RESTART_DELAY_MS = 300;

const config = loadConfig();
const log = pino({ level: config.logLevel });

const mapPath =
  config.mapPath ??
  (await prepareMap(
    config.map,
    config.mapsDir,
    join(import.meta.dirname, "../../sim/fetch-map.sh"),
  ));
const { lanelets, crosswalks, trafficLights, stopLines } = await loadMap(mapPath, config);
const carMapFiles = await carMapFilesOf(mapPath);
log.info(
  {
    mapPath,
    speedLimits: config.speedLimits,
    addedCrossings: config.addedCrossings,
    timeScale: config.timeScale,
    lanelets: lanelets.length,
    crosswalks: crosswalks.length,
    trafficLights: trafficLights.length,
    stopLines: stopLines.length,
  },
  "map loaded",
);

const clock = gameClock(config.timeScale);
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
  (point) => lanePosesNear(lanelets, point, config.maxSnapDistance)[0]?.pose,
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
const lastChosen = { ...live(), ...savedSettings(config.settingsFile).live };
traffic.level = lastChosen.traffic;
footfall.level = lastChosen.footfall;
signals.enabled = lastChosen.signalsEnabled;
round.level = lastChosen.level;
round.automatic = lastChosen.automatic;
let kept = JSON.stringify(live());
/** Keeps what has been chosen while running, whenever it has changed, for the next start. */
const keepLiveSettings = () => {
  const now = JSON.stringify(live());
  if (now === kept) return;
  kept = now;
  saveSettings(config.settingsFile, { live: live() });
};

const doors = new Map<number, () => void>();
let broadcast = () => {};
const carLinks = new CarLinks(
  fleet,
  { mapVersion: versionOf(carMapFiles), timeScale: config.timeScale },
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
  config.carGraceMs,
  log,
);

const built = await buildApp({
  city: {
    settings: settingsOf(config),
    startedAt: Date.now(),
    maps: () => listMaps(config.mapsDir),
    restartWith: config.supervised
      ? (settings) => {
          saveSettings(config.settingsFile, { start: settings });
          setTimeout(() => process.exit(RESTART_EXIT_CODE), RESTART_DELAY_MS);
        }
      : undefined,
  },
  clock,
  fleet,
  cars: { links: carLinks, mapFiles: carMapFiles },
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
  maxSnapDistance: config.maxSnapDistance,
  recordingsDir: config.recordingsDir,
  webRoot: config.webRoot,
  logger: log,
});

const { app } = built;
broadcast = built.broadcast;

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
  return { objects: [...world.objects, ...traffic.objects], signals: shown };
};
keepFleetInformed(advanceWorld, fleet, config.worldSyncMs, log);

await app.listen({ port: config.port, host: config.host });

/** The map's files as the cars load them: the lanes with this city's changes, the rest as they are. */
async function carMapFilesOf(directory: string) {
  const files = new Map<string, string | Buffer>();
  for (const name of CAR_MAP_FILES) {
    if (name === "lanelet2_map.osm") files.set(name, await carLaneletMap(directory, config));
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
