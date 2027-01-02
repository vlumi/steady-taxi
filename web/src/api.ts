import { gamePath } from "@steady-taxi/protocol";
import type {
  CitySettings,
  ErrorResponse,
  FootfallLevel,
  GameInfo,
  MapInfo,
  NewGame,
  Player,
  Point,
  Pose,
  RoadMap,
  ShiftLevel,
  ShiftState,
  StreamMessage,
  TrafficLevel,
} from "@steady-taxi/protocol";
import { useEffect, useState } from "react";

/** The id of the game this page is of, from its address; none on the page where games are made. */
export const gameId = new URLSearchParams(location.search).get("game");
/** The address of this game's page, or of its city's page. */
export const gameLink = (page: "taxi" | "city" = "taxi") =>
  `${location.origin}${location.pathname}?game=${gameId}${page === "city" ? "&city" : ""}`;
const GAME = gamePath(gameId ?? "");

export async function createGame(game: NewGame): Promise<GameInfo> {
  const response = await fetch("/api/games", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(game),
  });
  if (!response.ok) throw new Error(((await response.json()) as ErrorResponse).error);
  return response.json();
}

/** What a game is called, or null if the server has no game of that id. */
export async function fetchGame(id: string): Promise<GameInfo | null> {
  const response = await fetch(gamePath(id));
  if (response.status === 404 || response.status === 400) return null;
  if (!response.ok) throw new Error(((await response.json()) as ErrorResponse).error);
  return response.json();
}

async function fetchRoadMap(): Promise<RoadMap> {
  const response = await fetch(`${GAME}/map`);
  if (!response.ok) throw new Error(`map: ${response.status}`);
  return response.json();
}

/** The city's map, read again whenever the city has started anew, since it may have changed. */
export function useRoadMap(cityStartedAt: number): RoadMap | null {
  const [roadMap, setRoadMap] = useState<RoadMap | null>(null);

  useEffect(() => {
    if (cityStartedAt !== NOT_STARTED) fetchRoadMap().then(setRoadMap, () => setRoadMap(null));
  }, [cityStartedAt]);

  return roadMap;
}

export const placeCar = (point: Point, taxi: number) =>
  postClick(`${GAME}/taxis/${taxi}/position`, point);
export const addStop = (point: Point, taxi: number) =>
  postClick(`${GAME}/taxis/${taxi}/stops`, point);
export const skipStop = (taxi: number) => command("DELETE", `${GAME}/taxis/${taxi}/stops/next`);
export const removeLastStop = (taxi: number) =>
  command("DELETE", `${GAME}/taxis/${taxi}/stops/last`);
export const addWaypoint = (point: Point, taxi: number) =>
  postClick(`${GAME}/taxis/${taxi}/waypoints`, point);

export const placeObstacle = (point: Point) => postClick(`${GAME}/world/cars`, point);
export const placePedestrian = (point: Point) => postClick(`${GAME}/world/pedestrians`, point);
export const removeObject = (point: Point) =>
  command("DELETE", `${GAME}/world/objects?x=${point.x}&y=${point.y}`);
export const setFootfall = (level: FootfallLevel) =>
  putSetting(`${GAME}/world/footfall`, { level });
export const setTraffic = (level: TrafficLevel) => putSetting(`${GAME}/world/traffic`, { level });
export const setSignalsEnabled = (enabled: boolean) =>
  putSetting(`${GAME}/world/signals`, { enabled });
export async function fetchMaps(): Promise<MapInfo[]> {
  const response = await fetch("/api/maps");
  if (!response.ok) throw new Error(`maps: ${response.status}`);
  return response.json();
}

export const setCitySettings = (settings: CitySettings) =>
  putSetting(`${GAME}/city/settings`, settings);
export const clearObjects = () => command("DELETE", `${GAME}/world/objects`);

export const resume = (taxi: number) => command("POST", `${GAME}/taxis/${taxi}/go`);
export const hold = (taxi: number) => command("POST", `${GAME}/taxis/${taxi}/stop`);
export const setDispatched = (taxi: number, enabled: boolean) =>
  putSetting(`${GAME}/taxis/${taxi}/dispatcher`, { enabled });
export const clearRoute = (taxi: number) => command("DELETE", `${GAME}/taxis/${taxi}/route`);
export const startShift = () => command("POST", `${GAME}/round/shift`);
export const openLobby = () => command("POST", `${GAME}/round/lobby`);
export const setRoundLevel = (level: ShiftLevel) => putSetting(`${GAME}/round/level`, { level });
export const setRoundAutomatic = (enabled: boolean) =>
  putSetting(`${GAME}/round/automatic`, { enabled });
