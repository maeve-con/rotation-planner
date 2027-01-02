#!/usr/bin/env node
// Downloads the icons for the skills and buffs in data/jobs and the gear in data/gear from
// XIVAPI, which serves them from the game's own files. Icons already downloaded are skipped.
//
//   src/assets/icons/job/drk/        job icon, skills and buffs, one folder per job
//   src/assets/icons/party/          the party's buffs that aren't with a job
//   src/assets/icons/items/          potions
//   src/assets/icons/food/           food
//   src/assets/icons/gear/fending/   armour and accessories, one folder per gear class
//   src/assets/icons/gear/weapons/   weapons of every job
//
// Icons from before these folders existed are moved into them.
//
//   npm run fetch-icons
import { copyFile, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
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

/** Every place an icon belongs. Jobs can share one, and then each folder gets a copy. */
const wanted = new Map();
const want = (folder, id, name) => { if (Number.isInteger(id)) wanted.set(`${folder}/${id}.png`, { id, name }); };
const readAll = async (folder, starts = "") => Promise.all((await readdir(folder)).filter((f) => f.startsWith(starts) && f.endsWith(".json")).map(async (f) => JSON.parse(await readFile(join(folder, f), "utf8"))));
for (const job of await readAll(join(root, "data", "jobs"))) {
  want(`job/${job.job.toLowerCase()}`, job.iconId, job.name);
  for (const a of [...job.actions, ...job.statuses, ...job.actions.flatMap((a) => a.summon?.actions ?? [])]) want(`job/${job.job.toLowerCase()}`, a.iconId, a.name ?? `${a.id} buff`);
}
// Skills that only exist below level 100.
for (const { job, levels } of await readAll(join(root, "data", "levels"))) for (const c of Object.values(levels)) {
  const all = [...(c.newActions ?? []), ...(c.newStatuses ?? []), ...Object.values(c.actions ?? {}).filter(Boolean)];
  for (const a of [...all, ...all.flatMap((a) => a.summon?.actions ?? [])]) want(`job/${job.toLowerCase()}`, a.iconId, a.name ?? a.id);
}
want("job", JSON.parse(await readFile(join(root, "data", "limit-breaks.json"), "utf8")).iconId, "Limit Break");
// Healers' buffs. The others are in their own job's folder already.
const jobIcons = new Set([...wanted.values()].map((x) => x.id));
for (const b of JSON.parse(await readFile(join(root, "data", "party-buffs.json"), "utf8")).buffs) for (const id of [b.iconId, b.buffIconId]) if (!jobIcons.has(id)) want("party", id, b.name);
const potions = JSON.parse(await readFile(join(root, "data", "potions.json"), "utf8"));
for (const p of Object.values(potions.potions)) want("items", p.iconId, p.name);
want("items", potions.buffIconId, "Medicated buff");
for (const lib of (await readAll(join(root, "data", "gear"), "library-")).filter((l) => l.gearClass)) {
  for (const f of lib.food) want("food", f.iconId, f.name);
  for (const x of lib.items) want(x.slot === "weapon" || x.slot === "offhand" ? "gear/weapons" : `gear/${lib.gearClass}`, x.iconId, x.name);
}

await mkdir(out, { recursive: true });
/** Icon number -> a copy we already have. */
const have = new Map(), here = new Set();
for (const f of await readdir(out, { recursive: true })) {
  const path = f.replaceAll("\\", "/"), id = /(?:^|\/)(\d+)\.png$/.exec(path)?.[1];
  if (id) { have.set(+id, path); here.add(path); }
}
const before = here.size;
let saved = 0, sorted = 0;
const failed = [];
for (const [path, { id, name }] of wanted) {
  if (here.has(path)) continue;
  const to = join(out, path);
  await mkdir(dirname(to), { recursive: true });
  if (have.has(id)) { await copyFile(join(out, have.get(id)), to); here.add(path); sorted++; continue; }
  try {
    const r = await fetch(`${HOST}/api/asset?path=${iconPath(id)}&format=png`);
    if (!r.ok) throw new Error(`error ${r.status}`);
    const body = Buffer.from(await r.arrayBuffer());
    if (body.length > 200_000 || !body.subarray(0, 8).equals(PNG)) throw new Error("not a PNG image");
    await writeFile(to, body);
    have.set(id, path); here.add(path);
    saved++;
    process.stdout.write(`\rDownloaded ${saved}`);
  } catch (e) { failed.push(`${name}: ${e.message}`); }
  await new Promise((r) => setTimeout(r, HOST.startsWith("https") ? 100 : 0)); // be gentle, it's a free service
}
// The unsorted original goes once its copy is in place. Anything we don't know is left alone.
const ids = new Set([...wanted.entries()].filter(([path]) => here.has(path)).map(([, w]) => w.id));
for (const path of here) if (/^\d+\.png$/.test(path) && ids.has(parseInt(path))) await rm(join(out, path));
console.log(`\n${saved} new, ${sorted} sorted into folders, ${before} already here.`);
if (failed.length) { console.error(`Couldn't get:\n  ${failed.join("\n  ")}\nRun it again to retry these.`); process.exitCode = 1; }
