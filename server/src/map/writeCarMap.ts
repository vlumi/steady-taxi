import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { loadConfig } from "../config.ts";
import { prepareMap } from "./library.ts";
import { carLaneletMap } from "./load.ts";

/**
 * Gets the chosen map ready for the cars: draws or fetches it if it is one of the
 * library's own, writes the Lanelet2 file the cars load, and prints the map's directory.
 */
const [target, fetchScript] = process.argv.slice(2);
if (!target || !fetchScript) {
  throw new Error("usage: writeCarMap.ts <file to write> <script that fetches the sample map>");
}

const config = loadConfig();
const mapPath = process.env.MAP_PATH ?? (await prepareMap(config.map, config.mapsDir, fetchScript));
await mkdir(dirname(target), { recursive: true });
await writeFile(target, await carLaneletMap(mapPath, config));
console.log(mapPath);
