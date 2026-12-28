import type { ErrorResponse, Point, Pose, RoadMap, StreamMessage } from "@steady-taxi/protocol";
import { useEffect, useState } from "react";

export async function fetchRoadMap(): Promise<RoadMap> {
  const response = await fetch("/api/map");
  if (!response.ok) throw new Error(`map: ${response.status}`);
  return response.json();
}

export const placeCar = (point: Point) => postClick("/api/car/position", point);
export const sendCar = (point: Point) => postClick("/api/car/destination", point);

async function postClick(path: string, point: Point): Promise<Pose> {
  const response = await fetch(path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(point),
  });
  const body = await response.json();
  if (!response.ok) throw new Error((body as ErrorResponse).error);
  return body;
}

const RECONNECT_DELAY_MS = 1000;
const DISCONNECTED: StreamMessage = { car: null, goal: null };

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
