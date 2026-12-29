import type { RecordingFrame, RecordingHeader } from "@steady-taxi/protocol";

export type Recording = RecordingHeader & { frames: RecordingFrame[]; duration: number };

/** Reads a recording: JSON lines, the map first and then the frames. */
export function parseRecording(text: string): Recording {
  const [header, ...frames] = text
    .split("\n")
    .filter((line) => line.trim() !== "")
    .map((line) => JSON.parse(line));
  if (!header || !("map" in header))
    throw new Error("not a recording: it does not start with a map");
  const { map, startedAt } = header as RecordingHeader;
  return {
    map: { ...map, stopLines: map.stopLines ?? [] },
    startedAt,
    frames: frames as RecordingFrame[],
    duration: (frames.at(-1) as RecordingFrame | undefined)?.t ?? 0,
  };
}

/** The frame showing at a time into the recording: the latest one not after it. */
export function frameAt(frames: RecordingFrame[], t: number): RecordingFrame | undefined {
  let low = 0;
  let high = frames.length - 1;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (frames[middle]!.t <= t) low = middle;
    else high = middle - 1;
  }
  return frames[low];
}
