import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import credits from "../data/credits.json";
import { DEFAULT_GEAR, defaultGear, GEAR_LIBRARY, JOBS, PRESET_FIGHTS } from "../src/data";
import { gearTotals, itemTotals, socketsOf, syncedSet, syncLevel } from "../src/engine/gear";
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
  it("only applies where the level is right too", () => {
    const lib = GEAR_LIBRARY.DRK!;
    expect([syncLevel(lib, fru), syncLevel(lib, umad), syncLevel(lib, dsr), syncLevel(lib, { levelSync: 100 })]).toEqual([735, 795, undefined, undefined]);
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
      // Nobody has published one for Black Mage, so it starts with its usual set, synced.
      if (job === "BLM") { expect([mine.length, defaultGear(job, "fru")]).toEqual([0, "blm-bis-214"]); continue; }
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
