import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import credits from "../data/credits.json";
import { DEFAULT_GEAR, defaultGear, GEAR_LIBRARY, jobAt, JOBS, PRESET_FIGHTS } from "../src/data";
import { damageModel } from "../src/engine/damage";
import { allowed, gearTotals, isOffered, itemTotals, socketsOf, syncedSet, syncLevel } from "../src/engine/gear";
import { convert } from "../tools/build-bis.mjs";

const fru = PRESET_FIGHTS.find((f) => f.id === "fru")!, umad = PRESET_FIGHTS.find((f) => f.id === "umad")!, dsr = PRESET_FIGHTS.find((f) => f.id === "dsr")!;
const LIBS = Object.values(GEAR_LIBRARY);

describe("item level sync", () => {
  it("has limits that match real gear of that item level", () => {
    let checked = 0;
    for (const lib of LIBS) for (const [level, sync] of Object.entries(lib.sync)) for (const x of lib.items) {
      if (x.ilvl !== +level || x.relic) continue;
      const [main, sub] = sync.caps[x.oneHanded ? "oneHanded" : x.slot]!, { main: own, ...subs } = x.stats;
      expect([x.name, own, Math.max(...Object.values(subs))]).toEqual([x.name, main, sub]);
      if (x.weaponDamage) expect([x.name, x.weaponDamage]).toEqual([x.name, sync.weaponDamage]);
      checked++;
    }
    expect(checked).toBeGreaterThan(50);
  });
  it("applies in every fight that has an item level", () => {
    const lib = GEAR_LIBRARY.DRK!;
    expect([syncLevel(lib, fru), syncLevel(lib, umad), syncLevel(lib, dsr), syncLevel(lib, {})]).toEqual([735, 795, 605, undefined]);
  });
  it("drops materia and cuts stats on newer gear, and leaves the rest alone", () => {
    const lib = GEAR_LIBRARY.DRK!, set = DEFAULT_GEAR.find((g) => g.id === defaultGear("DRK", "umad"))!;
    for (const b of Object.values(set.build!.items)) {
      const t = itemTotals(lib, b, 735)!;
      if (t.item.ilvl > 735) expect(t.stats).toEqual(itemTotals(lib, { ...b, materia: [] }, 735)!.stats);
      else expect(t).toEqual(itemTotals(lib, b));
    }
    const s = syncedSet(lib, JOBS.DRK!, set, 735);
    expect([s.stats.main, s.weaponDamage, s.stats.crit, s.stats.determination]).toEqual([4946, 146, 3097, 2960]);
    expect(syncedSet(lib, JOBS.DRK!, set, 795)).toEqual(set);
    expect(gearTotals(lib, JOBS.DRK!, set.build!, 735).ilvl).toBeLessThanOrEqual(735);
  });
  it("leaves typed sets as they are", () => {
    const typed = { ...DEFAULT_GEAR[0]!, build: undefined };
    expect(syncedSet(GEAR_LIBRARY.DRK!, JOBS.DRK!, typed, 735)).toBe(typed);
  });
});
describe("fight presets", () => {
  it("every job has one for FRU, with every slot and used materia socket filled", () => {
    for (const job of Object.keys(JOBS)) {
      const lib = GEAR_LIBRARY[job]!, mine = DEFAULT_GEAR.filter((g) => g.job === job && g.fight === "fru");
      // Nobody has published one for Black Mage, so PPDP works it out.
      if (job === "BLM") expect(defaultGear(job, "fru")).toBe("blm-fru-best");
      expect(mine.length, job).toBeGreaterThan(0);
      expect(defaultGear(job, "fru")).toBe(mine[0]!.id);
      expect(DEFAULT_GEAR.find((g) => g.id === defaultGear(job, "umad"))!.fight).toBeUndefined();
      for (const g of mine) {
        expect([g.name, gearTotals(lib, JOBS[job]!, g.build!, 735).empty]).toEqual([g.name, []]);
        for (const b of Object.values(g.build!.items)) { const x = lib.items.find((i) => i.id === b.id)!; if (x.ilvl <= 735) expect([g.name, x.name, b.materia.filter(Boolean).length]).toEqual([g.name, x.name, socketsOf(x)]); }
      }
    }
    expect(new Set(DEFAULT_GEAR.map((g) => g.id)).size).toBe(DEFAULT_GEAR.length);
  });
  it("every job has the best set for each older fight, and it beats its usual set there", () => {
    for (const fight of PRESET_FIGHTS.filter((f) => f.levelSync < 100)) for (const code of Object.keys(JOBS)) {
      const lib = GEAR_LIBRARY[code]!, job = jobAt(code, fight.levelSync), to = syncLevel(lib, fight)!, at = (id: string) => syncedSet(lib, job, DEFAULT_GEAR.find((g) => g.id === id)!, to);
      const best = defaultGear(code, fight.id), damage = (id: string) => damageModel(at(id), job, 5).hit(1000, "direct");
      expect(best).toBe(`${code.toLowerCase()}-${fight.id}-best`);
      expect(gearTotals(lib, job, at(best).build!, to)).toMatchObject({ empty: [], ilvl: expect.any(Number) });
      expect(gearTotals(lib, job, at(best).build!, to).ilvl).toBeLessThanOrEqual(to);
      expect(damage(best), best).toBeGreaterThan(damage(defaultGear(code, "umad")));
      expect(damage(best), best).toBeGreaterThan(damage(`${code.toLowerCase()}-${fight.id}-no-relic`));
      // Only materia the game lets you put there.
      for (const b of Object.values(at(best).build!.items)) { const x = lib.items.find((i) => i.id === b.id)!; b.materia.forEach((id, i) => { if (id) expect([x.name, i, allowed(x, i, lib.materia.find((m) => m.id === id)!)]).toEqual([x.name, i, true]); }); }
      const { ringLeft, ringRight } = at(best).build!.items;
      if (ringLeft!.id === ringRight!.id) expect(lib.items.find((x) => x.id === ringLeft!.id)!.unique, best).toBeFalsy();
    }
  });
  it("offers older gear only in the fights it was current in", () => {
    const lib = GEAR_LIBRARY.DRK!, old = lib.items.find((x) => x.ilvl === 630)!;
    expect([isOffered(old), isOffered(old, 735), isOffered(old, 635), isOffered(old, 605), isOffered(lib.items[0]!, 375)]).toEqual([false, false, true, false, true]);
  });
  it("offers Shadowbringers and Endwalker relics in every fight that lowers them", () => {
    const at = (job: string, sync?: number) => [...new Set(GEAR_LIBRARY[job]!.items.filter((x) => x.relic && isOffered(x, sync)).map((x) => x.ilvl))];
    expect([at("DRG"), at("DRG", 735), at("DRG", 635), at("DRG", 605), at("DRG", 475), at("DRG", 345)]).toEqual([[795], [795], [795, 665, 645], [795, 665, 645], [795, 665, 645, 535, 515], [795, 665, 645, 535, 515]]);
    // These jobs came later than the weapons.
    expect([at("RPR", 375), at("VPR", 375), at("PCT", 375)]).toEqual([[795, 665, 645], [795], [795]]);
  });
  it("has a set with an older relic for every job that has one", () => {
    const names = (job: string, fight: string) => DEFAULT_GEAR.filter((g) => g.job === job && g.fight === fight).map((g) => g.name.replace(/^\S+ \S+ /, ""));
    expect([names("DRK", "uwu"), names("DRK", "top"), names("RPR", "ucob"), names("PCT", "tea")]).toEqual([["Blade's relic", "Phantom relic", "no relic"], ["Phantom relic", "Manderville relic", "no relic"], ["Phantom relic", "Manderville relic", "no relic"], ["Phantom relic", "no relic"]]);
  });
  it("stops when a list changes", () => {
    const sheet = { job: "DRK", ilvlSync: 735, sets: [{ name: "New", items: {}, food: 1 }] };
    expect(() => convert(sheet, "fru", "DRK", [["Old", "x"]], GEAR_LIBRARY.DRK, 735)).toThrow(/no set called "Old"/);
    expect(() => convert(sheet, "fru", "DRK", [["New", "x"]], GEAR_LIBRARY.DRK, 735)).toThrow(/food 1/);
    expect(() => convert(sheet, "fru", "WAR", [], GEAR_LIBRARY.WAR, 735)).toThrow(/list is for DRK/);
  });
});
it("credits everyone in both places", () => {
  const md = readFileSync("CREDITS.md", "utf8"), text = readFileSync("src/assets/licenses.txt", "utf8");
  for (const c of credits.flatMap((g) => g.items)) expect(md).toContain(`[${c.name}](${c.url}) | ${c.for} |`);
  for (const l of ["React, React DOM", "Zod", "Tauri", "SIL OPEN FONT LICENSE", "Apache License"]) expect(text).toContain(l);
});
