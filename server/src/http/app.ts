import { existsSync } from "node:fs";
import fastifyStatic from "@fastify/static";
import fastifyWebsocket from "@fastify/websocket";
import type { ClickRequest, ErrorResponse, RoadMap, StreamMessage } from "@steady-taxi/protocol";
import Fastify, { type FastifyBaseLogger } from "fastify";
import { CommandError } from "../car/bridge.ts";
import { Car, NotReadyError } from "../car/car.ts";
import type { RoadLanelet } from "../map/lanelet2.ts";
import { lanePosesNear } from "../map/snap.ts";

export type AppOptions = {
  car: Car;
  lanelets: RoadLanelet[];
  maxSnapDistance: number;
  webRoot?: string;
  logger?: FastifyBaseLogger | boolean;
};

class OffRoadError extends Error {}

const clickSchema = {
  body: {
    type: "object",
    required: ["x", "y"],
    properties: { x: { type: "number" }, y: { type: "number" } },
  },
};

export async function buildApp({ car, lanelets, maxSnapDistance, webRoot, logger }: AppOptions) {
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

  const lanePosesAt = (click: ClickRequest) => {
    const [nearest, ...others] = lanePosesNear(lanelets, click, maxSnapDistance);
    if (!nearest) throw new OffRoadError("no lane near that point");
    return [nearest.pose, ...others.map((lanePose) => lanePose.pose)] as const;
  };

  app.setErrorHandler<Error>((error, request, reply) => {
    const status = statusOf(error);
    request.log[status >= 500 ? "error" : "info"]({ err: error }, "request failed");
    reply.status(status).send({ error: error.message } satisfies ErrorResponse);
  });

  app.get("/api/map", () => roadMap);

  app.post<{ Body: ClickRequest }>(
    "/api/car/position",
    { schema: clickSchema },
    async (request) => {
      const [pose] = lanePosesAt(request.body);
      await car.place(pose);
      request.log.info({ pose }, "car placed");
      return pose;
    },
  );

  app.post<{ Body: ClickRequest }>(
    "/api/car/destination",
    { schema: clickSchema },
    async (request) => {
      const goal = await car.driveToFirstAccepted(lanePosesAt(request.body));
      request.log.info({ goal }, "car sent");
      return goal;
    },
  );

  const streams = new Set<{ send(data: string): void }>();
  app.get("/api/stream", { websocket: true }, (socket) => {
    streams.add(socket);
    socket.on("close", () => streams.delete(socket));
  });
  const broadcast = () => {
    const message = JSON.stringify({ car: car.state, goal: car.goal } satisfies StreamMessage);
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
