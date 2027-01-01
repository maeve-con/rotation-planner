// A second opinion on the game data PPDP is built from: compares the saved tables (ffxiv-datamining)
// with XIVAPI, which reads the game's files itself. Only the rows and columns PPDP uses.
//   npm run check-xivapi            everything
//   npm run check-xivapi -- skills  only skills and traits (or: gear)
// check-jobs compares data/jobs with the saved tables, so together they cover the whole way.
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { root, table } from "./sources.mjs";

const HOST = process.env.XIVAPI_TEST_HOST ?? "https://v2.xivapi.com"; // test server only
if (!/^https:\/\/v2\.xivapi\.com$|^http:\/\/127\.0\.0\.1:\d+$/.test(HOST)) throw new Error("Unexpected host");
const raw = (name) => `${name}@as(raw)`, PER_CALL = 40;
const ACTION = ["Name", "ClassJobLevel", "Recast100ms", "Cast100ms", "MaxCharges", "PreservesCombo", "Range", "EffectRange", "CooldownGroup", "AdditionalCooldownGroup", "PrimaryCostType", "PrimaryCostValue"];

/** Tags, spacing and thousands commas are written differently by the two. */
export const words = (s) => String(s ?? "").replace(/<[^>]*>|\*\*|\s/g, "").replace(/(\d),(\d{3})/g, "$1$2");
const text = (v) => (typeof v === "boolean" ? (v ? "True" : "False") : words(v));

/** What to compare. fields: column in the saved table -> field at XIVAPI, or [field, place] when XIVAPI has a list. */
export async function plan(part) {
  const json = async (...p) => JSON.parse(await readFile(join(root, "data", ...p), "utf8"));
  const files = async (dir, find) => Promise.all((await readdir(join(root, "data", dir))).filter((f) => find.test(f)).map((f) => json(dir, f)));
  const jobs = await files("jobs", /\.json$/), libs = await files("gear", /^library-(?!drk)\w+\.json$/), fields = (list) => Object.fromEntries(list.map((c) => [c, c]));
  const out = [], uniq = (list) => [...new Set(list.map(Number))].filter(Boolean).sort((a, b) => a - b);
  if (part !== "gear") {
    const ids = uniq(jobs.flatMap((j) => j.actions.map((a) => a.gameId)));
    out.push({ sheet: "Action", rows: ids, fields: { ...fields(ACTION), ActionCombo: raw("ActionCombo"), ActionCategory: raw("ActionCategory") }, texts: "ActionTransient" });
    const classes = new Map((await table("ClassJobCategory")).map((r) => [r("#"), r]));
    const traits = (await table("Trait")).filter((r) => +r("Level") > 0 && jobs.some((j) => classes.get(r("ClassJobCategory"))?.(j.job) === "True"));
    out.push({ sheet: "Trait", rows: uniq(traits.map((r) => r("#"))), fields: fields(["Name", "Level"]), texts: "TraitTransient" });
  }
  if (part !== "skills") {
    const stats = [raw("BaseParam"), "BaseParamValue", raw("BaseParamSpecial"), "BaseParamValueSpecial"].flatMap((f) => [0, 1, 2, 3, 4, 5].map((i) => [`${f.replace(/@.*/, "")}[${i}]`, [f, i]]));
    out.push({ sheet: "Item", rows: uniq(libs.flatMap((l) => l.items.map((x) => x.id))), fields: { ...fields(["Name", "DamagePhys", "DamageMag", "Delayms", "MateriaSlotCount", "BaseParamModifier"]), LevelItem: raw("LevelItem"), ...Object.fromEntries(stats) } });
    const potions = Object.values((await json("potions.json")).potions), three = [raw("BaseParam"), "ValueHQ", "MaxHQ", "IsRelative"].flatMap((f) => [0, 1, 2].map((i) => [`${f.replace(/@.*/, "")}[${i}]`, [f, i]]));
    out.push({ sheet: "ItemFood", rows: uniq([...potions.map((p) => p.effect), ...libs.flatMap((l) => l.food.map((f) => f.effect))]), fields: Object.fromEntries(three) });
    out.push({ sheet: "ItemLevel", rows: uniq(libs.flatMap((l) => Object.keys(l.sync))), fields: fields(["Strength", "Dexterity", "Intelligence", "CriticalHit", "Determination", "DirectHitRate", "SkillSpeed", "SpellSpeed", "Tenacity", "PhysicalDamage", "MagicalDamage"]) });
    out.push({ sheet: "BaseParam", rows: [1, 2, 4, 19, 22, 27, 44, 45, 46], fields: fields(["Name", "OneHandWeaponPercent", "TwoHandWeaponPercent", "OffHandPercent", "HeadPercent", "ChestPercent", "HandsPercent", "LegsPercent", "FeetPercent", "EarringPercent", "NecklacePercent", "BraceletPercent", "RingPercent"]) });
  }
  return out;
}
export const urls = (p) => Array.from({ length: Math.ceil(p.rows.length / PER_CALL) }, (_, i) => `/api/sheet/${p.sheet}?rows=${p.rows.slice(i * PER_CALL, (i + 1) * PER_CALL).join(",")}&fields=${[...new Set(Object.values(p.fields).map((f) => [f].flat()[0]))].join(",")}${p.texts ? "&transient=Description" : ""}`);

