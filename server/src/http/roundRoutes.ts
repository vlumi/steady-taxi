import type { ShiftLevel } from "@steady-taxi/protocol";
import type { FastifyInstance } from "fastify";
import type { Round } from "../game/round.ts";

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
export function registerRoundRoutes(app: FastifyInstance, round: Round, now: () => number) {
  app.post<{ Body: { name: string } }>(
    "/api/round/players",
    { schema: { body: body("name", { type: "string", minLength: 1, maxLength: 24 }) } },
    async (request, reply) => {
      const player = round.join(request.body.name.trim() || "Player");
      request.log.info({ player }, "joined");
      return reply.status(201).send(player);
    },
  );

  app.delete<PlayerParams>(
    "/api/round/players/:player",
    { schema: { params: playerParams } },
    async (request, reply) => {
      round.leave(request.params.player);
      request.log.info(request.params, "left");
      reply.status(204);
    },
  );

  app.put<PlayerParams & { Body: { ready: boolean } }>(
    "/api/round/players/:player/ready",
    { schema: { params: playerParams, body: body("ready", { type: "boolean" }) } },
    async (request, reply) => {
      round.setReady(request.params.player, request.body.ready);
      reply.status(204);
    },
  );

  app.put<TaxiParams>(
    "/api/round/players/:player/taxis/:taxi",
    { schema: { params: taxiParams } },
    async (request, reply) => {
      round.take(request.params.player, request.params.taxi);
      reply.status(204);
    },
  );

  app.delete<TaxiParams>(
    "/api/round/players/:player/taxis/:taxi",
    { schema: { params: taxiParams } },
    async (request, reply) => {
      round.release(request.params.player, request.params.taxi);
      reply.status(204);
    },
  );

  app.put<{ Body: { level: ShiftLevel } }>(
    "/api/round/level",
    { schema: { body: body("level", { enum: ["quiet", "busy", "rush"] }) } },
    async (request, reply) => {
      round.level = request.body.level;
      reply.status(204);
    },
  );

  app.put<{ Body: { enabled: boolean } }>(
    "/api/round/automatic",
    { schema: { body: body("enabled", { type: "boolean" }) } },
    async (request, reply) => {
      round.automatic = request.body.enabled;
      request.log.info(request.body, "city runs itself");
      reply.status(204);
    },
  );

  app.post("/api/round/shift", async (request, reply) => {
    round.start(now());
    request.log.info({ level: round.level }, "shift started by hand");
    reply.status(204);
  });

  app.post("/api/round/lobby", async (_request, reply) => {
    round.toLobby();
    reply.status(204);
  });
}
