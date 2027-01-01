// Gear presets for fights that sync gear, from the lists behind Xivgear's own BiS pages:
//   npm run build-bis
// https://github.com/xiv-gear-planner/static-bis-sets, kept by The Balance's job guides.
// Items, materia and food have to be in the gear library, or this stops and says what's missing.
import { readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { bisSource, get, root } from "./sources.mjs";

/** fight -> job -> which sets of its list to include: [name in the list, name in PPDP, which one if several share the name]. The first is the fight's default. */
export const PRESETS = {
  fru: {
    PLD: [["2.50 - Relic Sword", "2.50 relic"], ["2.50 - FRU Sword", "2.50 FRU weapon"]],
    WAR: [["7.55 BiS - Relic", "2.50 relic"], ["7.55 BiS - Fru Axe", "2.50 FRU weapon"], ["7.55 BiS - Savage Axe", "2.50 Savage weapon"]],
    DRK: [["FRU 2.50 BiS (Relic)", "2.50 relic"], ["FRU 2.50 BiS (Dark Horse Greatsword)", "2.50 Savage weapon"], ["FRU  2.46 BiS (Relic)", "2.46 relic"], ["FRU 2.46 BiS (Dark Horse Greatsword)", "2.46 Savage weapon"]],
    GNB: [["2.50", "2.50 relic", 0], ["2.45", "2.45 relic", 0], ["2.40", "2.40 relic", 0], ["2.50", "2.50 Savage weapon", 1], ["2.45", "2.45 Savage weapon", 1], ["2.40", "2.40 Savage weapon", 1]],
    DRG: [["7.3 FRU BiS", "2.50 FRU weapon"]],
    MNK: [["1.94 - Relic / Mistic", "1.94 relic"], ["1.93 - Relic / Mistic", "1.93 relic"], ["1.94 - Savage", "1.94 Savage weapon"], ["1.93 - Savage", "1.93 Savage weapon"]],
    SAM: [["FRU 7.5 | 2.14 relic", "2.14 relic"], ["FRU 7.5 | 2.17 relic", "2.17 relic"], ["FRU 7.4 | 2.14 fru weapon", "2.14 FRU weapon"], ["FRU 7.4 | 2.17 fru weapon", "2.17 FRU weapon"]],
    NIN: [["Relic", "2.12 relic"], ["FRU Weapon", "2.12 FRU weapon"]],
    VPR: [["2.12 7.55 Relic", "2.12 relic"], ["2.10 7.55 Relic", "2.10 relic"], ["2.12 FRU Weapon", "2.12 FRU weapon"], ["2.10 FRU Weapon", "2.10 FRU weapon"], ["2.12 Savage Weapon", "2.12 Savage weapon"]],
    MCH: [["Relic Weapon (795) - FRU BIS", "2.50 relic"], ["Ultimate Weapon (735) - FRU BIS", "2.50 FRU weapon"]],
    DNC: [["Relic (795) Weapon - FRU BiS", "2.50 relic"], ["Ultimate Weapon - FRU BiS", "2.50 FRU weapon"], ["Savage Weapon - FRU BiS", "2.50 Savage weapon"]],
    BRD: [["FRU BiS - Relic Bow", "2.49 relic"], ["FRU BiS - FRU bow", "2.49 FRU weapon"], ["FRU BiS - Dark Horse Bow", "2.49 Savage weapon"]],
    RDM: [["2.50 Relic Weapon", "2.50 relic"], ["2.50 FRU Weapon", "2.50 FRU weapon"], ["2.50 Savage Weapon", "2.50 Savage weapon"], ["2.49 Relic Weapon", "2.49 relic"], ["2.48 Relic Weapon", "2.48 relic"]],
    PCT: [["2.50 Relic Weapon", "2.50 relic"], ["2.50 FRU Weapon", "2.50 FRU weapon"], ["2.50 Savage Weapon", "2.50 Savage weapon"], ["2.49 Relic Weapon", "2.49 relic"], ["2.48 Relic Weapon", "2.48 relic"]],
    SMN: [["7.55 – 2.48 - Relic Weapon", "2.48 relic"], ["7.05 – 2.48 - FRU Weapon", "2.48 FRU weapon"], ["7.05 – 2.48 - Savage Weapon", "2.48 Savage weapon"], ["7.55 – 2.47 - Relic Weapon", "2.47 relic"], ["7.55 – 2.46 - Relic Weapon", "2.46 relic"]],
    RPR: [["2.49 FRU BiS - i795 Relic", "2.49 relic"], ["2.49 FRU Weapon", "2.49 FRU weapon"], ["2.49 FRU BiS - Savage Weapon", "2.49 Savage weapon"]],
  },
};
/** Xivgear writes some clans differently. */
const CLANS = { "Seekers of the Sun": "Seeker of the Sun", "Keepers of the Moon": "Keeper of the Moon", Helion: "Helions" };
const SLOTS = { Weapon: "weapon", OffHand: "offhand", Head: "head", Body: "body", Hand: "hands", Legs: "legs", Feet: "feet", Ears: "ears", Neck: "neck", Wrist: "wrists", RingLeft: "ringLeft", RingRight: "ringRight" };
const STATS = { crit: "crit", dhit: "directHit", determination: "determination", skillspeed: "skillSpeed", spellspeed: "skillSpeed", tenacity: "tenacity" };

export function convert(sheet, fight, job, wanted, lib, itemLevel) {
  if (sheet.job !== job || sheet.ilvlSync !== itemLevel) throw new Error(`${job} ${fight}: the list is for ${sheet.job} at item level ${sheet.ilvlSync}, not ${itemLevel}`);
  const items = new Set(lib.items.map((x) => x.id)), materia = new Set(lib.materia.map((x) => x.id)), food = new Set(lib.food.map((x) => x.id));
  return wanted.map(([from, name, nth = 0]) => {
    const s = sheet.sets.filter((x) => !x.isSeparator && x.name.trim() === from)[nth];
    if (!s) throw new Error(`${job} ${fight}: no set called "${from}" anymore. It has: ${sheet.sets.filter((x) => !x.isSeparator).map((x) => JSON.stringify(x.name)).join(", ")}`);
    const unknown = [...Object.values(s.items).flatMap((v) => [...(items.has(v.id) ? [] : [`item ${v.id}`]), ...v.materia.filter((m) => m.id > 0 && !materia.has(m.id)).map((m) => `materia ${m.id}`)]), ...(food.has(s.food) ? [] : [`food ${s.food}`])];
    if (unknown.length) throw new Error(`${job} ${fight}, "${from}": not in the gear library: ${unknown.join(", ")}`);
    return {
      id: `${job.toLowerCase()}-${fight}-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`, name: `${fight.toUpperCase()} ${name}`, job, fight, sourceUrl: `https://xivgear.app/?page=bis|${job.toLowerCase()}|ultimate|${fight}`,
      build: {
        clan: CLANS[sheet.race] ?? sheet.race ?? (["NIN", "VPR", "MCH", "BRD", "DNC"].includes(job) ? "Rava" : ["RDM", "PCT", "SMN", "BLM"].includes(job) ? "Midlander" : "The Lost"), food: s.food,
        items: Object.fromEntries(Object.entries(s.items).map(([slot, v]) => {
          const relic = Object.fromEntries(Object.entries(v.relicStats ?? {}).filter(([k, n]) => STATS[k] && n > 0).map(([k, n]) => [STATS[k], n]));
          return [SLOTS[slot], { id: v.id, materia: v.materia.map((m) => Math.max(0, m.id)), ...(v.relicStats ? { relic } : {}) }];
        })),
      },
    };
  });
}

if (process.argv[1]?.endsWith("build-bis.mjs")) {
  const libs = await Promise.all((await readdir(join(root, "data", "gear"))).filter((f) => /^library-\w+\.json$/.test(f)).map(async (f) => JSON.parse(await readFile(join(root, "data", "gear", f), "utf8"))));
  for (const [fight, jobs] of Object.entries(PRESETS)) {
    const { itemLevelSync } = JSON.parse(await readFile(join(root, "data", "fights", `${fight}.json`), "utf8")), out = [];
    for (const [job, wanted] of Object.entries(jobs)) {
      const { gearClass } = JSON.parse(await readFile(join(root, "data", "jobs", `${job.toLowerCase()}.reborn.json`), "utf8"));
      out.push(...convert(JSON.parse(await get(bisSource(job, fight))), fight, job, wanted, libs.find((l) => l.gearClass === gearClass), itemLevelSync));
    }
    await writeFile(join(root, "data", "gear", `bis-${fight}.json`), `[\n${out.map((s) => "  " + JSON.stringify(s)).join(",\n")}\n]\n`);
    console.log(`${fight}: ${out.length} sets for ${Object.keys(jobs).join(", ")}`);
  }
}
