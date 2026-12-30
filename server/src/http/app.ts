import { createReadStream, existsSync } from "node:fs";
import fastifyStatic from "@fastify/static";
import fastifyWebsocket from "@fastify/websocket";
import type {
  CitySettings,
  MapInfo,
  ClickRequest,
  ErrorResponse,
  FootfallLevel,
  Point,
  Pose,
  RoadMap,
  StreamMessage,
  TrafficLevel,
} from "@steady-taxi/protocol";
import Fastify, { type FastifyBaseLogger } from "fastify";
import { CommandError } from "../car/bridge.ts";
import { NotReadyError } from "../car/car.ts";
import type { Journeys } from "../car/journeys.ts";
import { UnknownTaxiError, type Fleet } from "../car/fleet.ts";
import { estimateArrival } from "../car/eta.ts";
import type { GameClock } from "../clock.ts";
import type { Dispatcher } from "../game/dispatcher.ts";
import { NotNowError, UnknownPlayerError, type Round } from "../game/round.ts";
import type { Shift } from "../game/shift.ts";
import { crosswalkNear, walkAcross, type Crosswalk } from "../map/crosswalks.ts";
import { distance } from "../map/geometry.ts";
import type { RoadLanelet } from "../map/lanelet2.ts";
import { lanePosesNear } from "../map/snap.ts";
import type { StopLine } from "../map/stopLines.ts";
import type { TrafficLight } from "../map/trafficLights.ts";
import { KERB_SET_BACK, type Footfall } from "../world/footfall.ts";
import type { Signals } from "../world/signals.ts";
import type { Traffic } from "../world/traffic.ts";
import type { World } from "../world/world.ts";
import { Recorder, RECORDING_NAME } from "../recording/recorder.ts";
import { registerCarRoutes, type CarRoutesOptions } from "./carRoutes.ts";
import { registerRoundRoutes } from "./roundRoutes.ts";

export type AppOptions = {
  city: {
    settings: CitySettings;
    startedAt: number;
    /** The maps the city could be started on. */
    maps: () => Promise<MapInfo[]>;
    /** Saves changed settings and starts the city again with them; absent when nothing would start it again. */
    restartWith?: (settings: CitySettings) => void;
  };
  clock: GameClock;
  fleet: Fleet;
  /** How cars become taxis of the fleet; absent when none can. */
  cars?: CarRoutesOptions;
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
  maxSnapDistance: number;
  recordingsDir: string;
  webRoot?: string;
  logger?: FastifyBaseLogger | boolean;
};

class OffRoadError extends Error {}
/** The taxi is another player's to command. */
class NotYoursError extends Error {}

/** The header in which a page says which player it acts for. */
const PLAYER_HEADER = "x-player";

