import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { RoadMap, StreamMessage } from "@steady-taxi/protocol";
import { expect, test } from "vitest";
import { Recorder } from "./recorder.ts";

const roadMap: RoadMap = { lanelets: [], crossings: [], trafficLights: [], stopLines: [] };
const message = { taxis: [], traffic: "none" } as Partial<StreamMessage> as StreamMessage;

const START = Date.UTC(2026, 11, 28, 12, 30, 5);

async function recorder() {
  const directory = await mkdtemp(join(tmpdir(), "steady-taxi-"));
  return new Recorder(directory, roadMap, 200);
}

async function linesOf(recording: Recorder, name: string) {
  const text = await readFile(recording.pathOf(name), "utf8");
  return text
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
}

test("a recording is named for when it began and starts with the map", async () => {
  const recording = await recorder();

  await recording.start(START);
  expect(recording.recording).toBe("2026-12-28T12-30-05");
  await recording.stop();

  expect(await linesOf(recording, "2026-12-28T12-30-05")).toEqual([
    { map: roadMap, startedAt: START },
  ]);
});

test("frames are stamped from the start and thinned to the interval", async () => {
  const recording = await recorder();
  await recording.start(START);

  recording.capture(message, START + 50);
  recording.capture(message, START + 100);
  recording.capture(message, START + 250);
  await recording.stop();

  const [, ...frames] = await linesOf(recording, "2026-12-28T12-30-05");
  expect(frames.map((frame) => frame.t)).toEqual([50, 250]);
  expect(frames[0]).toMatchObject({ taxis: [], traffic: "none" });
});

test("nothing is captured while not recording", async () => {
  const recording = await recorder();

  recording.capture(message, START);

  expect(recording.recording).toBeNull();
  expect(await recording.list()).toEqual([]);
});

test("recordings are listed newest first", async () => {
  const recording = await recorder();
  await recording.start(START);
  await recording.stop();
  await recording.start(START + 60_000);
  await recording.stop();

  expect(await recording.list()).toEqual(["2026-12-28T12-31-05", "2026-12-28T12-30-05"]);
});
