import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { loadConfig } from "../config.ts";
import { carLaneletMap } from "./load.ts";

const [target] = process.argv.slice(2);
if (!target) throw new Error("usage: writeCarMap.ts <file to write>");

await mkdir(dirname(target), { recursive: true });
const { mapPath, speedLimits } = loadConfig();
await writeFile(target, await carLaneletMap(mapPath, speedLimits));
