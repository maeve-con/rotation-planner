// Builds the gear library for a gear class from the game's own data tables:
//   npm run build-gear -- [fending] [lowest item level]
// Uses the saved tables. Run `npm run sync` first to look for newer ones.
import { readdir, readFile, writeFile } from "node:fs/promises";
import { GEAR_CLASS } from "./gear-class.mjs";
import { table } from "./sources.mjs";

const [kind = "fending", lowest = "730"] = process.argv.slice(2);
const jobs = GEAR_CLASS[kind];
if (!jobs) throw new Error(`Gear classes: ${Object.keys(GEAR_CLASS).join(", ")}`);

/** The main stat of the class, as the game numbers it. */
const MAIN = { fending: ["1", "Strength"], maiming: ["1", "Strength"], striking: ["1", "Strength"], scouting: ["2", "Dexterity"], aiming: ["2", "Dexterity"], casting: ["4", "Intelligence"], healing: ["5", "Mind"] }[kind];
/** Spell speed is kept under the same name as skill speed, because no job uses both. */
const MAGIC = kind === "casting" || kind === "healing", SPEED = MAGIC ? "46" : "45";
const STATS = { [MAIN[0]]: "main", 27: "crit", 44: "determination", 22: "directHit", [SPEED]: "skillSpeed", 19: "tenacity" };
const SLOTS = { 1: "weapon", 13: "weapon", 2: "offhand", 3: "head", 4: "body", 5: "hands", 7: "legs", 8: "feet", 9: "ears", 10: "neck", 11: "wrists", 12: "ring" };
/** Which column of BaseParam says how big a stat can be in a slot. */
const CAP_COLUMN = { 1: "OneHandWeaponPercent", 13: "TwoHandWeaponPercent", 2: "OffHandPercent", 3: "HeadPercent", 4: "ChestPercent", 5: "HandsPercent", 7: "LegsPercent", 8: "FeetPercent", 9: "EarringPercent", 10: "NecklacePercent", 11: "BraceletPercent", 12: "RingPercent" };

/** Relic weapons that let you choose their stats, by item level, for two-handed weapons, swords and shields.
 *  small: two stats go to the item's limit and a third gets this much. total: points to spread over the stats freely.
 *  Neither is in the game's tables. Sources are in docs/formulas.md. */
const RELICS = {
  795: { small: { 13: 108, 1: 76, 2: 32 } },
  665: { small: { 13: 72, 1: 51, 2: 21 } }, 645: { small: { 13: 72, 1: 51, 2: 21 } },
  535: { total: { 13: 468, 1: 334, 2: 134 } }, 515: { total: { 13: 462, 1: 330, 2: 132 } },
};
/** Critical Hit and Determination are always offered. The other two depend on the role. */
const RELIC_STATS = { fending: ["crit", "determination", "tenacity", "skillSpeed"], striking: ["crit", "determination", "directHit", "skillSpeed"], maiming: ["crit", "determination", "directHit", "skillSpeed"], scouting: ["crit", "determination", "directHit", "skillSpeed"], aiming: ["crit", "determination", "directHit", "skillSpeed"], casting: ["crit", "determination", "directHit", "skillSpeed"] };

const [items, categories, levels, params, materia, actions, foods] = await Promise.all(["Item", "ClassJobCategory", "ItemLevel", "BaseParam", "Materia", "ItemAction", "ItemFood"].map(table));
/** Which of these jobs can use each category of item. */
const usable = new Map(categories.map((c) => [c("#"), jobs.filter((j) => c(j) === "True")]));
const levelRow = new Map(levels.map((l) => [l("#"), l]));
const critParam = params.find((p) => p("#") === "27");
const byId = new Map(items.map((x) => [x("#"), x]));

/**
 * The most each stat can be on an item synced down to these levels, as [main stat, any substat].
 * One per slot, because every item of a class counts as made for that class. See docs/game-formulas.md.
 */
