#!/usr/bin/env node
// Downloads the skill and buff icons for every job in data/jobs from XIVAPI, which serves
// them from the game's own files. Icons already downloaded are skipped.
//
//   npm run fetch-icons
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HOST = process.env.XIVAPI_TEST_HOST ?? "https://v2.xivapi.com"; // test server only
if (!/^https:\/\/v2\.xivapi\.com$|^http:\/\/127\.0\.0\.1:\d+$/.test(HOST)) throw new Error("Unexpected host");
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = process.env.XIVAPI_TEST_OUT ?? join(root, "src", "assets", "icons");
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** 3051 -> ui/icon/003000/003051_hr1.tex */
export const iconPath = (id) => {
  const n = String(id).padStart(6, "0");
  return `ui/icon/${n.slice(0, 3)}000/${n}_hr1.tex`;
};

const jobs = join(root, "data", "jobs");
const ids = new Map();
for (const f of (await readdir(jobs)).filter((f) => f.endsWith(".json"))) {
  const job = JSON.parse(await readFile(join(jobs, f), "utf8"));
  for (const a of [...job.actions, ...job.statuses, ...job.actions.flatMap((a) => a.summon?.actions ?? [])]) if (Number.isInteger(a.iconId)) ids.set(a.iconId, a.name ?? `${a.id} buff`);
}
await mkdir(out, { recursive: true });
const have = new Set(await readdir(out));
let saved = 0;
const failed = [];
for (const [id, name] of ids) {
  if (have.has(`${id}.png`)) continue;
  try {
    const r = await fetch(`${HOST}/api/asset?path=${iconPath(id)}&format=png`);
    if (!r.ok) throw new Error(`error ${r.status}`);
    const body = Buffer.from(await r.arrayBuffer());
    if (body.length > 200_000 || !body.subarray(0, 8).equals(PNG)) throw new Error("not a PNG image");
    await writeFile(join(out, `${id}.png`), body);
    saved++;
    process.stdout.write(`\rDownloaded ${saved}`);
  } catch (e) { failed.push(`${name}: ${e.message}`); }
  await new Promise((r) => setTimeout(r, 100)); // be gentle, it's a free service
}
console.log(`\n${saved} new, ${ids.size - saved - failed.length} already here.`);
if (failed.length) { console.error(`Couldn't get:\n  ${failed.join("\n  ")}\nRun it again to retry these.`); process.exitCode = 1; }
