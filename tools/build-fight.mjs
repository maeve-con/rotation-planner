// Builds a built-in fight from a recipe and a kill log:
//   npm run build-fight -- data/fights/recipes/umad.json path/to/log-fight.json
// The log is a fight imported in the app. See docs/adding-a-fight.md for where to find it.
import { readFile, writeFile } from "node:fs/promises";
import { get, timelineSource } from "./sources.mjs";
import { buildTemplate } from "./template.mjs";

const [recipePath, logPath, timelinePath] = process.argv.slice(2);
if (!recipePath || !logPath) {
  console.error('Usage: npm run build-fight -- <recipe.json> <log fight.json> [cactbot timeline.txt]');
  process.exit(1);
}
const recipe = JSON.parse(await readFile(recipePath, "utf8"));
const log = JSON.parse(await readFile(logPath, "utf8"));
// Uses the saved copy. `npm run sync` looks for a newer one.
const timeline = timelinePath ? await readFile(timelinePath, "utf8") : await get(timelineSource(recipe.timeline));
const { fight, report } = buildTemplate(recipe, timeline, log);
const out = new URL(`../data/fights/${recipe.id}.json`, import.meta.url);
await writeFile(out, JSON.stringify(fight, null, 1) + "\n");
const s = (n) => (n / 1000).toFixed(1);
console.log("Phase  full    log     clock off by  casts matched");
for (const r of report) {
  const diff = Math.abs(r.fullMs - r.logMs);
  const odd = r.isDowntime ? "  no boss" : r.castsMatched < 3 ? "  too few casts to line up" : !r.endsOnKill && diff > 2000 ? "  CHECK: a fixed phase should match the log" : r.logMs > r.fullMs + 2000 ? "  CHECK: the log is longer than the full phase" : "";
  console.log(`${r.phase.padEnd(6)} ${s(r.fullMs).padEnd(7)} ${s(r.logMs).padEnd(7)} ${s(r.offsetMs).padEnd(13)} ${r.castsMatched}${odd}`);
}
console.log(`Saved ${recipe.id}.json, ${s(fight.durationMs)}s long`);
