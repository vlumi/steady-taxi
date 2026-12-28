import { existsSync } from "node:fs";
import fastifyStatic from "@fastify/static";
import fastifyWebsocket from "@fastify/websocket";
import type {
  ClickRequest,
  ErrorResponse,
  Pose,
  RoadMap,
  StreamMessage,
  WorldObject,
} from "@steady-taxi/protocol";
import Fastify, { type FastifyBaseLogger } from "fastify";
import { CommandError } from "../car/bridge.ts";
import { Car, NotReadyError } from "../car/car.ts";
import { estimateArrival } from "../car/eta.ts";
import type { Shift } from "../game/shift.ts";
import type { RoadLanelet } from "../map/lanelet2.ts";
import { lanePosesNear } from "../map/snap.ts";
import type { World } from "../world/world.ts";

export type AppOptions = {
  car: Car;
  shift: Shift;
  world: World;
  lanelets: RoadLanelet[];
  maxSnapDistance: number;
  webRoot?: string;
  logger?: FastifyBaseLogger | boolean;
};

class OffRoadError extends Error {}

/** How far, in metres, a click may be from the object it removes. */
const REMOVAL_REACH = 5;

const point = {
  type: "object",
  required: ["x", "y"],
  properties: { x: { type: "number" }, y: { type: "number" } },
};

export async function buildApp({
  car,
  shift,
  world,
  lanelets,
  maxSnapDistance,
  webRoot,
  logger,
}: AppOptions) {
  const app = Fastify(
    typeof logger === "object" ? { loggerInstance: logger } : { logger: logger ?? false },
  );
  await app.register(fastifyWebsocket);

  const roadMap: RoadMap = {
    lanelets: lanelets.map(({ id, left, right }) => ({
      id,
      left: left.map(flatten),
      right: right.map(flatten),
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

  const onWorldClick = (path: string, kind: WorldObject["kind"]) =>
    app.post<{ Body: ClickRequest }>(path, { schema: { body: point } }, (request) => {
      const { z, yaw } = lanePoseAt(request.body);
      const object = world.place(kind, { ...request.body, z, yaw });
      request.log.info({ object }, path);
      return object;
    });
  onWorldClick("/api/world/cars", "car");
  onWorldClick("/api/world/pedestrians", "pedestrian");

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
  const broadcast = () => {
    const message = JSON.stringify({
      car: car.state,
      plan: car.plan,
      eta: car.state && estimateArrival(car.state, laneletsById),
      shift: shift.snapshot,
      objects: world.objects,
    } satisfies StreamMessage);
    for (const stream of streams) stream.send(message);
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
