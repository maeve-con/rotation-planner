import { describe, expect, it } from "vitest";
import { DEFAULT_GEAR, GEAR_LIBRARY, JOBS } from "../src/data";
import { damageModel } from "../src/engine/damage";
import { allowed, bestFirst, cleanRelic, pointsLeft, spend, startRelic, subLimit, CLANS, raiseRelic, gearTotals, itemTotals, socketsOf, wear, withTotals } from "../src/engine/gear";
import type { Build } from "../src/engine/types";
import { addRow, newPlan, removeRow } from "../src/state";
import { parseGearLink, readEtro, readXivgear } from "../src/gearLinks";

const JOB = JOBS.DRK!, LIB = GEAR_LIBRARY.DRK!;
const etro = (id: string) => ({
  jobAbbrev: "DRK", name: id, level: 100, clan: 12, clanName: "Xaela", food: 702, weapon: 49492, head: 49271, body: 49272, hands: 49273, legs: 49274, feet: 49275, ears: 49306, neck: 49311, wrists: 49316, fingerL: 49321, fingerR: 49321, relics: null,
});
const five = (...ids: number[]) => Object.fromEntries(ids.map((x, i) => [i + 1, x]));
const DH = 41771, CRT = 41772, DET = 41773, SKS = 41781, dh = 41758, crt = 41759, det = 41760, ten = 41761, sks = 41768;

