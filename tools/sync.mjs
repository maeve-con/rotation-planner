// Looks for newer versions of everything PPDP is built from. For whoever works on the app:
// people who use it never need this, because the results ship inside it.
//
//   npm run sync            look, and say what changed. Nothing is saved
//   npm run sync -- --apply save the new versions and rebuild what comes from them
import { execFileSync } from "node:child_process";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { checkAll } from "./check-jobs.mjs";
import { GEAR_CLASS } from "./gear-class.mjs";
import { PRESETS } from "./build-bis.mjs";
import { LEVEL_TEXT } from "./level-text.mjs";
import { bisSource, download, hash, keep, root, saved, tableSource, timelineSource, versions } from "./sources.mjs";

const apply = process.argv.includes("--apply");
const run = (...args) => execFileSync(process.execPath, args, { cwd: root, stdio: "inherit" });
const recipes = await Promise.all((await readdir(join(root, "data", "fights", "recipes"))).filter((f) => f.endsWith(".json")).map(async (f) => JSON.parse(await readFile(join(root, "data", "fights", "recipes", f), "utf8"))));
const sources = [
  ...recipes.map((r) => ({ ...timelineSource(r.timeline), title: `cactbot timeline for ${r.name}`, fight: r.id })),
  ...["Action", "ActionProcStatus", "ActionTransient", "Trait", "TraitTransient", "Status", "Item", "ItemLevel", "ItemFood", "ItemAction", "Materia", "BaseParam", "ClassJobCategory"].map((t) => ({ ...tableSource(t), title: `Game data: ${t}` })),
  ...LEVEL_TEXT.filter((s) => !s.fixed).map((s) => ({ ...s, title: "Skill numbers at every level" })),
  ...Object.entries(PRESETS).flatMap(([fight, jobs]) => Object.keys(jobs).map((job) => ({ ...bisSource(job, fight), title: `${job} gear for ${fight.toUpperCase()}` }))),
];

const known = await versions(), changed = [];
for (const s of sources) {
  process.stdout.write(`\r${`Checking ${s.title}`.padEnd(78)}`);
  const text = await download(s), before = await saved(s);
  // Without a saved copy, compare with the version that was last used. Never used = nothing to compare.
  const same = before === null ? !known[s.id] || known[s.id] === hash(text) : before === text;
  if (!same) changed.push(s);
  if (!same && s.fight && before !== null) {
    const old = new Set(before.split(/\r?\n/)), now = new Set(text.split(/\r?\n/));
    s.detail = `${[...now].filter((l) => !old.has(l)).length} lines added or changed, ${[...old].filter((l) => !now.has(l)).length} removed`;
  }
  if (apply || (same && before === null)) await keep(s, text);
}
console.log("\r" + " ".repeat(78));
if (!changed.length) console.log("Everything is up to date.");
else {
  console.log(apply ? "Updated:" : "Newer versions:");
  for (const s of changed) console.log(`  ${s.title}${s.detail ? ` (${s.detail})` : ""}`);
}
if (apply && changed.some((s) => s.id.startsWith("table/"))) {
  const built = (await readdir(join(root, "data", "gear"))).flatMap((f) => /^library-(\w+)\.json$/.exec(f)?.[1] ?? []).filter((k) => GEAR_CLASS[k]);
  for (const k of built) { console.log(`\nGear for ${k}:`); run("tools/build-gear.mjs", k); }
}
if (apply && changed.some((s) => s.id.startsWith("table/"))) { console.log("\nPotions:"); run("tools/build-potions.mjs"); }
if (apply && changed.some((s) => s.id.startsWith("bis/") || s.id.startsWith("table/"))) { console.log("\nGear presets:"); run("tools/build-bis.mjs"); }
if (apply || !changed.some((s) => /Action|level-text/.test(s.id))) {
  console.log("\nSkills compared with the game's data:");
  for (const { job, level, count, problems } of await checkAll()) console.log(problems.length ? `  ${job} at level ${level}:\n    ${problems.join("\n    ")}` : `  ${job} at level ${level}: all ${count} match`);
}
const fights = changed.filter((s) => s.fight);
if (fights.length) console.log(`\nFights to rebuild with npm run build-fight, if the change matters: ${fights.map((s) => s.fight).join(", ")}`);
if (!apply && changed.length) console.log("\nTo update: npm run sync -- --apply");
if (apply && changed.length) console.log("\nCheck the changes with git diff, then run npm test. New icons: npm run fetch-icons");