export const leaveRound = (player: number) => command("DELETE", `${GAME}/round/players/${player}`);
export const setReady = (player: number, ready: boolean) =>
  putSetting(`${GAME}/round/players/${player}/ready`, { ready });
export const takeTaxi = (player: number, taxi: number) =>
  command("PUT", `${GAME}/round/players/${player}/taxis/${taxi}`);
export const releaseTaxi = (player: number, taxi: number) =>
  command("DELETE", `${GAME}/round/players/${player}/taxis/${taxi}`);

export async function joinRound(name: string): Promise<Player> {
  const response = await fetch(`${GAME}/round/players`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name }),
  });
  if (!response.ok) throw new Error(((await response.json()) as ErrorResponse).error);
  return response.json();
}
export const endShift = () => command("DELETE", `${GAME}/shift`);
export const startRecording = () => command("POST", `${GAME}/recording`);
export const stopRecording = () => command("DELETE", `${GAME}/recording`);

/** Where a recording of this game is fetched from. */
export const recordingPath = (name: string) => `${GAME}/recordings/${name}`;

export async function fetchRecordings(): Promise<string[]> {
  const response = await fetch(`${GAME}/recordings`);
  if (!response.ok) throw new Error(`recordings: ${response.status}`);
  return response.json();
}

/** The lane pose a click at this point would use, or null away from any lane. */
export async function fetchLanePose(point: Point, signal: AbortSignal): Promise<Pose | null> {
  const response = await fetch(`${GAME}/map/lane-pose?x=${point.x}&y=${point.y}`, { signal });
  return response.ok ? response.json() : null;
}

async function postClick(path: string, point: Point): Promise<void> {
  await request(path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(point),
  });
}

async function putSetting(path: string, setting: object): Promise<void> {
  await request(path, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(setting),
  });
}

async function command(method: string, path: string): Promise<void> {
  await request(path, { method });
}

let actingFor: number | null = null;
/** Says which player this page's commands are from now on; a taxi takes them only from its own. */
export const actFor = (player: number | null) => {
  actingFor = player;
};

async function request(path: string, init: RequestInit) {
  const headers = { ...init.headers, ...(actingFor !== null && { "x-player": String(actingFor) }) };
  const response = await fetch(path, { ...init, headers });
  if (!response.ok) throw new Error(((await response.json()) as ErrorResponse).error);
}

const RECONNECT_DELAY_MS = 1000;
export const NO_SHIFT: ShiftState = {
  running: false,
  level: "busy",
  endsAt: null,
  zoneRadius: 0,
  boarding: [],
  rides: [],
  earnings: 0,
  delivered: 0,
  missed: 0,
  takings: {},
  score: 0,
  best: null,
  lastEvent: null,
};
/** The start time a page shows before the city has told it anything. */
const NOT_STARTED = 0;
const DISCONNECTED: StreamMessage = {
  city: {
    name: "",
    settings: {
      map: "",
      timeScale: 1,
      speedLimitFactor: 1,
      speedLimitFloor: 0,
      addedCrossings: "all",
    },
    startedAt: NOT_STARTED,
    restarting: false,
  },
  clock: { now: 0, scale: 1 },
  taxis: [],
  round: {
    phase: "lobby",
    players: [],
    level: "busy",
    automatic: true,
    phaseEndsAt: null,
    results: [],
  },
  shift: NO_SHIFT,
  objects: [],
  footfall: "none",
  signals: [],
  traffic: "none",
  recording: null,
};

export function useStream(): StreamMessage {
  const [message, setMessage] = useState(DISCONNECTED);

  useEffect(() => {
    let socket: WebSocket;
    let retry: ReturnType<typeof setTimeout>;
    let closed = false;

    const connect = () => {
      const scheme = location.protocol === "https:" ? "wss" : "ws";
      socket = new WebSocket(`${scheme}://${location.host}${GAME}/stream`);
      socket.onmessage = (event) => setMessage(JSON.parse(event.data));
      socket.onclose = () => {
        setMessage(DISCONNECTED);
        if (!closed) retry = setTimeout(connect, RECONNECT_DELAY_MS);
      };
    };
    connect();

    return () => {
      closed = true;
      clearTimeout(retry);
      socket.close();
    };
  }, []);

  return message;
}
