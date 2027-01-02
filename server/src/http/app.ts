import { existsSync } from "node:fs";
import fastifyStatic from "@fastify/static";
import fastifyWebsocket from "@fastify/websocket";
import { gamePath, type ErrorResponse, type MapInfo, type NewGame } from "@steady-taxi/protocol";
import Fastify, { type FastifyBaseLogger } from "fastify";
import { CommandError } from "../car/bridge.ts";
import { NotReadyError } from "../car/car.ts";
import { UnknownTaxiError } from "../car/fleet.ts";
import { NotNowError, UnknownPlayerError } from "../game/round.ts";
import { OffRoadError } from "../games/game.ts";
import { UnknownGameError, type Games } from "../games/games.ts";
import { CITY_SETTINGS, NotYoursError, registerGameRoutes } from "./gameRoutes.ts";

export type AppOptions = {
  games: Games;
  /** The maps a game's city could be started on. */
  maps: () => Promise<MapInfo[]>;
  webRoot?: string;
  logger?: FastifyBaseLogger | boolean;
};

const NEW_GAME = {
  type: "object",
  additionalProperties: false,
  required: ["name"],
  properties: {
    name: { type: "string", minLength: 1, maxLength: 40 },
    settings: CITY_SETTINGS,
  },
};

/** The server: where games are made, everything about each game under its own path, and the pages. */
export async function buildApp({ games, maps, webRoot, logger }: AppOptions) {
  const app = Fastify(
    typeof logger === "object" ? { loggerInstance: logger } : { logger: logger ?? false },
  );
  await app.register(fastifyWebsocket);

  app.setErrorHandler<Error>((error, request, reply) => {
    const status = statusOf(error);
    request.log[status >= 500 ? "error" : "info"]({ err: error }, "request failed");
    reply.status(status).send({ error: error.message } satisfies ErrorResponse);
  });

  const playableMap = async (name: string) => {
    const map = (await maps()).find((other) => other.name === name);
    if (!map) throw new NotReadyError(`there is no map called ${name}`);
    if (map.problems.length > 0) {
      throw new NotReadyError(`${map.title} cannot be played on: ${map.problems.join("; ")}`);
    }
    return map;
  };

  app.get("/api/maps", () => maps());

  app.post<{ Body: NewGame }>(
    "/api/games",
    { schema: { body: NEW_GAME } },
    async (request, reply) => {
      if (request.body.settings) await playableMap(request.body.settings.map);
      const game = await games.create({
        ...request.body,
        name: request.body.name.trim() || "Game",
      });
      request.log.info({ game }, "game made");
      return reply.status(201).send(game);
    },
  );

  await app.register(
    async (scoped) => {
      scoped.decorateRequest("game");
      registerGameRoutes(scoped, { games, playableMap });
    },
    { prefix: gamePath(":game") },
  );

  if (webRoot && existsSync(webRoot)) {
    await app.register(fastifyStatic, { root: webRoot });
  }

  return app;
}

function statusOf(error: Error & { statusCode?: number }) {
  if (error instanceof OffRoadError) return 422;
  if (error instanceof NotYoursError) return 403;
  if (
    error instanceof UnknownGameError ||
    error instanceof UnknownTaxiError ||
    error instanceof UnknownPlayerError
  ) {
    return 404;
  }
  if (error instanceof NotReadyError || error instanceof NotNowError) return 409;
  if (error instanceof CommandError) return 502;
  return error.statusCode ?? 500;
}