describe("gear stats", () => {
  it("matches Xivgear for the default set", () => {
    const g = DEFAULT_GEAR[0]!, t = gearTotals(LIB, JOB, g.build!);
    expect(t.stats).toEqual(g.stats);
    expect([t.weaponDamage, t.weaponDelayMs, t.racialBonus, t.empty]).toEqual([158, 2960, 3, []]);
  });
  // Both are real Etro sets with crafted gear and overmelds. The totals are the ones Etro shows,
  // except strength: Etro includes the 5% party bonus (6187), PPDP adds it later.
  it("matches Etro for a 2.50 crafted set", () => {
    const r = readEtro({ ...etro("a"), materia: {
      49271: five(DH, DH, DH, dh, dh), 49272: five(DH, DH, DH, det, det), 49273: five(CRT, CRT, CRT, crt, crt), 49274: five(CRT, CRT, DH, dh, dh), 49275: five(DH, DH, DH, dh, dh),
      49306: five(DH, DH, dh, dh, dh), 49311: five(CRT, DH, dh, dh, dh), 49316: five(DH, DH, dh, dh, dh), 49492: five(DH, DH), "49321L": five(DH, DH, dh, dh, dh), "49321R": five(DH, DH, dh, ten, ten),
    } }, LIB, "The Lost");
    const t = gearTotals(LIB, JOB, r.build);
    expect(t.stats).toEqual({ main: 5893, crit: 3463, determination: 2327, directHit: 1896, skillSpeed: 420, tenacity: 1319 });
    expect(Math.floor(t.stats.main * 1.05)).toBe(6187);
    expect([t.weaponDamage, t.ilvl, r.build.clan]).toEqual([154, 770, "Xaela"]);
  });
  it("matches Etro for a 2.46 crafted set", () => {
    const r = readEtro({ ...etro("b"), materia: {
      49271: five(DH, DH, DH, dh, dh), 49272: five(DH, DH, DET, dh, det), 49273: five(CRT, CRT, CRT, crt, crt), 49274: five(CRT, DH, DH, dh, dh), 49275: five(SKS, SKS, SKS, sks, dh),
      49306: five(DH, DH, dh, dh, dh), 49311: five(CRT, DH, dh, dh, dh), 49316: five(DH, DH, dh, dh, dh), 49492: five(DET, DET), "49321L": five(DH, DH, dh, dh, dh), "49321R": five(SKS, SKS, dh, ten, ten),
    } }, LIB, "The Lost");
    expect(gearTotals(LIB, JOB, r.build).stats).toEqual({ main: 5893, crit: 3409, determination: 2471, directHit: 1518, skillSpeed: 708, tenacity: 1319 });
  });
  it("wastes materia past an item's limit", () => {
    const head = itemTotals(LIB, { id: 49680, materia: [CRT, DH] })!;
    expect(head.stats.crit).toBe(head.item.cap);
    expect(head.wasted).toBe(54);
  });
  it("only allows big materia up to the first overmeld slot", () => {
    const m = LIB.materia.find((x) => x.id === DH)!, small = LIB.materia.find((x) => x.id === dh)!;
    const crafted = LIB.items.find((x) => x.id === 49271)!, tome = LIB.items.find((x) => x.id === 49604)!;
    expect([0, 1, 2, 3, 4, 5].map((i) => allowed(crafted, i, m))).toEqual([true, true, true, false, false, false]);
    expect(allowed(crafted, 4, small)).toBe(true);
    expect([0, 1, 2].map((i) => allowed(tome, i, m))).toEqual([true, true, false]);
  });
  it("keeps materia when swapping, and never wears two of a unique ring", () => {
    const b = DEFAULT_GEAR[0]!.build!, left = LIB.items.find((x) => x.id === b.items.ringLeft!.id)!;
    const swapped = wear(LIB, b, "ringRight", left);
    expect(swapped.items.ringRight).toEqual({ id: left.id, materia: b.items.ringRight!.materia });
    expect(swapped.items.ringLeft).toBeUndefined();
    const crafted = LIB.items.find((x) => x.id === 49321)!;
    const both = wear(LIB, wear(LIB, b, "ringLeft", crafted), "ringRight", crafted);
    expect([both.items.ringLeft?.id, both.items.ringRight?.id]).toEqual([49321, 49321]);
  });
  it("picks relic stats like the game: two full, one small", () => {
    const rule = LIB.items.find((x) => x.id === 51010)!.relic!;
    expect(rule).toEqual({ stats: ["crit", "determination", "tenacity", "skillSpeed"], large: 447, small: 108 });
    const step = (now: object, s: Parameters<typeof raiseRelic>[2]) => raiseRelic(rule, now, s) as Record<string, number>;
    const three = step(step(step({}, "crit"), "determination"), "tenacity");
    expect(three).toEqual({ crit: 447, determination: 447, tenacity: 108 });
    expect(step(three, "skillSpeed")).toMatch(/3 stats/);
    expect(step(three, "tenacity")).toMatch(/already full/);
    expect(step(three, "crit")).toMatch(/already at its highest/);
    expect(step({ ...three, crit: 0 }, "tenacity")).toEqual({ crit: 0, determination: 447, tenacity: 447 });
    expect(step({ ...three, crit: 0 }, "skillSpeed")).toEqual({ crit: 0, determination: 447, tenacity: 108, skillSpeed: 447 });
  });
  it("Shadowbringers relics have points to spread, with a limit per stat", () => {
    const blade = LIB.items.find((x) => x.name === "Blade's Justice")!, rule = blade.relic!;
    expect(rule).toEqual({ stats: ["crit", "determination", "tenacity", "skillSpeed"], large: 210, total: 468 });
    const full = spend(rule, spend(rule, spend(rule, {}, "crit", 999), "determination", 210), "tenacity", 210);
    expect(full).toEqual({ crit: 210, determination: 210, tenacity: 48 });
    expect([pointsLeft(rule, full), spend(rule, full, "skillSpeed", 5).skillSpeed, spend(rule, full, "crit", 100).crit]).toEqual([0, 0, 100]);
    expect(cleanRelic(rule, { crit: 300, determination: 200, tenacity: 100, directHit: 50 })).toEqual({ crit: 210, determination: 200, tenacity: 58 });
    // In UWU only 136 of a stat counts, so three stats fit.
    expect(subLimit(LIB, blade, 375)).toBe(136);
    expect(itemTotals(LIB, { id: blade.id, materia: [], relic: full }, 375)!.stats).toMatchObject({ crit: 136, determination: 136, tenacity: 48 });
  });
  it("the Shadowbringers points split over Paladin's sword and shield like the published sets", () => {
    const of = (name: string) => GEAR_LIBRARY.PLD!.items.find((x) => x.name === name)!;
    expect([of("Blade's Honor").relic!.total, of("Blade's Fortitude").relic!.total]).toEqual([87 + 91 + 65 + 91, 36 + 36 + 26 + 36]);
  });
  it("switching between relics keeps your order of stats", () => {
    const of = (name: string) => LIB.items.find((x) => x.name === name)!, phantom = { crit: 447, determination: 108, tenacity: 447 };
    expect(startRelic(of("Mandervillous Greatsword").relic!, phantom)).toEqual({ crit: 306, tenacity: 306, determination: 72 });
    expect(startRelic(of("Blade's Justice").relic!, phantom, 136)).toEqual({ crit: 136, tenacity: 136, determination: 136 });
    // From a normal weapon, its two stats and the next best one.
    expect(startRelic(of("Blade's Justice").relic!, { crit: 300, skillSpeed: 200 }, 136)).toEqual({ crit: 136, skillSpeed: 136, determination: 136 });
    expect(startRelic(of("Blade's Justice").relic!, {})).toEqual({});
  });
  it("Paladin has a shield, and its weapon doesn't count twice", () => {
    const g = DEFAULT_GEAR.find((x) => x.job === "PLD")!, lib = GEAR_LIBRARY.PLD!, t = gearTotals(lib, JOBS.PLD!, g.build!);
    expect([t.empty, t.ilvl, g.weaponDelayMs]).toEqual([[], 790, 2240]);
    // 440 base, 3 for the clan, 847 from sword and shield, the rest from armour that the other tanks wear too
    expect(t.stats.main).toBe(440 + 3 + 847 + 5160);
    expect(gearTotals(LIB, JOB, { clan: "Raen", food: null, items: {} }).empty).not.toContain("offhand");
  });
  it("handles an empty build", () => {
    const t = gearTotals(LIB, JOB, { clan: "Raen", food: null, items: {} });
    expect(t.stats).toEqual({ main: 461, crit: 420, determination: 440, directHit: 420, skillSpeed: 420, tenacity: 420 });
    expect(t.empty).toHaveLength(11);
  });
  it("has sane library data", () => {
    expect(new Set(LIB.items.map((x) => x.id)).size).toBe(LIB.items.length);
    for (const x of LIB.items) { expect(x.cap, x.name).toBeGreaterThan(0); expect(Math.max(...Object.entries(x.stats).filter(([k]) => k !== "main").map(([, v]) => v), 0), x.name).toBeLessThanOrEqual(x.cap); }
    expect(LIB.materia.filter((m) => !m.to)).toHaveLength(10);
    for (const x of LIB.items.filter((i) => i.sockets)) expect(LIB.materia.filter((m) => allowed(x, 0, m)), x.name).toHaveLength(10);
    expect(CLANS).toHaveLength(16);
  });
});

