export type Point = { x: number; y: number };

export type Pose = Point & { z: number; yaw: number };

export type Lanelet = {
  id: number;
  left: Point[];
  right: Point[];
  /** Whether the lane crosses a junction. */
  junction: boolean;
  /** Kilometres per hour. */
  speedLimit: number;
};

/** A zebra crossing; left and right are its edges, running the way a pedestrian walks. */
export type Crossing = { id: number; left: Point[]; right: Point[] };

/** A traffic light, known by the line its traffic stops at. */
export type TrafficLight = { id: number; stopLine: Point[] };

/** A line every car stops at, and where the stop sign for it stands. */
export type StopLine = { id: number; line: Point[]; sign: Point };

export type RoadMap = {
  lanelets: Lanelet[];
  crossings: Crossing[];
  trafficLights: TrafficLight[];
  stopLines: StopLine[];
};

export type CarState = {
  pose: Pose | null;
  speed: number | null;
  localization: "unknown" | "uninitialized" | "initializing" | "initialized";
  routing: "unknown" | "unset" | "set" | "arrived" | "changing";
  operationMode: "unknown" | "stop" | "autonomous" | "local" | "remote";
  autonomousAvailable: boolean;
  motion: "unknown" | "stopped" | "starting" | "moving";
  routeLanelets: number[];
  acceleration: number | null;
  indicators: "none" | "left" | "right";
  hazardLights: boolean;
  /** The trajectory the planner intends to follow next, as [x, y] points. */
  path: [number, number][];
  slowingFor: SlowDownReason[];
  remaining: { distance: number; time: number } | null;
  doors: ("open" | "closed" | "opening" | "closing" | "unknown")[];
};

/** Something ahead that the planner is slowing or has stopped for. */
export type SlowDownReason = Point & {
  /** One of the AD API's PlanningBehavior names, such as "crosswalk" or "traffic-signal". */
  behavior: string;
  status: "approaching" | "stopped" | "unknown";
  distance: number;
};

/** Where the taxi has been told to go: through the waypoints in order, then to the goal. */
export type Plan = { goal: Pose; waypoints: Pose[] };

/** What a taxi does after its present destination. */
export type Journey = {
  /** The stops to come, in order. */
  stops: Pose[];
  /** Whether it is held where it is until let go on. */
  held: boolean;
  /** Why it is getting nowhere, when it is not: it stands on its route with nothing in its way, or no way was found to its next stop. */
  trouble: string | null;
};

/** What is left of the journey: metres, and seconds at the lanes' speed limits. */
export type Eta = { distance: number; seconds: number };

/** A passenger's request: be picked up inside one zone and set down inside another. */
export type Ride = {
  id: number;
  pickup: Point;
  dropoff: Point;
  status: "waiting" | "riding";
  /** The taxi carrying the passenger, once aboard. */
  taxi: number | null;
  /** Milliseconds since the epoch. A waiting passenger gives up at expiresAt. */
  requestedAt: number;
  expiresAt: number;
  fare: number;
  /** In a hurry: gives up sooner and pays more. */
  hurried: boolean;
  /**
   * The way, in radians, the taxi must face to set the passenger down on their side of
   * the road; null when either side will do.
   */
  dropoffHeading: number | null;
};

/** How demanding a shift is: its passengers, and the traffic and pedestrians that come with it. */
export type ShiftLevel = "quiet" | "busy" | "rush";

export type Takings = { earnings: number; delivered: number };

export type ShiftState = {
  running: boolean;
  level: ShiftLevel;
  /** When the running shift ends, in milliseconds since the epoch. */
  endsAt: number | null;
  /** Metres from a zone's centre within which the taxi may stop to serve it. */
  zoneRadius: number;
  /** The taxis a passenger is getting in or out of, whose doors should be open. */
  boarding: number[];
  rides: Ride[];
  earnings: number;
  delivered: number;
  missed: number;
  /** What each taxi has brought in, by the taxi's id. */
  takings: Record<number, Takings>;
  /** Earnings less what missed passengers cost. */
  score: number;
  /** The best score of a finished shift at this level since the server started. */
  best: number | null;
  /** The latest thing that happened, for the page to announce. */
  lastEvent: { at: number; text: string } | null;
};

/** Something else on the road, which the taxi perceives: metres, radians, metres per second. */
export type WorldObject = Pose & {
  id: number;
  kind: "car" | "pedestrian";
  /** Put there by hand or sent walking, as opposed to traffic that comes and goes by itself. */
  placed: boolean;
  speed: number;
  length: number;
  width: number;
  height: number;
};

