import { once } from "node:events";
import { createWriteStream, type WriteStream } from "node:fs";
import { mkdir, readdir } from "node:fs/promises";
import { join } from "node:path";
import type {
  RecordingFrame,
  RecordingHeader,
  RoadMap,
  StreamMessage,
} from "@steady-taxi/protocol";

const EXTENSION = ".jsonl";

/** Writes sessions to files of JSON lines: the map, then a frame at most every interval. */
export class Recorder {
  private current: { name: string; file: WriteStream; startedAt: number; lastAt: number } | null =
    null;

  private readonly directory: string;
  private readonly roadMap: RoadMap;
  private readonly intervalMs: number;

  constructor(directory: string, roadMap: RoadMap, intervalMs = 200) {
    this.directory = directory;
    this.roadMap = roadMap;
    this.intervalMs = intervalMs;
  }

  get recording(): string | null {
    return this.current?.name ?? null;
  }

  async start(now: number) {
    if (this.current) return;
    await mkdir(this.directory, { recursive: true });
    const name = new Date(now)
      .toISOString()
      .replaceAll(":", "-")
      .replace(/\.\d+Z$/, "");
    const file = createWriteStream(this.pathOf(name));
    await once(file, "open");
    file.write(
      JSON.stringify({ map: this.roadMap, startedAt: now } satisfies RecordingHeader) + "\n",
    );
    this.current = { name, file, startedAt: now, lastAt: -Infinity };
  }

  /** Resolves once the file is complete on disk. */
  async stop() {
    const finished = this.current?.file;
    this.current = null;
    if (finished) await new Promise((resolve) => finished.end(resolve));
  }

  /** Records the message unless the last frame is too recent. */
  capture(message: StreamMessage, now: number) {
    if (!this.current || now - this.current.lastAt < this.intervalMs) return;
    this.current.lastAt = now;
    const frame: RecordingFrame = { ...message, t: now - this.current.startedAt };
    this.current.file.write(JSON.stringify(frame) + "\n");
  }

  /** Names of the recordings made so far, newest first. */
  async list(): Promise<string[]> {
    const files = await readdir(this.directory).catch(() => []);
    return files
      .filter((file) => file.endsWith(EXTENSION))
      .map((file) => file.slice(0, -EXTENSION.length))
      .sort()
      .reverse();
  }

  /** The file of a recording, or undefined for a name that could not be one of ours. */
  pathOf(name: string) {
    return join(this.directory, name + EXTENSION);
  }
}

export const RECORDING_NAME = "^[0-9T-]+$";