const fights = await Promise.all((await readdir(new URL("../data/fights/", import.meta.url))).filter((f) => f.endsWith(".json")).map(async (f) => JSON.parse(await readFile(new URL(`../data/fights/${f}`, import.meta.url), "utf8"))));
const SYNC_LEVELS = [...new Set(fights.map((f) => f.itemLevelSync).filter(Boolean))].sort((a, b) => a - b);
/** Older gear that was current for a fight keeps its materia there, so the best of it is included too: from 15 item levels below the limit, or 25 for crafted gear, which takes 5 materia. */
const isCurrent = (ilvl, crafted) => ilvl >= +lowest || SYNC_LEVELS.some((l) => l < +lowest && ilvl <= l && ilvl >= l - (crafted ? 25 : 15));
const byParam = new Map(params.map((p) => [p("#"), p]));
const PARAM_LEVEL = { main: MAIN, crit: ["27", "CriticalHit"], determination: ["44", "Determination"], directHit: ["22", "DirectHitRate"], skillSpeed: MAGIC ? ["46", "SpellSpeed"] : ["45", "SkillSpeed"], tenacity: ["19", "Tenacity"] };
const capAt = (level, stat, category) => { const [id, column] = PARAM_LEVEL[stat]; return Math.round(Math.floor((+levelRow.get(`${level}`)(column) * +byParam.get(id)(CAP_COLUMN[category])) / 100) / 10); };
const sync = {};
for (const level of SYNC_LEVELS) {
  const caps = {};
  for (const category of Object.keys(CAP_COLUMN)) {
    // An off-hand gets what a one-handed weapon leaves of a two-handed one, so rounding can't add up.
    const cap = (stat) => (category === "2" ? capAt(level, stat, 13) - capAt(level, stat, 1) : capAt(level, stat, category));
    const subs = new Set(["crit", "determination", "directHit", "skillSpeed", "tenacity"].map(cap));
    if (subs.size !== 1) throw new Error(`Item level ${level}: substats have different limits, which PPDP doesn't expect`);
    caps[category === "1" ? "oneHanded" : SLOTS[category]] = [cap("main"), [...subs][0]];
  }
  sync[level] = { weaponDamage: Math.round(+levelRow.get(`${level}`)(MAGIC ? "MagicalDamage" : "PhysicalDamage")), caps };
}

const gear = [];
for (const x of items) {
  const ilvl = +x("LevelItem"), category = x("EquipSlotCategory"), slot = SLOTS[category];
  if (!slot || !(isCurrent(ilvl, x("IsAdvancedMeldingPermitted") === "True") || (RELICS[ilvl] && (slot === "weapon" || slot === "offhand"))) || !usable.get(x("ClassJobCategory"))?.length || x("IsPvP") === "True") continue;
  const stats = {};
  let wd = +x(MAGIC ? "DamageMag" : "DamagePhys");
  for (let i = 0; i < 6; i++) if (STATS[x(`BaseParam[${i}]`)]) stats[STATS[x(`BaseParam[${i}]`)]] = +x(`BaseParamValue[${i}]`);
  // Crafted gear is always used as high quality, which adds to the normal values.
  const hq = x("CanBeHq") === "True" && x("ItemSpecialBonus") === "1";
  if (hq) for (let i = 0; i < 6; i++) {
    const param = x(`BaseParamSpecial[${i}]`), add = +x(`BaseParamValueSpecial[${i}]`);
    if (param === (MAGIC ? "13" : "12")) wd += add; else if (STATS[param]) stats[STATS[param]] = (stats[STATS[param]] ?? 0) + add;
  }
  if (!stats.main) continue;
  const chosen = (slot === "weapon" || slot === "offhand") && Object.keys(stats).length === 1 && RELICS[ilvl];
  // Old gear with fewer than two substats is always worse. Leaving it out keeps the lists short.
  if (ilvl < +lowest && !chosen && (Object.keys(stats).length < 3 || !isCurrent(ilvl, x("IsAdvancedMeldingPermitted") === "True"))) continue;
  const made = x("BaseParamModifier");
  const odd = [MAIN[0], "27", "44", "22", SPEED, "19"].some((p) => byParam.get(p)(`MeldParam[${made}]`) !== "100");
  if (odd && ilvl < +lowest) continue;
  if (odd) throw new Error(`${x("Name")} isn't made for this class, so its limits when synced are different`);
  // Substats all share one limit per item.
  const cap = Math.round((+levelRow.get(x("LevelItem"))("CriticalHit") * +critParam(CAP_COLUMN[category])) / 1000);
  const users = usable.get(x("ClassJobCategory"));
  gear.push({
    id: +x("#"), iconId: +x("Icon"), name: x("Name"), ilvl, slot, ...(users.length < jobs.length ? { jobs: users } : {}), ...(category === "1" ? { oneHanded: true } : {}), ...(wd && slot === "weapon" ? { weaponDamage: wd, delayMs: +x("Delayms") } : {}), stats, cap,
    sockets: +x("MateriaSlotCount"), ...(x("IsAdvancedMeldingPermitted") === "True" ? { overmeld: true } : {}), ...(x("IsUnique") === "True" ? { unique: true } : {}),
    ...(chosen && RELIC_STATS[kind] ? { relic: { stats: RELIC_STATS[kind], large: cap, ...(chosen.total ? { total: chosen.total[category] } : { small: chosen.small[category] }) } } : {}),
  });
}
const ORDER = [...new Set(Object.values(SLOTS))];
gear.sort((a, b) => ORDER.indexOf(a.slot) - ORDER.indexOf(b.slot) || b.ilvl - a.ilvl || a.id - b.id);

