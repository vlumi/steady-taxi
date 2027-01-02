import { spawn } from "node:child_process";

/** What opens an address in the user's browser, on each kind of machine. */
const OPENERS: Partial<Record<NodeJS.Platform, [string, ...string[]]>> = {
  darwin: ["open"],
  win32: ["cmd", "/c", "start", ""],
  linux: ["xdg-open"],
};

export function openInBrowser(address: string) {
  const [command, ...args] = OPENERS[process.platform] ?? ["xdg-open"];
  return new Promise<void>((resolve, reject) => {
    const child = spawn(command, [...args, address], { stdio: "ignore", detached: true });
    child.on("error", reject);
    child.on("spawn", () => {
      child.unref();
      resolve();
    });
  });
}