/** One taxi of the fleet, as the page sees it. */
export type Taxi = {
  id: number;
  car: CarState | null;
  plan: Plan | null;
  journey: Journey;
  eta: Eta | null;
  /** Whether the dispatcher drives this taxi through a shift. */
  dispatched: boolean;
};

/**
 * The game's clock: its time in milliseconds since the epoch, which every other time in a
 * message is on, and how many times faster than a real clock it runs.
 */
export type GameTime = { now: number; scale: number };

/** Somebody playing: they drive the taxis they have taken. */
export type Player = {
  id: number;
  name: string;
  /** A CSS colour their taxis are marked with. */
  color: string;
  taxis: number[];
  /** Whether they have said they are ready for the shift to start. */
  ready: boolean;
};

export type PlayerResult = { name: string; color: string } & Takings;

/**
 * A round of the game, which the city runs: players gather and place their taxis in the
 * lobby, a countdown leads into the shift, and the results stand until the next lobby.
 */
export type RoundState = {
  phase: "lobby" | "countdown" | "shift" | "results";
  players: Player[];
  /** The level the next shift will be played at. */
  level: ShiftLevel;
  /** Whether the city moves from phase to phase by itself. */
  automatic: boolean;
  /** When the countdown or the showing of results ends, on the game's clock; null when neither is running out. */
  phaseEndsAt: number | null;
  /** How the last shift went for each player, best first, with the taxis nobody had taken last. */
  results: PlayerResult[];
};

/** A map in the library, by the name of its directory. */
export type MapInfo = {
  name: string;
  title: string;
  /** Whether its files are there yet; a built-in one is drawn or fetched when first chosen. */
  present: boolean;
  /** What it holds, once it is there and could be read. */
  summary?: {
    lanes: number;
    junctionLanes: number;
    kerbsideLanes: number;
    trafficLights: number;
    crossings: number;
  };
  /** Whatever stands in the way of playing on it. */
  problems: string[];
};

/** Where everything about one game is reached on the server. */
export const gamePath = (game: string) => `/api/games/${game}`;

/** A game as somebody with its id sees it before entering. */
export type GameInfo = { id: string; name: string };

/** What a new game is asked for with; settings left out are the server's usual ones. */
export type NewGame = { name: string; settings?: CitySettings };

/** What a game's city is started with. Changing any of it starts the city and the cars again. */
export type CitySettings = {
  /** The name of the map in the library. */
  map: string;
  /** How many times faster than real time everything runs. */
  timeScale: number;
  /** What the map's speed limits are multiplied by, and the lowest, in km/h, any lane is left with. */
  speedLimitFactor: number;
  speedLimitFloor: number;
  /** Which junctions get a zebra crossing the map does not have. */
  addedCrossings: "all" | "unsignalled" | "none";
};

export type CityState = {
  /** The name of the game the city is of. */
  name: string;
  settings: CitySettings;
  /** When the city started, in real milliseconds since the epoch; the map may differ after each start. */
  startedAt: number;
  /** Whether the city and its cars are about to start again with changed settings. */
  restarting: boolean;
};

export type StreamMessage = {
  city: CityState;
  clock: GameTime;
  taxis: Taxi[];
  round: RoundState;
  shift: ShiftState;
  objects: WorldObject[];
  footfall: FootfallLevel;
  /** What each traffic light shows; empty while the lights are switched off. */
  signals: SignalState[];
  traffic: TrafficLevel;
  /** The name of the recording being made, if one is. */
  recording: string | null;
};

/**
 * A recording is a text file of JSON lines: first the map, then frames in order.
 * It holds everything a page needs to play the session back without a server.
 */
export type RecordingHeader = {
  map: RoadMap;
  /** When the recording began, in milliseconds since the epoch. */
  startedAt: number;
};
export type RecordingFrame = StreamMessage & {
  /** Milliseconds since the recording began. */
  t: number;
};

/** How many other cars drive around the map. */
export type TrafficLevel = "none" | "light" | "heavy";

export type SignalColor = "red" | "amber" | "green";

export type SignalState = { id: number; color: SignalColor };

/** How many pedestrians cross at the map's crossings of their own accord. */
export type FootfallLevel = "none" | "some" | "many";

export type ClickRequest = Point;

export type ErrorResponse = { error: string };
export * from "./carLink.ts";