if (process.argv[1]?.endsWith("check-xivapi.mjs")) {
  const part = process.argv[2];
  if (part && !["skills", "gear", "urls"].includes(part)) throw new Error('Use "skills", "gear", or nothing for both');
  const problems = [];
  let values = 0, version;
  for (const p of await plan(part)) {
    if (part === "urls") { for (const u of urls(p)) console.log(HOST + u); continue; }
    const mine = new Map((await table(p.sheet)).map((r) => [r("#"), r])), texts = p.texts && new Map((await table(p.texts)).map((r) => [r("#"), r("Description")]));
    const seen = new Set();
    for (const u of urls(p)) {
      const res = await fetch(HOST + u, { redirect: "error", signal: AbortSignal.timeout(30_000) });
      if (!res.ok) throw new Error(`XIVAPI answered ${res.status} for ${p.sheet}`);
      const got = await res.json();
      version ??= got.version;
      for (const row of got.rows) {
        const id = String(row.row_id), m = mine.get(id), name = `${p.sheet} ${id}${p.fields.Name ? ` (${m?.("Name")})` : ""}`;
        seen.add(+id);
        for (const [column, field] of Object.entries(p.fields)) {
          const [f, place] = [field].flat(), theirs = place === undefined ? row.fields[f] : row.fields[f]?.[place];
          values++;
          if (theirs === undefined) problems.push(`${name}: XIVAPI gave no ${column}`);
          else if (text(theirs) !== text(m(column))) problems.push(`${name}: ${column} is ${m(column)} here, ${theirs} at XIVAPI`);
        }
        if (texts) { values++; if (words(row.transient?.Description) !== words(texts.get(id))) problems.push(`${name}: the description differs\n    here:   ${texts.get(id)}\n    XIVAPI: ${row.transient?.Description}`); }
      }
      await new Promise((r) => setTimeout(r, HOST.startsWith("https") ? 200 : 0)); // be gentle, it's a free service
    }
    const missing = p.rows.filter((r) => !seen.has(r));
    if (missing.length) problems.push(`${p.sheet}: XIVAPI didn't return ${missing.join(", ")}`);
    console.log(`${p.sheet}: ${seen.size} rows compared`);
  }
  if (part !== "urls") { console.log(problems.length ? `\n${problems.length} differences:\n  ${problems.join("\n  ")}` : `\nAll ${values.toLocaleString("en")} values match XIVAPI (version ${version}).`); if (problems.length) process.exitCode = 1; }
}
