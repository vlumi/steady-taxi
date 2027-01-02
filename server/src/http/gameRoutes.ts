import { createReadStream, existsSync } from "node:fs";
import type {
  CitySettings,
  ClickRequest,
  FootfallLevel,
  GameInfo,
  MapInfo,
  Pose,
  TrafficLevel,
} from "@steady-taxi/protocol";
import type { FastifyInstance } from "fastify";
import { NotReadyError } from "../car/car.ts";
import type { Game } from "../games/game.ts";
import type { Games } from "../games/games.ts";
import { crosswalkNear, walkAcross } from "../map/crosswalks.ts";
import { distance } from "../map/geometry.ts";
import { RECORDING_NAME } from "../recording/recorder.ts";
import { KERB_SET_BACK } from "../world/footfall.ts";
import { registerCarRoutes } from "./carRoutes.ts";
import { registerRoundRoutes } from "./roundRoutes.ts";

declare module "fastify" {
  interface FastifyRequest {
    /** The game the request is about, on every route under a game's path. */
    game: Game;
  }
}

/** The taxi is another player's to command. */
export class NotYoursError extends Error {}

/** The header in which a page says which player it acts for. */
const PLAYER_HEADER = "x-player";

export const CITY_SETTINGS = {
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

/** How far, in metres, a click may be from the object it removes. */
const REMOVAL_REACH = 5;
/** A pedestrian put down this near a crossing's walking line walks across it. */
const CROSSING_REACH = 3;

const point = {
  type: "object",
  required: ["x", "y"],
  properties: { x: { type: "number" }, y: { type: "number" } },
};

export type GameRoutesOptions = {
  games: Games;
  /** Throws unless a game's city could be started on the map of that name. */
  playableMap: (name: string) => Promise<MapInfo>;
};

/** Everything about one game; registered under the path of a game, whose id is the `game` parameter. */
export function registerGameRoutes(
  app: FastifyInstance,
  { games, playableMap }: GameRoutesOptions,
) {
  app.addHook<{ Params: { game: string } }>("onRequest", async (request) => {
    request.game = await games.open(request.params.game);
  });

  app.get("/", (request): GameInfo => ({ id: request.game.id, name: request.game.name }));

  app.get("/map", (request) => request.game.roadMap);

  app.get<{ Querystring: ClickRequest }>(
    "/map/lane-pose",
    { schema: { querystring: point } },
    (request) => request.game.lanePoseAt(request.query),
  );

  app.get("/stream", { websocket: true }, (socket, request) => {
    request.game.watch(socket);
    request.game.broadcast();
  });

  app.put<{ Body: CitySettings }>(
    "/city/settings",
    { schema: { body: CITY_SETTINGS } },
    async (request, reply) => {
      await playableMap(request.body.map);
      await games.change(request.game.id, request.body);
      request.log.info(request.body, "city settings changed, starting again");
      reply.status(202);
    },
  );

  type TaxiParams = { Params: { id: number } };
  const taxiParams = {
    type: "object",
    required: ["id"],
    properties: { id: { type: "integer" } },
  };

  // No lock, only a guard against commanding somebody else's taxi by mistake: nothing checks who a page says it is.
  app.addHook<TaxiParams>("preHandler", async (request) => {
    if (!request.routeOptions.url?.includes("/taxis/:id/")) return;
    const owner = request.game.round.ownerOf(request.params.id);
    if (owner && Number(request.headers[PLAYER_HEADER]) !== owner.id) {
      throw new NotYoursError(`taxi ${request.params.id} is ${owner.name}'s`);
    }
  });

  const onLaneClick = (
    action: string,
    act: (game: Game, taxi: number, pose: Pose) => Promise<void>,
  ) =>
    app.post<TaxiParams & { Body: ClickRequest }>(
      `/taxis/:id/${action}`,
      { schema: { params: taxiParams, body: point } },
      async (request) => {
        const pose = request.game.lanePoseAt(request.body);
        request.game.fleet.car(request.params.id);
        await act(request.game, request.params.id, pose);
        request.log.info({ taxi: request.params.id, pose }, action);
        return pose;
      },
    );
  onLaneClick("position", async ({ fleet, shift, journeys }, taxi, pose) => {
    const car = fleet.car(taxi);
    if (shift.snapshot.running && car.state?.localization === "initialized") {
      throw new NotReadyError("a taxi cannot be moved during a shift");
    }
    await journeys.place(taxi, pose);
  });
  onLaneClick("stops", async ({ journeys }, taxi, pose) => journeys.addStop(taxi, pose));
  onLaneClick("waypoints", ({ fleet }, taxi, pose) => fleet.car(taxi).addWaypoint(pose));

  const onTaxiCommand = (
    method: "POST" | "DELETE",
    action: string,
    act: (game: Game, taxi: number) => Promise<void>,
  ) =>
    app.route<TaxiParams>({
      method,
      url: `/taxis/:id/${action}`,
      schema: { params: taxiParams },
      handler: async (request, reply) => {
        request.game.fleet.car(request.params.id);
        await act(request.game, request.params.id);
        request.log.info({ taxi: request.params.id }, `${method} ${action}`);
        reply.status(204);
      },
    });
  app.put<TaxiParams & { Body: { enabled: boolean } }>(
    "/taxis/:id/dispatcher",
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
      request.game.fleet.car(request.params.id);
      request.game.dispatcher.setDriving(request.params.id, request.body.enabled);
      request.log.info({ taxi: request.params.id, ...request.body }, "dispatcher");
      reply.status(204);
    },
  );
  onTaxiCommand("POST", "go", async ({ journeys }, taxi) => journeys.resume(taxi));
  onTaxiCommand("POST", "stop", ({ journeys }, taxi) => journeys.hold(taxi));
  onTaxiCommand("DELETE", "stops/next", ({ journeys }, taxi) => journeys.skip(taxi));
  onTaxiCommand("DELETE", "stops/last", async ({ journeys }, taxi) =>
    journeys.removeLastStop(taxi),
  );
  onTaxiCommand("DELETE", "route", ({ journeys }, taxi) => journeys.clear(taxi));

  const onCommand = (method: "POST" | "DELETE", path: string, act: (game: Game) => Promise<void>) =>
    app.route({
      method,
      url: path,
      handler: async (request, reply) => {
        await act(request.game);
        request.log.info(`${method} ${path}`);
        reply.status(204);
      },
    });
  registerCarRoutes(app);
  registerRoundRoutes(app);
  onCommand("DELETE", "/shift", async ({ shift, clock }) => shift.end(clock.now()));

  app.post<{ Body: ClickRequest }>("/world/cars", { schema: { body: point } }, (request) => {
    const { z, yaw } = request.game.lanePoseAt(request.body);
    return request.game.world.place("car", { ...request.body, z, yaw });
  });

  app.post<{ Body: ClickRequest }>("/world/pedestrians", { schema: { body: point } }, (request) => {
    const { crosswalks, world, clock, lanePoseAt } = request.game;
    const crosswalk = crosswalkNear(crosswalks, request.body, CROSSING_REACH);
    if (!crosswalk) {
      const { z, yaw } = lanePoseAt(request.body);
      return world.place("pedestrian", { ...request.body, z, yaw });
    }
    const [near, far] = walkAcross(crosswalk, KERB_SET_BACK).toSorted(
      (a, b) => distance(a, request.body) - distance(b, request.body),
    );
    return world.walk(near!, far!, clock.now());
  });

  const onSetting = <T>(
    path: string,
    key: string,
    allowed: object,
    apply: (game: Game, value: T) => void,
  ) =>
    app.put<{ Body: Record<string, T> }>(
      path,
      { schema: { body: { type: "object", required: [key], properties: { [key]: allowed } } } },
      async (request, reply) => {
        apply(request.game, request.body[key]!);
        request.log.info(request.body, path);
        reply.status(204);
      },
    );
  onSetting<FootfallLevel>(
    "/world/footfall",
    "level",
    { enum: ["none", "some", "many"] },
    ({ footfall }, level) => {
      footfall.level = level;
    },
  );
  onSetting<TrafficLevel>(
    "/world/traffic",
    "level",
    { enum: ["none", "light", "heavy"] },
    ({ traffic }, level) => {
      traffic.level = level;
    },
  );
  onSetting<boolean>("/world/signals", "enabled", { type: "boolean" }, ({ signals }, enabled) => {
    signals.enabled = enabled;
  });

  app.delete<{ Querystring: Partial<ClickRequest> }>("/world/objects", async (request, reply) => {
    const { x, y } = request.query;
    const { world } = request.game;
    if (x === undefined || y === undefined) world.clear();
    else world.removeNear({ x: Number(x), y: Number(y) }, REMOVAL_REACH);
    reply.status(204);
  });

  onCommand("POST", "/recording", ({ recorder, clock }) => recorder.start(clock.now()));
  onCommand("DELETE", "/recording", ({ recorder }) => recorder.stop());
  app.get("/recordings", (request) => request.game.recorder.list());
  app.get<{ Params: { name: string } }>(
    "/recordings/:name",
    {
      schema: {
        params: {
          type: "object",
          properties: { name: { type: "string", pattern: RECORDING_NAME } },
        },
      },
    },
    (request, reply) => {
      const path = request.game.recorder.pathOf(request.params.name);
      if (!existsSync(path)) return reply.status(404).send({ error: "no such recording" });
      return reply.type("application/x-ndjson").send(createReadStream(path));
    },
  );
}
