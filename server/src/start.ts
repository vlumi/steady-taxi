import { spawn, type ChildProcess } from "node:child_process";
import { join } from "node:path";
import { loadConfig, RESTART_EXIT_CODE } from "./config.ts";
import { asEnvironment, savedSettings } from "./settings.ts";

/**
 * Starts the city with the settings saved from the page, and starts it again whenever it
 * exits asking for that because they were changed. Unless told `--no-car`, it also starts
 * this machine's own car, which links itself to the city like anybody else's.
 */
const root = join(import.meta.dirname, "../..");
const running = new Set<ChildProcess>();
const run = (script: string, env: NodeJS.ProcessEnv) => {
  const child = spawn(process.execPath, [script], { cwd: root, env, stdio: "inherit" });
  running.add(child);
  return new Promise<number>((resolve) =>
    child.on("exit", (code) => {
      running.delete(child);
      resolve(code ?? 1);
    }),
  );
};
const stop = () => {
  for (const child of running) child.kill();
  process.exit(0);
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);

if (!process.argv.includes("--no-car")) {
  const { port } = loadConfig();
  void run("agent/src/main.ts", { CITY: `http://127.0.0.1:${port}`, ...process.env });
}

for (;;) {
  const saved = savedSettings(loadConfig().settingsFile).start ?? {};
  const env = { ...process.env, ...asEnvironment(saved), STEADY_TAXI_SUPERVISED: "1" };
  const served = await run("server/src/main.ts", env);
  if (served !== RESTART_EXIT_CODE) {
    for (const child of running) child.kill();
    process.exit(served);
  }
}
