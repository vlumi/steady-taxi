import { createReadStream, existsSync } from "node:fs";
import fastifyStatic from "@fastify/static";
import fastifyWebsocket from "@fastify/websocket";
import type {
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
import { Car, NotReadyError } from "../car/car.ts";
import { estimateArrival } from "../car/eta.ts";
import type { Shift } from "../game/shift.ts";
import { crosswalkNear, walkAcross, type Crosswalk } from "../map/crosswalks.ts";
import { distance } from "../map/geometry.ts";
import type { RoadLanelet } from "../map/lanelet2.ts";
import { lanePosesNear } from "../map/snap.ts";
import type { TrafficLight } from "../map/trafficLights.ts";
import { KERB_SET_BACK, type Footfall } from "../world/footfall.ts";
import type { Signals } from "../world/signals.ts";
import type { Traffic } from "../world/traffic.ts";
import type { World } from "../world/world.ts";
import { Recorder, RECORDING_NAME } from "../recording/recorder.ts";

export type AppOptions = {
  car: Car;
  shift: Shift;
  world: World;
  footfall: Footfall;
  signals: Signals;
  traffic: Traffic;
  lanelets: RoadLanelet[];
  crosswalks: Crosswalk[];
  trafficLights: TrafficLight[];
  maxSnapDistance: number;
  recordingsDir: string;
  webRoot?: string;
  logger?: FastifyBaseLogger | boolean;
};

class OffRoadError extends Error {}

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
  car,
  shift,
  world,
  footfall,
  signals,
  traffic,
  lanelets,
  crosswalks,
  trafficLights,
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
    lanelets: lanelets.map(outline),
    crossings: crosswalks.map(outline),
    trafficLights: trafficLights.map(({ id, lamp, stopLine }) => ({
      id,
      lamp: flatten(lamp),
      stopLine: stopLine.map(flatten),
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

  const onLaneClick = (path: string, act: (pose: Pose) => Promise<void>) =>
    app.post<{ Body: ClickRequest }>(path, { schema: { body: point } }, async (request) => {
      const pose = lanePoseAt(request.body);
      await act(pose);
      request.log.info({ pose }, path);
      return pose;
    });
  onLaneClick("/api/car/position", (pose) => car.place(pose));
  onLaneClick("/api/car/destination", (pose) => car.setDestination(pose));
  onLaneClick("/api/car/waypoints", (pose) => car.addWaypoint(pose));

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
  onCommand("POST", "/api/car/go", () => car.go());
  onCommand("POST", "/api/car/stop", () => car.stop());
  onCommand("DELETE", "/api/car/route", () => car.clearRoute());
  onCommand("POST", "/api/shift", async () => shift.start(Date.now()));
  onCommand("DELETE", "/api/shift", async () => shift.end(Date.now()));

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
      return world.walk(near!, far!, Date.now());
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

  const streams = new Set<{ send(data: string): void }>();
  app.get("/api/stream", { websocket: true }, (socket) => {
    streams.add(socket);
    socket.on("close", () => streams.delete(socket));
  });
  const recorder = new Recorder(recordingsDir, roadMap);
  onCommand("POST", "/api/recording", () => recorder.start(Date.now()));
  onCommand("DELETE", "/api/recording", async () => recorder.stop());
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
    const now = Date.now();
    const message: StreamMessage = {
      car: car.state,
      plan: car.plan,
      eta: car.state && estimateArrival(car.state, laneletsById),
      shift: shift.snapshot,
      objects: [...world.objects, ...traffic.objects],
      footfall: footfall.level,
      signals: signals.at(now),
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
  if (error instanceof NotReadyError) return 409;
  if (error instanceof CommandError) return 502;
  return error.statusCode ?? 500;
}
