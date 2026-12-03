// The search-key rules live in src/keys.js (also built into the app), so the index and the app always agree. COUNTIES comes from src/core.js.
import fs from "node:fs";
const src = f => fs.readFileSync(new URL("../../src/" + f, import.meta.url), "utf8");
const k = new Function(src("keys.js") + "\nreturn {canonStreet, normA, normO, normP, situsSplit};")();
export const {canonStreet, normA, normO, normP, situsSplit} = k;
export const COUNTIES = JSON.parse(/const COUNTIES = (\[[^\]]+\])/.exec(src("core.js"))[1]);