const CITY_SETTINGS = {
  type: "object",
  additionalProperties: false,
  required: ["map", "timeScale", "speedLimitFactor", "speedLimitFloor", "addedCrossings"],
  properties: {
    map: { type: "string", pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$" },
    timeScale: { type: "number", minimum: 1, maximum: 4 },
    speedLimitFactor: { type: "number", minimum: 0.5, maximum: 3 },
    speedLimitFloor: { type: "number", minimum: 0, maximum: 60 },
    addedCrossings: { enum: ["all", "unsignalled", "none"] },
  },
};

const KMH_PER_MS = 3.6;

/** How far, in metres, a click may be from the object it removes. */
const REMOVAL_REACH = 5;
/** A pedestrian put down this near a crossing's walking line walks across it. */
const CROSSING_REACH = 3;

const point = {
  type: "object",
  required: ["x", "y"],
  properties: { x: { type: "number" }, y: { type: "number" } },
};

export async function buildApp({
  city,
  clock,
  fleet,
  cars,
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
  maxSnapDistance,
  recordingsDir,
  webRoot,
  logger,
}: AppOptions) {
  const app = Fastify(
    typeof logger === "object" ? { loggerInstance: logger } : { logger: logger ?? false },
  );
  await app.register(fastifyWebsocket);

  const outline = <T extends { id: number; left: Point[]; right: Point[] }>(shape: T) => ({
    id: shape.id,
    left: shape.left.map(flatten),
    right: shape.right.map(flatten),
  });
  const roadMap: RoadMap = {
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

  const laneletsById = new Map(lanelets.map((lanelet) => [lanelet.id, lanelet]));

  const lanePoseAt = (click: ClickRequest) => {
    const [nearest] = lanePosesNear(lanelets, click, maxSnapDistance);
    if (!nearest) throw new OffRoadError("no lane near that point");
    return nearest.pose;
  };

  app.setErrorHandler<Error>((error, request, reply) => {
    const status = statusOf(error);
    request.log[status >= 500 ? "error" : "info"]({ err: error }, "request failed");
    reply.status(status).send({ error: error.message } satisfies ErrorResponse);
  });

  app.get("/api/map", () => roadMap);

  app.get<{ Querystring: ClickRequest }>(
    "/api/map/lane-pose",
    { schema: { querystring: point } },
    (request) => lanePoseAt(request.query),
  );

  type TaxiParams = { Params: { id: number } };
  const taxiParams = {
    type: "object",
    required: ["id"],
    properties: { id: { type: "integer" } },
  };

  // No lock, only a guard against commanding somebody else's taxi by mistake: nothing checks who a page says it is.
  app.addHook<TaxiParams>("preHandler", async (request) => {
    if (!request.routeOptions.url?.startsWith("/api/taxis/:id/")) return;
    const owner = round.ownerOf(request.params.id);
    if (owner && Number(request.headers[PLAYER_HEADER]) !== owner.id) {
      throw new NotYoursError(`taxi ${request.params.id} is ${owner.name}'s`);
    }
  });

  const onLaneClick = (action: string, act: (taxi: number, pose: Pose) => Promise<void>) =>
    app.post<TaxiParams & { Body: ClickRequest }>(
      `/api/taxis/:id/${action}`,
      { schema: { params: taxiParams, body: point } },
      async (request) => {
        const pose = lanePoseAt(request.body);
        fleet.car(request.params.id);
        await act(request.params.id, pose);
        request.log.info({ taxi: request.params.id, pose }, action);
        return pose;
      },
    );
  onLaneClick("position", async (taxi, pose) => {
    const car = fleet.car(taxi);
    if (shift.snapshot.running && car.state?.localization === "initialized") {
      throw new NotReadyError("a taxi cannot be moved during a shift");
    }
    await journeys.place(taxi, pose);
  });
  onLaneClick("stops", async (taxi, pose) => journeys.addStop(taxi, pose));
  onLaneClick("waypoints", (taxi, pose) => fleet.car(taxi).addWaypoint(pose));

  const onTaxiCommand = (
    method: "POST" | "DELETE",
    action: string,
    act: (taxi: number) => Promise<void>,
  ) =>
    app.route<TaxiParams>({
      method,
      url: `/api/taxis/:id/${action}`,
      schema: { params: taxiParams },
      handler: async (request, reply) => {
        fleet.car(request.params.id);
        await act(request.params.id);
        request.log.info({ taxi: request.params.id }, `${method} ${action}`);
        reply.status(204);
      },
    });
  app.put<TaxiParams & { Body: { enabled: boolean } }>(
    "/api/taxis/:id/dispatcher",
    {
      schema: {
        params: taxiParams,
        body: {
          type: "object",
          required: ["enabled"],
          properties: { enabled: { type: "boolean" } },
        },
      },
    },
    async (request, reply) => {
      fleet.car(request.params.id);
      dispatcher.setDriving(request.params.id, request.body.enabled);
      request.log.info({ taxi: request.params.id, ...request.body }, "dispatcher");
      reply.status(204);
    },
  );
  onTaxiCommand("POST", "go", async (taxi) => journeys.resume(taxi));
  onTaxiCommand("POST", "stop", (taxi) => journeys.hold(taxi));
  onTaxiCommand("DELETE", "stops/next", (taxi) => journeys.skip(taxi));
  onTaxiCommand("DELETE", "stops/last", async (taxi) => journeys.removeLastStop(taxi));
  onTaxiCommand("DELETE", "route", (taxi) => journeys.clear(taxi));

  const onCommand = (method: "POST" | "DELETE", path: string, act: () => Promise<void>) =>
    app.route({
      method,
      url: path,
      handler: async (request, reply) => {
        await act();
        request.log.info(`${method} ${path}`);
        reply.status(204);
      },
    });
  if (cars) registerCarRoutes(app, cars);
  registerRoundRoutes(app, round, clock.now);
  onCommand("DELETE", "/api/shift", async () => shift.end(clock.now()));

  app.post<{ Body: ClickRequest }>("/api/world/cars", { schema: { body: point } }, (request) => {
    const { z, yaw } = lanePoseAt(request.body);
    return world.place("car", { ...request.body, z, yaw });
  });

  app.post<{ Body: ClickRequest }>(
    "/api/world/pedestrians",
    { schema: { body: point } },
    (request) => {
      const crosswalk = crosswalkNear(crosswalks, request.body, CROSSING_REACH);
      if (!crosswalk) {
        const { z, yaw } = lanePoseAt(request.body);
        return world.place("pedestrian", { ...request.body, z, yaw });
      }
      const [near, far] = walkAcross(crosswalk, KERB_SET_BACK).toSorted(
        (a, b) => distance(a, request.body) - distance(b, request.body),
      );
      return world.walk(near!, far!, clock.now());
    },
  );

  const onSetting = <T>(path: string, key: string, allowed: object, apply: (value: T) => void) =>
    app.put<{ Body: Record<string, T> }>(
      path,
      { schema: { body: { type: "object", required: [key], properties: { [key]: allowed } } } },
      async (request, reply) => {
        apply(request.body[key]!);
        request.log.info(request.body, path);
        reply.status(204);
      },
    );
  onSetting<FootfallLevel>(
    "/api/world/footfall",
    "level",
    { enum: ["none", "some", "many"] },
    (level) => {
      footfall.level = level;
    },
  );
  onSetting<TrafficLevel>(
    "/api/world/traffic",
    "level",
    { enum: ["none", "light", "heavy"] },
    (level) => {
      traffic.level = level;
    },
  );
  onSetting<boolean>("/api/world/signals", "enabled", { type: "boolean" }, (enabled) => {
    signals.enabled = enabled;
  });

  app.delete<{ Querystring: Partial<ClickRequest> }>(
    "/api/world/objects",
    async (request, reply) => {
      const { x, y } = request.query;
      if (x === undefined || y === undefined) world.clear();
      else world.removeNear({ x: Number(x), y: Number(y) }, REMOVAL_REACH);
      reply.status(204);
    },
  );

  app.get("/api/maps", () => city.maps());

  let restarting = false;
  app.put<{ Body: CitySettings }>(
    "/api/city/settings",
    { schema: { body: CITY_SETTINGS } },
    async (request, reply) => {
      if (!city.restartWith) {
        throw new NotReadyError("start with npm start to change the city from the page");
      }
      const map = (await city.maps()).find((other) => other.name === request.body.map);
      if (!map) throw new NotReadyError(`there is no map called ${request.body.map}`);
      if (map.problems.length > 0) {
        throw new NotReadyError(`${map.title} cannot be played on: ${map.problems.join("; ")}`);
      }
      restarting = true;
      broadcast();
      city.restartWith(request.body);
      request.log.info(request.body, "city settings changed, starting again");
      reply.status(202);
    },
  );

  const streams = new Set<{ send(data: string): void }>();
  app.get("/api/stream", { websocket: true }, (socket) => {
    streams.add(socket);
    socket.on("close", () => streams.delete(socket));
  });
  const recorder = new Recorder(recordingsDir, roadMap);
  onCommand("POST", "/api/recording", () => recorder.start(clock.now()));
  onCommand("DELETE", "/api/recording", () => recorder.stop());
  app.get("/api/recordings", () => recorder.list());
  app.get<{ Params: { name: string } }>(
    "/api/recordings/:name",
    {
      schema: {
        params: {
          type: "object",
          properties: { name: { type: "string", pattern: RECORDING_NAME } },
        },
      },
    },
    (request, reply) => {
      const path = recorder.pathOf(request.params.name);
      if (!existsSync(path)) return reply.status(404).send({ error: "no such recording" });
      return reply.type("application/x-ndjson").send(createReadStream(path));
    },
  );

  const broadcast = () => {
    const now = clock.now();
    const message: StreamMessage = {
      city: { settings: city.settings, startedAt: city.startedAt, restarting },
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
    for (const stream of streams) stream.send(text);
  };

  if (webRoot && existsSync(webRoot)) {
    await app.register(fastifyStatic, { root: webRoot });
  }

  return { app, broadcast };
}

function flatten({ x, y }: { x: number; y: number }) {
  return { x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100 };
}

function statusOf(error: Error & { statusCode?: number }) {
  if (error instanceof OffRoadError) return 422;
  if (error instanceof NotYoursError) return 403;
  if (error instanceof UnknownTaxiError || error instanceof UnknownPlayerError) return 404;
  if (error instanceof NotReadyError || error instanceof NotNowError) return 409;
  if (error instanceof CommandError) return 502;
  return error.statusCode ?? 500;
}
