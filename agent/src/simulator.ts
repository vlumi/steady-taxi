import { spawn } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { CAR_MAP_FILES, carMapPath, type CarSetup } from "@steady-taxi/protocol";

const SIM = join(import.meta.dirname, "../../sim");
const GENERATED = join(SIM, "generated");
/** Where a slot's car has its map, beside compose.yaml, which mounts it. */
const mapOf = (slot: number) => `generated/map-${slot}`;
/** The bridge of the car in slot n listens on this port plus n. */
const BRIDGE_PORT_BEFORE_FIRST = 8764;

export const bridgeUrlOf = (slot: number) => `http://127.0.0.1:${BRIDGE_PORT_BEFORE_FIRST + slot}`;

/**
 * A slot's own secret name, made up once and kept, by which a city knows its car again
 * after the link has dropped or the agent has been started anew.
 */
export async function keyOf(slot: number) {
  const file = join(GENERATED, `car-${slot}.key`);
  const kept = await readFile(file, "utf8").catch(() => "");
  if (kept) return kept;
  const key = randomUUID();
  await mkdir(GENERATED, { recursive: true });
  await writeFile(file, key);
  return key;
}

/**
 * Makes sure this machine's car in a slot runs, set up as the city asks: started if it is
 * not running, and started afresh with the city's map if it was set up for something else.
 */
export async function ensureCar(slot: number, setup: CarSetup, city: string, game: string) {
  const marker = join(GENERATED, `car-${slot}.json`);
  const runningAs = await readFile(marker, "utf8").catch(() => "");
  const wanted = JSON.stringify({ ...setup, car: await carFilesVersion() });
  if (runningAs !== wanted) {
    await compose(slot, setup, ["down"]);
    await fetchMap(slot, city, game);
  }
  await compose(slot, setup, ["up", "--detach", "--wait"]);
  await writeFile(marker, wanted);
}

/** What a car is made of on this machine, besides the map: a car started from other files is started afresh. */
const CAR_FILES = [
  "compose.yaml",
  "cyclonedds.xml",
  "car/tune.py",
  "car/tuning.yaml",
  "bridge/bridge.py",
  "clock/clock.py",
];

async function carFilesVersion() {
  const hash = createHash("sha256");
  for (const name of CAR_FILES) hash.update(await readFile(join(SIM, name)));
  return hash.digest("hex").slice(0, 16);
}

async function fetchMap(slot: number, city: string, game: string) {
  const directory = join(SIM, mapOf(slot));
  await mkdir(directory, { recursive: true });
  for (const name of CAR_MAP_FILES) {
    const response = await fetch(new URL(`${carMapPath(game)}/${name}`, city));
    if (response.status === 404) await rm(join(directory, name), { force: true });
    else if (!response.ok) throw new Error(`could not fetch ${name}: ${response.status}`);
    else await writeFile(join(directory, name), Buffer.from(await response.arrayBuffer()));
  }
}

/** Runs docker compose for one slot's project, showing what it says. */
function compose(slot: number, { timeScale }: CarSetup, args: string[]) {
  const sped = timeScale !== 1;
  const env = {
    ...process.env,
    BRIDGE_PORT: String(BRIDGE_PORT_BEFORE_FIRST + slot),
    MAP_DIR: `./${mapOf(slot)}`,
    TIME_SCALE: String(timeScale),
    USE_SIM_TIME: String(sped),
    // Stopping names the clock's profile whatever the speed, so that a clock left running goes too.
    COMPOSE_PROFILES: sped || args[0] === "down" ? "clock" : "",
  };
  return new Promise<void>((resolve, reject) => {
    const child = spawn("docker", ["compose", "--project-name", `steady-taxi-${slot}`, ...args], {
      cwd: SIM,
      env,
      stdio: ["ignore", 2, 2],
    });
    child.on("error", reject);
    child.on("exit", (code) =>
      code === 0 ? resolve() : reject(new Error(`docker compose ${args[0]} failed (${code})`)),
    );
  });
}
