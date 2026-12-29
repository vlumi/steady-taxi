import type { RecordingFrame } from "@steady-taxi/protocol";
import { expect, test } from "vitest";
import { frameAt, parseRecording } from "./recording.ts";

const frames = [0, 200, 400, 1000].map((t) => ({ t }) as RecordingFrame);

test("a recording is its map, its frames and how long it runs", () => {
  const text = ['{"map":{"lanelets":[]},"startedAt":5000}', '{"t":0}', '{"t":250}', ""].join("\n");

  const recording = parseRecording(text);

  expect(recording.map).toEqual({ lanelets: [], stopLines: [] });
  expect(recording.frames.map((frame) => frame.t)).toEqual([0, 250]);
  expect(recording.duration).toBe(250);
  expect(recording.startedAt).toBe(5000);
});

test("a file that does not start with a map is refused", () => {
  expect(() => parseRecording('{"t":0}')).toThrow("not a recording");
});

test("the frame showing is the latest one not after the time", () => {
  expect(frameAt(frames, 0)?.t).toBe(0);
  expect(frameAt(frames, 399)?.t).toBe(200);
  expect(frameAt(frames, 400)?.t).toBe(400);
  expect(frameAt(frames, 99_999)?.t).toBe(1000);
});

test("before the first frame, the first frame shows", () => {
  expect(frameAt(frames, -5)?.t).toBe(0);
  expect(frameAt([], 0)).toBeUndefined();
});
