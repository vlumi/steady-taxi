import type {
  CitySettings,
  ErrorResponse,
  FootfallLevel,
  MapInfo,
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

async function fetchRoadMap(): Promise<RoadMap> {
  const response = await fetch("/api/map");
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
  postClick(`/api/taxis/${taxi}/position`, point);
export const addStop = (point: Point, taxi: number) => postClick(`/api/taxis/${taxi}/stops`, point);
export const skipStop = (taxi: number) => command("DELETE", `/api/taxis/${taxi}/stops/next`);
export const removeLastStop = (taxi: number) => command("DELETE", `/api/taxis/${taxi}/stops/last`);
export const addWaypoint = (point: Point, taxi: number) =>
  postClick(`/api/taxis/${taxi}/waypoints`, point);

export const placeObstacle = (point: Point) => postClick("/api/world/cars", point);
export const placePedestrian = (point: Point) => postClick("/api/world/pedestrians", point);
export const removeObject = (point: Point) =>
  command("DELETE", `/api/world/objects?x=${point.x}&y=${point.y}`);
export const setFootfall = (level: FootfallLevel) => putSetting("/api/world/footfall", { level });
export const setTraffic = (level: TrafficLevel) => putSetting("/api/world/traffic", { level });
export const setSignalsEnabled = (enabled: boolean) =>
  putSetting("/api/world/signals", { enabled });
export async function fetchMaps(): Promise<MapInfo[]> {
  const response = await fetch("/api/maps");
  if (!response.ok) throw new Error(`maps: ${response.status}`);
  return response.json();
}

export const setCitySettings = (settings: CitySettings) =>
  putSetting("/api/city/settings", settings);
export const clearObjects = () => command("DELETE", "/api/world/objects");

export const resume = (taxi: number) => command("POST", `/api/taxis/${taxi}/go`);
export const hold = (taxi: number) => command("POST", `/api/taxis/${taxi}/stop`);
export const setDispatched = (taxi: number, enabled: boolean) =>
  putSetting(`/api/taxis/${taxi}/dispatcher`, { enabled });
export const clearRoute = (taxi: number) => command("DELETE", `/api/taxis/${taxi}/route`);
export const startShift = () => command("POST", "/api/round/shift");
export const openLobby = () => command("POST", "/api/round/lobby");
export const setRoundLevel = (level: ShiftLevel) => putSetting("/api/round/level", { level });
export const setRoundAutomatic = (enabled: boolean) =>
  putSetting("/api/round/automatic", { enabled });
export const leaveRound = (player: number) => command("DELETE", `/api/round/players/${player}`);
export const setReady = (player: number, ready: boolean) =>
  putSetting(`/api/round/players/${player}/ready`, { ready });
export const takeTaxi = (player: number, taxi: number) =>
  command("PUT", `/api/round/players/${player}/taxis/${taxi}`);
export const releaseTaxi = (player: number, taxi: number) =>
  command("DELETE", `/api/round/players/${player}/taxis/${taxi}`);

export async function joinRound(name: string): Promise<Player> {
  const response = await fetch("/api/round/players", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name }),
  });
  if (!response.ok) throw new Error(((await response.json()) as ErrorResponse).error);
  return response.json();
}
export const endShift = () => command("DELETE", "/api/shift");
export const startRecording = () => command("POST", "/api/recording");
export const stopRecording = () => command("DELETE", "/api/recording");

export async function fetchRecordings(): Promise<string[]> {
  const response = await fetch("/api/recordings");
  if (!response.ok) throw new Error(`recordings: ${response.status}`);
  return response.json();
}

/** The lane pose a click at this point would use, or null away from any lane. */
export async function fetchLanePose(point: Point, signal: AbortSignal): Promise<Pose | null> {
  const response = await fetch(`/api/map/lane-pose?x=${point.x}&y=${point.y}`, { signal });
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
      socket = new WebSocket(`${scheme}://${location.host}/api/stream`);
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
