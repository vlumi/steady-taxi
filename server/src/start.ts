import { spawn, type ChildProcess } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { GameInfo, NewGame } from "@steady-taxi/protocol";
import { gamePath } from "@steady-taxi/protocol";
import { loadConfig } from "./config.ts";

/**
 * Everything on one machine: starts the server, makes sure it holds a game of this machine's
 * own, and starts this machine's car in that game, which opens the game's page. Arguments
 * are passed on to the car.
 */
const root = join(import.meta.dirname, "../..");
const config = loadConfig();
const server = `http://127.0.0.1:${config.port}`;
const RETRY_MS = 300;

const running = new Set<ChildProcess>();
const run = (script: string, args: string[] = []) => {
  const child = spawn(process.execPath, [script, ...args], { cwd: root, stdio: "inherit" });
  running.add(child);
  return new Promise<number>((resolve) =>
    child.on("exit", (code) => {
      running.delete(child);
      resolve(code ?? 1);
    }),
  );
};
const stop = (code = 0) => {
  for (const child of running) child.kill();
  process.exit(code);
};
process.on("SIGINT", () => stop());
process.on("SIGTERM", () => stop());

void run("server/src/main.ts").then(stop);
void run("agent/src/main.ts", [await homeGameLink(), ...process.argv.slice(2)]);

/** The link of the game kept for this machine, made the first time and whenever it is gone. */
async function homeGameLink() {
  const kept = join(config.dataDir, "home-game");
  const id = await readFile(kept, "utf8").catch(() => "");
  const known = id && (await served(gamePath(id)));
  if (known && known.ok) return linkOf(id);

  const made = await served("/api/games", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: "Home" } satisfies NewGame),
  });
  if (!made.ok) throw new Error(`the server would not make a game: ${made.status}`);
  const game = (await made.json()) as GameInfo;
  await mkdir(config.dataDir, { recursive: true });
  await writeFile(kept, game.id);
  return linkOf(game.id);
}

function linkOf(id: string) {
  return `${server}/?game=${id}`;
}

/** Asks the server, waiting for it while it is still starting. */
async function served(path: string, init?: RequestInit): Promise<Response> {
  for (;;) {
    try {
      return await fetch(server + path, init);
    } catch {
      await new Promise((resolve) => setTimeout(resolve, RETRY_MS));
    }
  }
}
