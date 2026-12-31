// Everything the dev tools read from the internet goes through here. Copies are kept, so
// the tools work offline and only `npm run sync` looks for newer versions.
//
//   data/sources/cactbot/   boss timelines, kept in git (Apache License 2.0)
//   .cache/tables/          the game's data tables, too big for git
//   .cache/bis/             gear lists behind Xivgear's BiS pages
//   data/sources/versions.json   which version of each was last used
//
// The app itself never uses this file.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const TABLES = "https://raw.githubusercontent.com/xivapi/ffxiv-datamining/master/csv/en/";
const CACTBOT = "https://raw.githubusercontent.com/OverlayPlugin/cactbot/main/ui/raidboss/data/";
const BIS = "https://raw.githubusercontent.com/xiv-gear-planner/static-bis-sets/main/";
const VERSIONS = join(root, "data", "sources", "versions.json");

export const tableSource = (name) => ({ id: `table/${name}`, url: `${TABLES}${name}.csv`, file: join(root, ".cache", "tables", `${name}.csv`) });
export const timelineSource = (path) => {
  if (!/^\d\d-[a-z]+\/[a-z]+\/[a-z0-9_-]+\.txt$/.test(path)) throw new Error(`"${path}" isn't a cactbot timeline, such as 07-dt/ultimate/dancing_mad.txt`);
  return { id: `cactbot/${path}`, url: `${CACTBOT}${path}`, file: join(root, "data", "sources", "cactbot", path.split("/").at(-1)) };
};
export const bisSource = (job, fight) => {
  if (!/^[A-Z]{3}$/.test(job) || !/^[a-z]+$/.test(fight)) throw new Error(`"${job} ${fight}" isn't a gear list`);
  const path = `${job.toLowerCase()}/ultimate/${fight}.json`;
  return { id: `bis/${path}`, url: `${BIS}${path}`, file: join(root, ".cache", "bis", `${job.toLowerCase()}-${fight}.json`) };
};
const read = async (file) => { try { return await readFile(file, "utf8"); } catch (e) { if (e.code === "ENOENT") return null; throw e; } };
export const versions = async () => JSON.parse((await read(VERSIONS)) ?? "{}");
export const hash = (text) => createHash("sha256").update(text).digest("hex").slice(0, 16);

export async function download(source) {
  const reply = await fetch(source.url, { redirect: "error" });
  if (!reply.ok) throw new Error(`Couldn't download ${source.id} (${reply.status})`);
  return reply.text();
}
let noting = Promise.resolve();
export async function keep(source, text) {
  await mkdir(dirname(source.file), { recursive: true });
  await writeFile(source.file, text);
  // One at a time: several downloads can finish together.
  await (noting = noting.then(async () => {
    const old = await versions();
    // Left alone when nothing changed. Rewriting it would show up in git on Windows, because of the line endings.
    if (old[source.id] === hash(text)) return;
    const all = { ...old, [source.id]: hash(text) };
    await mkdir(dirname(VERSIONS), { recursive: true });
    await writeFile(VERSIONS, JSON.stringify(Object.fromEntries(Object.entries(all).sort(([a], [b]) => a.localeCompare(b))), null, 1) + "\n");
  }));
}
export const saved = (source) => read(source.file);
/** The saved copy, or a download the first time. */
export async function get(source) {
  const have = await saved(source);
  if (have !== null) return have;
  const text = await download(source);
  await keep(source, text);
  return text;
}

/** Rows of a CSV file. Each row is a function: row("Name"). Handles quoted commas and line breaks. */
export function parseCsv(text) {
  const rows = [];
  let row = [], cell = "", quoted = false;
  for (let i = text.charCodeAt(0) === 0xfeff ? 1 : 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) { if (c !== '"') cell += c; else if (text[i + 1] === '"') { cell += c; i++; } else quoted = false; }
    else if (c === '"') quoted = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n") { row.push(cell.replace(/\r$/, "")); rows.push(row); row = []; cell = ""; }
    else cell += c;
  }
  if (cell || row.length) rows.push([...row, cell]);
  const [head, ...body] = rows, at = new Map(head.map((h, i) => [h, i]));
  return body.map((r) => (name) => { const i = at.get(name); if (i === undefined) throw new Error(`The game's table has no column "${name}" anymore`); return r[i]; });
}
export const table = async (name) => parseCsv(await get(tableSource(name)));