const melds = [];
for (const m of materia) {
  const stat = STATS[m("BaseParam")];
  if (!stat || stat === "main" || (stat === "tenacity" && kind !== "fending") || m("Item[0]") === "0") continue;
  const grades = Array.from({ length: 16 }, (_, i) => i).filter((i) => m(`Item[${i}]`) !== "0"), levelAt = (i) => +byId.get(m(`Item[${i}]`))("LevelItem");
  // Two grades at a time: the bigger one doesn't fit in the later overmeld slots. Older pairs are for older gear,
  // because each pair only goes into items of its own item level and up.
  const pairs = [[10, 11], [8, 9], [6, 7], [4, 5]];
  if (grades.length !== 12) throw new Error("There are new grades of materia. Check which pairs PPDP should use");
  const oldest = Math.min(...gear.filter((g) => !g.relic).map((g) => g.ilvl));
  pairs.forEach((pair, n) => {
    const from = Math.max(...pair.map(levelAt)), to = n ? Math.max(...pairs[n - 1].map(levelAt)) - 1 : undefined;
    if (to !== undefined && to < oldest) return;
    for (const i of pair) melds.push({ id: +m(`Item[${i}]`), name: byId.get(m(`Item[${i}]`))("Name"), stat, value: +m(`Value[${i}]`), big: i === pair[1], ...(n ? { from, to } : { from }) });
  });
}
const foodRow = new Map(foods.map((f) => [f("#"), f]));
const meals = [];
for (const x of items) {
  if (+x("LevelItem") < +lowest || x("ItemAction") === "0") continue;
  const act = actions.find((a) => a("#") === x("ItemAction"));
  // 844 and 845 are the actions for food. Medicine has its own.
  if (!act || !["844", "845"].includes(act("Action"))) continue;
  const effect = act("Data[1]"), f = foodRow.get(effect);
  if (!f) continue;
  const bonus = [];
  for (let i = 0; i < 3; i++) if (STATS[f(`BaseParam[${i}]`)] && f(`IsRelative[${i}]`) === "True") bonus.push({ stat: STATS[f(`BaseParam[${i}]`)], percent: +f(`ValueHQ[${i}]`), max: +f(`MaxHQ[${i}]`) });
  if (kind !== "fending" && !bonus.some((b) => b.stat !== "tenacity")) continue;
  if (bonus.length && !bonus.some((b) => b.stat === "main")) meals.push({ id: +x("#"), iconId: +x("Icon"), effect: +effect, name: x("Name"), ilvl: +x("LevelItem"), bonus });
}
meals.sort((a, b) => b.ilvl - a.ilvl || a.name.localeCompare(b.name));

const out = new URL(`../data/gear/library-${kind}.json`, import.meta.url);
const list = (rows) => `[\n${rows.map((r) => "  " + JSON.stringify(r)).join(",\n")}\n ]`;
await writeFile(out, `{\n "gearClass": "${kind}",\n "level": 100,\n "sync": ${JSON.stringify(sync)},\n "items": ${list(gear)},\n "materia": ${list(melds)},\n "food": ${list(meals)}\n}\n`);
console.log(`${gear.length} items, ${melds.length} materia, ${meals.length} foods. Highest item level: ${Math.max(...gear.map((g) => g.ilvl))}`);
