import { useEffect, useRef, useState } from "react";
import { frameAt, parseRecording, type Recording } from "./recording.ts";

/** Loads a recording and plays it against the clock, at a chosen speed. */
export function useReplay(address: string) {
  const [recording, setRecording] = useState<Recording | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState(1);
  const lastTick = useRef<number | null>(null);

  useEffect(() => {
    fetch(address)
      .then((response) => {
        if (!response.ok) throw new Error(`could not load the recording (${response.status})`);
        return response.text();
      })
      .then((text) => setRecording(parseRecording(text)))
      .catch((cause: Error) => setError(cause.message));
  }, [address]);

  const duration = recording?.duration ?? 0;
  useEffect(() => {
    if (!playing || !recording) return;
    let frame = requestAnimationFrame(function step(now) {
      const elapsed = lastTick.current === null ? 0 : now - lastTick.current;
      lastTick.current = now;
      setTime((t) => Math.min(duration, t + elapsed * speed));
      frame = requestAnimationFrame(step);
    });
    return () => {
      cancelAnimationFrame(frame);
      lastTick.current = null;
    };
  }, [playing, recording, duration, speed]);

  return {
    map: recording?.map ?? null,
    frame: recording ? frameAt(recording.frames, time) : undefined,
    error,
    time,
    /** The moment being shown, on the clock the recording was made by. */
    now: (recording?.startedAt ?? 0) + time,
    duration,
    playing,
    speed,
    setPlaying,
    setSpeed,
    seek: setTime,
  };
}
