import type { ShiftLevel } from "@steady-taxi/protocol";
import type { FastifyInstance } from "fastify";

type PlayerParams = { Params: { player: number } };
type TaxiParams = { Params: { player: number; taxi: number } };

const id = { type: "integer" };
const playerParams = { type: "object", properties: { player: id } };
const taxiParams = { type: "object", properties: { player: id, taxi: id } };
const body = (name: string, allowed: object) => ({
  type: "object",
  required: [name],
  properties: { [name]: allowed },
});

/** What players do in the lobby, and how the city steers the round. */
export function registerRoundRoutes(app: FastifyInstance) {
  app.post<{ Body: { name: string } }>(
    "/round/players",
    { schema: { body: body("name", { type: "string", minLength: 1, maxLength: 24 }) } },
    async (request, reply) => {
      const player = request.game.round.join(request.body.name.trim() || "Player");
      request.log.info({ player }, "joined");
      return reply.status(201).send(player);
    },
  );

  app.delete<PlayerParams>(
    "/round/players/:player",
    { schema: { params: playerParams } },
    async (request, reply) => {
      request.game.round.leave(request.params.player);
      request.log.info(request.params, "left");
      reply.status(204);
    },
  );

  app.put<PlayerParams & { Body: { ready: boolean } }>(
    "/round/players/:player/ready",
    { schema: { params: playerParams, body: body("ready", { type: "boolean" }) } },
    async (request, reply) => {
      request.game.round.setReady(request.params.player, request.body.ready);
      reply.status(204);
    },
  );

  app.put<TaxiParams>(
    "/round/players/:player/taxis/:taxi",
    { schema: { params: taxiParams } },
    async (request, reply) => {
      request.game.round.take(request.params.player, request.params.taxi);
      reply.status(204);
    },
  );

  app.delete<TaxiParams>(
    "/round/players/:player/taxis/:taxi",
    { schema: { params: taxiParams } },
    async (request, reply) => {
      request.game.round.release(request.params.player, request.params.taxi);
      reply.status(204);
    },
  );

  app.put<{ Body: { level: ShiftLevel } }>(
    "/round/level",
    { schema: { body: body("level", { enum: ["quiet", "busy", "rush"] }) } },
    async (request, reply) => {
      request.game.round.level = request.body.level;
      reply.status(204);
    },
  );

  app.put<{ Body: { enabled: boolean } }>(
    "/round/automatic",
    { schema: { body: body("enabled", { type: "boolean" }) } },
    async (request, reply) => {
      request.game.round.automatic = request.body.enabled;
      request.log.info(request.body, "city runs itself");
      reply.status(204);
    },
  );

  app.post("/round/shift", async (request, reply) => {
    request.game.round.start(request.game.clock.now());
    request.log.info({ level: request.game.round.level }, "shift started by hand");
    reply.status(204);
  });

  app.post("/round/lobby", async (request, reply) => {
    request.game.round.toLobby();
    reply.status(204);
  });
}