const ID = "d1f62921-5a1d-4e87-b6eb-5739ae6ffa55";
describe("gear links", () => {
  it("reads every kind of link", () => {
    for (const l of [`https://xivgear.app/?page=sl|${ID}`, `https://xivgear.app/?page=embed|sl|${ID}`, `https://xivgear.app/?page=embed%7Csl%7C${ID}`, `https://xivgear.app/sl/${ID}`, `https://share.xivgear.app/share/${ID}`, `  xivgear.app/?page=sl|${ID}&onlySetIndex=2 `])
      expect(parseGearLink(l), l).toMatchObject({ kind: "xivgear", id: ID });
    expect(parseGearLink(`https://xivgear.app/?page=sl|${ID}&onlySetIndex=2`)?.only).toBe(2);
    expect(parseGearLink("https://xivgear.app/?page=bis|drk|current")).toEqual({ kind: "xivgear-bis", id: "drk/current" });
    for (const l of [`https://etro.gg/gearset/${ID}`, `https://etro.gg/embed/gearset/${ID}`]) expect(parseGearLink(l), l).toEqual({ kind: "etro", id: ID });
  });
  it("refuses anything else", () => {
    for (const l of ["", "hello", ID, `https://evil.example/sl/${ID}`, `https://xivgear.app.evil.example/sl/${ID}`, `https://evil.example/?x=https://xivgear.app/sl/${ID}`, `https://etro.gg@evil.example/gearset/${ID}`, "https://xivgear.app/?page=bis|..|..", "https://xivgear.app/?page=bis|drk|a/../../b", "https://etro.gg/gearset/not-an-id", "javascript:alert(1)"])
      expect(parseGearLink(l), l).toBeNull();
  });
  const item = (id: number, ...m: number[]) => ({ id, materia: m.map((x) => ({ id: x, locked: false })) });
  it("reads a single Xivgear set", () => {
    const [r] = readXivgear({ name: "One", job: "DRK", level: 100, race: "The Lost", food: 49240, items: { Weapon: { id: 51010, materia: [], relicStats: { crit: 447, dhit: 0, tenacity: 108, determination: 447, skillspeed: 0 } }, Hand: item(49682, CRT, -1), RingLeft: item(49730, CRT, DH) } }, LIB, "Raen");
    expect(r!.build).toEqual({ clan: "The Lost", food: 49240, items: { weapon: { id: 51010, materia: [], relic: { crit: 447, determination: 447, tenacity: 108 } }, hands: { id: 49682, materia: [CRT, 0] }, ringLeft: { id: 49730, materia: [CRT, DH] } } } satisfies Build);
    expect(r!.notes).toEqual([]);
  });
  it("reads a sheet, skipping its dividers", () => {
    const sets = readXivgear({ name: "Sheet", job: "DRK", level: 100, race: "Xaela", sets: [{ name: "Title", isSeparator: true, items: {} }, { name: "A", items: { Head: item(49680, DH) } }, { name: "B", items: {}, food: 1 }] }, LIB, "Raen");
    expect(sets.map((s) => s.name)).toEqual(["A", "B"]);
    expect(sets[0]!.build.clan).toBe("Xaela");
    expect(sets.map((s) => s.index)).toEqual([1, 2]);
  });
  it("says what it couldn't use", () => {
    const [r] = readXivgear({ name: "One", job: "DRK", level: 100, ilvlSync: 735, food: 5, items: { Head: item(123, DH), Body: item(49604, 999) } }, LIB, "Raen");
    expect(r!.build).toEqual({ clan: "Raen", food: null, items: { body: { id: 49604, materia: [0] } } });
    expect(r!.notes.join(" ")).toMatch(/head/i);
    expect(r!.notes.join(" ")).toMatch(/735/);
    expect(r!.notes.join(" ")).toMatch(/food/i);
    expect(r!.notes.join(" ")).toMatch(/materia/i);
  });
  it("drops relic stats the game doesn't offer", () => {
    const [r] = readXivgear({ name: "One", job: "DRK", level: 100, items: { Weapon: { id: 51010, materia: [], relicStats: { dhit: 447, crit: 447, determination: 300 } } } }, LIB, "Raen");
    expect(r!.build.items.weapon!.relic).toEqual({ crit: 447 });
    expect(r!.notes.join()).toMatch(/relic/);
  });
  it("reads sets made for lower levels, and refuses other jobs and nonsense", () => {
    expect(() => readXivgear({ name: "x", job: "WAR", level: 100, items: {} }, LIB, "Raen")).toThrow(/WAR/);
    expect(readXivgear({ name: "x", job: "DRK", level: 90, items: {} }, LIB, "Raen")[0]!.name).toBe("x");
    for (const x of [null, 5, "x", [], {}, { job: "DRK", level: 100, items: 5 }, { job: "DRK", level: 100, sets: [] }]) expect(() => readXivgear(x, LIB, "Raen")).toThrow();
    expect(() => readEtro({ jobAbbrev: "DRK" }, LIB, "Raen")).toThrow();
  });
  it("adds the relic from Etro", () => {
    const r = readEtro({ ...etro("c"), weapon: null, relics: { weapon: ID }, materia: null }, LIB, "Raen", { weapon: { baseItem: { id: 51010 }, param0: 27, param0Value: 447, param1: 44, param1Value: 447, param2: 19, param2Value: 108, param3: null } });
    expect(r.build.items.weapon).toEqual({ id: 51010, materia: [], relic: { crit: 447, determination: 447, tenacity: 108 } });
  });
});

