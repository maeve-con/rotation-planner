#!/usr/bin/env node
// Changes PPDP's version everywhere it's written:
//   npm run set-version -- 0.2.0
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
/** Every place, and the text just before the number. */
export const PLACES = [
  ["package.json", /("version": ")([^"]+)/],
  ["package-lock.json", /("version": ")([^"]+)/, /(""\s*:\s*\{\s*"name": "[^"]+",\s*"version": ")([^"]+)/],
  ["src-tauri/tauri.conf.json", /("version": ")([^"]+)/],
  ["src-tauri/Cargo.toml", /(\nversion = ")([^"]+)/],
  ["src-tauri/Cargo.lock", /(name = "rotation-planner"\r?\nversion = ")([^"]+)/],
];
export const versions = () => PLACES.flatMap(([file, ...spots]) => spots.map((s) => [file, s.exec(readFileSync(join(root, file), "utf8"))?.[2]]));

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const next = process.argv[2] ?? "";
  if (!/^\d+\.\d+\.\d+$/.test(next)) { console.error("Give a version like 0.2.0"); process.exit(1); }
  for (const [file, ...spots] of PLACES) {
    const path = join(root, file);
    writeFileSync(path, spots.reduce((t, s) => t.replace(s, `$1${next}`), readFileSync(path, "utf8")));
  }
  console.log(`PPDP is now ${next}. Say what changed at the top of CHANGELOG.md, then commit`);
}
