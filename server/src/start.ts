import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { loadConfig, RESTART_EXIT_CODE } from "./config.ts";
import { asEnvironment, savedSettings } from "./settings.ts";

/**
 * Starts the cars and the server with the settings saved from the page, and starts
 * both again whenever the server exits asking for it because they were changed.
 */
const root = join(import.meta.dirname, "../..");
const run = (command: string, args: string[], env: NodeJS.ProcessEnv) =>
  spawnSync(command, args, { cwd: root, env, stdio: "inherit" }).status ?? 1;

for (let restarting = false; ; restarting = true) {
  const saved = savedSettings(loadConfig().settingsFile).start ?? {};
  const env = { ...process.env, ...asEnvironment(saved), STEADY_TAXI_SUPERVISED: "1" };

  if (restarting) run("sim/up.sh", ["down"], env);
  const carsUp = run("sim/up.sh", [], env);
  if (carsUp !== 0) process.exit(carsUp);

  const served = run(process.execPath, ["server/src/main.ts"], env);
  if (served !== RESTART_EXIT_CODE) process.exit(served);
}
