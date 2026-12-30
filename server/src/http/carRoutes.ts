import { CAR_LINK_PATH, CAR_MAP_FILES, CAR_MAP_PATH } from "@steady-taxi/protocol";
import type { FastifyInstance } from "fastify";
import type { CarLinks, LinkSocket } from "../car/carLinks.ts";

export type CarRoutesOptions = {
  links: CarLinks;
  /** The files of the map as the cars are to load it, by name. */
  mapFiles: Map<string, string | Buffer>;
};

/** Where cars link themselves to the city, and fetch the map they are to drive on. */
export function registerCarRoutes(app: FastifyInstance, { links, mapFiles }: CarRoutesOptions) {
  app.get(CAR_LINK_PATH, { websocket: true }, (socket) => links.accept(socket as LinkSocket));

  app.get<{ Params: { file: string } }>(
    `${CAR_MAP_PATH}/:file`,
    { schema: { params: { type: "object", properties: { file: { enum: CAR_MAP_FILES } } } } },
    (request, reply) => {
      const file = mapFiles.get(request.params.file);
      if (file === undefined) return reply.status(404).send({ error: "the map has no such file" });
      return reply.type("application/octet-stream").send(file);
    },
  );
}
