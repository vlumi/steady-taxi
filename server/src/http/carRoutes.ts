import { CAR_MAP_FILES } from "@steady-taxi/protocol";
import type { FastifyInstance } from "fastify";
import { NotReadyError } from "../car/car.ts";
import type { LinkSocket } from "../car/carLinks.ts";

/** Where cars link themselves to a game's city, and fetch the map they are to drive on. */
export function registerCarRoutes(app: FastifyInstance) {
  app.get("/cars", { websocket: true }, (socket, request) => {
    const { cars } = request.game;
    if (cars) cars.links.accept(socket as LinkSocket);
    else socket.close();
  });

  app.get<{ Params: { file: string } }>(
    "/car/map/:file",
    { schema: { params: { type: "object", properties: { file: { enum: CAR_MAP_FILES } } } } },
    (request, reply) => {
      const { cars } = request.game;
      if (!cars) throw new NotReadyError("this game takes no cars");
      const file = cars.mapFiles.get(request.params.file);
      if (file === undefined) return reply.status(404).send({ error: "the map has no such file" });
      return reply.type("application/octet-stream").send(file);
    },
  );
}