describe("removing rows", () => {
  const two = addRow()(newPlan("f", "g", "7.5")), names = (p: typeof two) => p.rows.map((r) => r.label);
  it("calls the last row Rotation A", () => expect(names(removeRow(two.rows[0]!.id)(two))).toEqual(["Rotation A"]));
  it("keeps a name you gave it", () => {
    const own = { ...two, rows: [two.rows[0]!, { ...two.rows[1]!, label: "Greedy" }] };
    const left = removeRow(own.rows[0]!.id)(own);
    expect(names(left)).toEqual(["Greedy"]);
    expect(names(removeRow(left.rows[0]!.id)(left))).toEqual(["Rotation A"]);
  });
  it("leaves the others alone while there are more", () => {
    const three = addRow()(two);
    expect(names(removeRow(three.rows[0]!.id)(three))).toEqual(["Rotation B", "Rotation C"]);
  });
});

it("the item list: best damage first at the same item level, then more materia slots", () => {
  const lib = GEAR_LIBRARY.SAM!, job = JOBS.SAM!, set = DEFAULT_GEAR.find((g) => g.id === "sam-bis-214")!, build = set.build!;
  const at = (b: typeof build) => damageModel(withTotals(lib, job, set, b), job, 5).hit(100, "direct");
  const weapons = lib.items.filter((x) => x.jobs?.includes("SAM") && x.ilvl >= 790 && x.slot === "weapon");
  const sorted = bestFirst(weapons, (x) => at(x.id === build.items.weapon!.id ? build : wear(lib, build, "weapon", x)), socketsOf);
  // Relic, Ultimate (3 slots), Savage (2 slots), then the next item level.
  expect(sorted.slice(0, 3).map((x) => x.name)).toEqual(["Phantom Blade Occultum", "Palazzo Diamond Katana", "Grand Champion's Blade"]);
  expect(sorted.map((x) => x.ilvl)).toEqual([...sorted.map((x) => x.ilvl)].sort((a, b) => b - a));
});
