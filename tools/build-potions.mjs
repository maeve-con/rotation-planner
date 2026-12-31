// The newest damage potion for each main stat, from the game's tables:
//   npm run build-potions
// `npm run sync -- --apply` runs this too, so a new grade is picked up by itself.
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { root, table } from "./sources.mjs";

/** Medicated, the buff every damage potion gives. */
const MEDICATED = "49";
const STATS = { 1: "strength", 2: "dexterity", 4: "intelligence", 5: "mind" };

/** The highest item level for each stat. High quality, because nobody plans with the other kind. */
export function newest(items, actions, foods, statuses) {
  const act = new Map(actions.map((r) => [r("#"), r])), effects = new Map(foods.map((r) => [r("#"), r])), out = {};
  for (const x of items) {
    const a = act.get(x("ItemAction"));
    if (!a || a("Data[0]") !== MEDICATED || x("CanBeHq") !== "True") continue;
    const f = effects.get(a("DataHQ[1]")), stat = f && STATS[f("BaseParam[0]")];
    if (!stat || f("IsRelative[0]") !== "True" || (out[stat]?.ilvl ?? 0) >= +x("LevelItem")) continue;
    out[stat] = {
      gameId: +x("#"), name: x("Name"), ilvl: +x("LevelItem"), iconId: +x("Icon"), effect: +a("DataHQ[1]"),
      percent: +f("ValueHQ[0]"), max: +f("MaxHQ[0]"), durationMs: +a("DataHQ[2]") * 1000,
      // The table has the normal quality's cooldown. High quality is 10% shorter.
      recastMs: +x("Cooldowns") * 900,
    };
  }
  const missing = Object.values(STATS).filter((s) => !out[s]);
  if (missing.length) throw new Error(`No potion found for ${missing.join(", ")}. The game's tables may have changed`);
  return { buffIconId: +statuses.find((r) => r("#") === MEDICATED)("Icon"), potions: Object.fromEntries(Object.values(STATS).map((s) => [s, out[s]])) };
}

if (process.argv[1]?.endsWith("build-potions.mjs")) {
  const made = newest(...(await Promise.all(["Item", "ItemAction", "ItemFood", "Status"].map(table))));
  await writeFile(join(root, "data", "potions.json"), JSON.stringify(made, null, 1) + "\n");
  for (const p of Object.values(made.potions)) console.log(`${p.name}: +${p.percent}%, up to ${p.max}, for ${p.durationMs / 1000}s every ${p.recastMs / 1000}s`);
}
