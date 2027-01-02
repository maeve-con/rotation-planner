import { expect, test } from "vitest";
import { DEFAULT_GEAR, jobAt, JOBS, PRESET_FIGHTS } from "../src/data";
import { simulate, totals } from "../src/engine/simulate";
import { dpsSpread } from "../src/engine/luck";
import { critFactor } from "../src/engine/damage";
import { buffEffect, buffsFor, buffStats, movedUse, PARTY_BUFFS, partyWindows, repeats } from "../src/engine/partyBuffs";
import { setKillTime, withKillTimes } from "../src/engine/killTimes";
import { PlanSchema, type Fight, type PartyUse } from "../src/engine/types";
import { partyFromLog, type LogReport } from "../src/logRow";
import { partyUses } from "../tools/party-uses.mjs";
import { addRow, copyParty, dropParty, newPlan, putParty, removeRow } from "../src/state";
import { FROM_ZERO } from "./settings";

const dummy = PRESET_FIGHTS.find((f) => f.id.includes("dummy"))!, tea = withKillTimes(PRESET_FIGHTS.find((f) => f.id === "tea")!);
const use = (buff: string, atMs: number, strength?: number): PartyUse => ({ id: `${buff}${atMs}`, buff, atMs, ...(strength === undefined ? {} : { strength }) });
const run = (code: string, steps: [string, number, number?][], uses: PartyUse[] | undefined, fight: Fight = dummy, level = 100) => {
  const job = jobAt(code, level);
  return simulate({ job, fight, gear: DEFAULT_GEAR.find((g) => g.job === code)!, prepullMs: 0, settings: FROM_ZERO, focus: null, party: uses && partyWindows(uses, job, fight), steps: steps.map(([actionId, atMs, targets], i) => ({ id: `${i}`, actionId, atMs, targets })) });
};
const first = (r: ReturnType<typeof run>) => r.hits.find((h) => h.stepId === "0" && h.kind === "direct")!;

test("without party buffs, or with none placed, nothing changes", () => {
  const steps: [string, number][] = [["hard_slash", 0], ["syphon_strike", 2500], ["souleater", 5000], ["living_shadow", 6000]];
  const plain = run("DRK", steps, undefined), none = run("DRK", steps, []);
  expect(none).toEqual(plain);
  expect(totals(plain, dummy, 60_000).partyDps).toBe(0);
  for (const h of plain.hits) expect(h.alone).toBe(h.damage);
});

test("damage buffs multiply, and only hits pressed while they're up get them", () => {
  const own = first(run("DRK", [["hard_slash", 10_000]], undefined)).damage;
  const at = (...uses: PartyUse[]) => first(run("DRK", [["hard_slash", 10_000]], uses)).damage / own;
  expect(at(use("divination", 5000))).toBeCloseTo(1.06, 9);
  expect(at(use("divination", 5000), use("brotherhood", 6000))).toBeCloseTo(1.06 * 1.05, 9);
  expect(at(use("divination", 11_000))).toBe(1);
  expect(at(use("divination", -10_500))).toBe(1);
  const sim = run("DRK", [["hard_slash", 10_000]], [use("divination", 5000)]), plain = totals(run("DRK", [["hard_slash", 10_000]], undefined), dummy, 20_000), with6 = totals(sim, dummy, 20_000);
  expect(with6.partyPotency).toBeCloseTo(with6.potency - plain.potency, 6);
  expect(with6.partyDps).toBeCloseTo(with6.dps - plain.dps, 6);
  // The same buff twice is one buff.
  expect(at(use("divination", 5000), use("divination", 9000))).toBeCloseTo(1.06, 9);
});

test("critical and direct hit buffs count as chances, and make guaranteed ones stronger", () => {
  const gear = DEFAULT_GEAR.find((g) => g.job === "DRK")!;
  const h = first(run("DRK", [["hard_slash", 10_000]], [use("battle_litany", 5000), use("chain_stratagem", 5000)]));
  expect(h.damage / h.alone).toBeCloseTo(critFactor(gear.stats.crit, { critRate: 0.2 }) / critFactor(gear.stats.crit), 9);
  const d = first(run("DRK", [["hard_slash", 10_000]], [use("devilment", 5000)]));
  expect(d.damage / d.alone).toBeGreaterThan(critFactor(gear.stats.crit, { critRate: 0.2 }) / critFactor(gear.stats.crit) + 0.03);
  const sure = run("SAM", [["gekko", 10_000], ["midare_setsugekka", 20_000]], [use("battle_litany", 5000)]).hits.find((x) => x.stepId === "1");
  if (sure) expect(sure.damage).toBeGreaterThan(sure.alone);
});

test("the luck graph's average is the same as the DPS shown", () => {
  const sim = run("DRK", [["hard_slash", 10_000], ["syphon_strike", 12_500], ["unleash", 15_000]], [use("devilment", 5000), use("dokumori", 5000), use("the_balance", 11_000)]);
  expect(dpsSpread(sim, 30_000)!.average).toBeCloseTo(totals(sim, dummy, 30_000).dps, 6);
});

test("a debuff on the boss only helps against that boss", () => {
  const one = dummy.targets[0]!, pair: Fight = { ...dummy, locks: undefined, targets: [one, { ...one, id: "second" }] }, at = 10_000;
  const hit = (uses?: PartyUse[]) => run("DRK", [["unleash", at, 2]], uses, pair).hits.find((h) => h.stepId === "0" && h.kind === "direct")!;
  const plain = hit();
  if (plain.roll.each.length < 2) throw new Error("Needs two enemies");
  expect(hit([use("brotherhood", at - 5000)]).roll.each.map((x, i) => x / plain.roll.each[i]!)).toEqual([expect.closeTo(1.05, 9), expect.closeTo(1.05, 9)]);
  expect(hit([use("dokumori", at - 5000)]).roll.each.map((x, i) => x / plain.roll.each[i]!)).toEqual([expect.closeTo(1.05, 9), expect.closeTo(1, 9)]);
  const chain = hit([use("chain_stratagem", at - 5000)]);
  expect(chain.damage).toBeGreaterThan(plain.damage);
  expect(chain.roll.each[1]! / chain.roll.each[0]!).toBeLessThan(plain.roll.each[1]! / plain.roll.each[0]!);
});

test("debuffs end with the phase, buffs wait out Temporal Stasis", () => {
  const job = jobAt("DRK", 80), end = tea.phases[0]!.endMs;
  const [d] = partyWindows([use("chain_stratagem", end - 5000)], job, tea), [b] = partyWindows([use("battle_litany", end - 5000)], job, tea);
  expect(d!.endMs).toBeLessThanOrEqual(end);
  expect(b!.endMs).toBeGreaterThan(end);
  const z = tea.freezes![0]!, [held] = partyWindows([use("battle_litany", z.startMs - 5000)], job, tea);
  expect(held!.endMs - held!.startMs).toBe(29_000);
  const gone = partyWindows([use("dokumori", z.startMs - 1000)], job, { ...tea, targets: [] })[0]!;
  expect(gone).toMatchObject({ missed: true, damage: 0 });
});

test("who can get what: not your own job's, not above your level, and cards by role", () => {
  const ids = (code: string, level = 100) => buffsFor(jobAt(code, level)).map((b) => b.id);
  expect(ids("DRK")).toHaveLength(PARTY_BUFFS.length);
  expect(ids("BRD")).not.toContain("battle_voice");
  expect(ids("DRK", 80)).not.toContain("radiant_finale");
  expect(ids("DRK", 70)).not.toContain("arcane_circle");
  const card = (code: string, id: string) => partyWindows([use(id, 0)], jobAt(code, 100), dummy)[0]!.damage;
  for (const code of Object.keys(JOBS)) {
    const melee = ["PLD", "WAR", "DRK", "GNB", "MNK", "DRG", "NIN", "SAM", "RPR", "VPR"].includes(code);
    expect([code, card(code, "the_balance"), card(code, "the_spear")]).toEqual([code, melee ? 0.06 : 0.03, melee ? 0.03 : 0.06]);
  }
  expect(buffEffect(PARTY_BUFFS.find((b) => b.id === "devilment")!, jobAt("DRK", 100))).toBe("20% critical and direct hit rate");
});

test("Radiant Finale starts with 1 Coda, songs replace each other, and too soon is marked", () => {
  const w = partyWindows([use("radiant_finale", 5000), use("radiant_finale", 125_000), use("radiant_finale", 245_000, 1)], JOBS.DRK!, dummy);
  expect(w.map((x) => x.damage)).toEqual([0.02, 0.06, 0.04]);
  const songs = partyWindows([use("wanderers_minuet", 0), use("mages_ballad", 43_000)], JOBS.DRK!, dummy);
  expect(songs[0]!.endMs).toBe(43_000);
  expect(partyWindows([use("divination", 0), use("divination", 100_000)], JOBS.DRK!, dummy).map((x) => x.readyMs)).toEqual([undefined, 120_000]);
  expect(repeats(PARTY_BUFFS.find((b) => b.id === "radiant_finale")!, 5000, 250_000)).toEqual([125_000, 245_000]);
});

test("they're part of the plan: saved, copied with the row, and moved with kill times", () => {
  const plan = newPlan("top", "x", "7.5"), id = plan.rows[0]!.id;
  const p = putParty(id, [use("divination", 5000), use("divination", 125_000)])(plan);
  expect(PlanSchema.parse(p).rows[0]!.party).toHaveLength(2);
  // Dropped on another use of it: that one is replaced.
  expect(putParty(id, [use("divination", 5400)])(p).rows[0]!.party!.map((u) => u.atMs)).toEqual([5400, 125_000]);
  const copy = addRow(p.rows[0])(p).rows[1]!;
  expect(copy.party!.map((u) => u.atMs)).toEqual([5000, 125_000]);
  expect(copy.party![0]!.id).not.toBe(p.rows[0]!.party![0]!.id);
  expect(dropParty(id, () => true)(p).rows[0]!.party).toBeUndefined();
  expect(removeRow(id)(p).rows[0]!.party).toBeUndefined();
  const raw = PRESET_FIGHTS.find((f) => f.id === "top")!, now = withKillTimes(raw), two = now.phases[1]!, moved = setKillTime(putParty(id, [use("divination", two.startMs + 3000)])(plan), raw, now.phases[0]!.id, now.phases[0]!.endMs - 10_000);
  expect(moved.rows[0]!.party![0]!.atMs).toBe(withKillTimes(raw, moved.killTimes).phases[1]!.startMs + 3000);
});

const ev = (t: number, type: string, name: string) => ({ t, type, name });
test("a log's events become uses, with how long each really stayed", () => {
  expect(partyUses([
    ev(5000, "applybuff", "Battle Litany"), ev(25_040, "removebuff", "Battle Litany"),
    // Up since before the pull, then danced again before it ran out.
    ev(41_000, "removebuff", "Standard Finish"), ev(60_000, "applybuff", "Standard Finish"), ev(90_000, "refreshbuff", "Standard Finish"), ev(100_000, "removebuff", "Standard Finish"),
    // Songs are renewed every 3 seconds.
    ev(1000, "applybuff", "The Wanderer's Minuet"), ev(4000, "refreshbuff", "The Wanderer's Minuet"), ev(20_000, "refreshbuff", "The Wanderer's Minuet"), ev(44_000, "removebuff", "The Wanderer's Minuet"),
    ev(3000, "applydebuff", "Chain Stratagem"), ev(3000, "applydebuff", "Chain Stratagem"), ev(9000, "applybuff", "Shield Samba"),
  ])).toEqual([
    { buff: "standard_finish", t: -19_000, lastsMs: 60_000 }, { buff: "wanderers_minuet", t: 1000, lastsMs: 43_000 }, { buff: "chain_stratagem", t: 3000 },
    { buff: "battle_litany", t: 5000, lastsMs: 20_040 }, { buff: "standard_finish", t: 60_000 }, { buff: "standard_finish", t: 90_000, lastsMs: 10_000 },
  ]);
});
test("Radiant Finale is as strong as the songs before it", () => {
  const song = (t: number, n: string) => [ev(t, "applybuff", n), ev(t + 40_000, "removebuff", n)], finale = (t: number) => [ev(t, "applybuff", "Radiant Finale"), ev(t + 20_000, "removebuff", "Radiant Finale")];
  const uses = partyUses([...song(1000, "The Wanderer's Minuet"), ...finale(4000), ...song(44_000, "Mage's Ballad"), ...song(87_000, "Army's Paeon"), ...song(121_000, "The Wanderer's Minuet"), ...finale(124_000), ...song(165_000, "Mage's Ballad"), ...finale(244_000)]).filter((u) => u.buff === "radiant_finale");
  expect(uses.map((u) => u.strength)).toEqual([2, 0, 2]);
});
test("older logs use what the other jobs put on themselves, and can't know about one-player buffs", () => {
  const log = (buffs: LogReport["buffs"], partyBuffs?: LogReport["partyBuffs"]): LogReport => ({ casts: [], castStarts: [], hits: [], buffs, partyBuffs });
  const me = log([]), dancer = log([["Technical Finish", 7000], ["Devilment", 8000]].map(([name, t]) => ({ t: t as number, type: "applybuff", name: name as string, on: "you" })));
  expect(partyFromLog(me, [me, dancer])).toMatchObject({ complete: false, party: [{ buff: "technical_finish", atMs: 7000 }] });
  expect(partyFromLog(log([], [{ buff: "divination", t: 6000, lastsMs: 12_000 }]), [dancer])).toMatchObject({ complete: true, party: [{ buff: "divination", atMs: 6000, lastsMs: 12_000 }] });
});
test("copying gives other rows the exact times, and never changes a real pull", () => {
  const real: PartyUse = { ...use("divination", 6012), lastsMs: 12_345 };
  const base = newPlan("top", "x", "7.5"), a = base.rows[0]!, plan = { ...base, rows: [{ ...a, log: true, party: [real] }, { ...a, id: "b" }, { ...a, id: "c", log: true }] };
  const out = copyParty([real], () => true)(plan);
  expect(out.rows[1]!.party).toEqual([{ ...real, id: expect.any(String) }]);
  expect([out.rows[0], out.rows[2]]).toEqual([plan.rows[0], plan.rows[2]]);
  expect(PlanSchema.parse(out).rows[1]!.party![0]!.lastsMs).toBe(12_345);
  const [w] = partyWindows(out.rows[1]!.party, JOBS.DRK!, dummy);
  expect([w!.startMs, w!.endMs]).toEqual([6012, 18_357]);
  // Cut short stays cut short. A full one is a normal use again once it's moved.
  expect(movedUse(real, 9000).lastsMs).toBe(12_345);
  expect(movedUse({ ...real, lastsMs: 20_030 }, 9000)).not.toHaveProperty("lastsMs");
});
test("the tooltip's numbers", () => {
  const b = (id: string) => PARTY_BUFFS.find((x) => x.id === id)!;
  expect(buffStats(b("devilment"), JOBS.DRK!)).toEqual([["Critical hits", "+20% chance"], ["Direct hits", "+20% chance"], ["Duration", "20s"], ["Cooldown", "120s"]]);
  expect(buffStats(b("radiant_finale"), JOBS.DRK!)[0]).toEqual(["Damage", "+2%, 4%, 6% with 1, 2 or 3 Coda"]);
  expect(buffStats(b("the_spear"), JOBS.DRK!)[0]).toEqual(["Damage", "+3%"]);
  expect(buffStats(b("the_spear"), JOBS.DRK!).at(-1)).toEqual(["Cooldown", "110s, every other draw"]);
  expect(buffStats(b("standard_finish"), JOBS.DRK!).at(-1)).toEqual(["Cooldown", "30s"]);
});

test("each hit says what made it stronger", () => {
  const all = (r: ReturnType<typeof run>, step: string) => { const h = r.hits.filter((x) => x.stepId === step); return { own: [...new Set(h.flatMap((x) => x.boosts.own))], party: [...new Set(h.flatMap((x) => x.boosts.party))] }; };
  const drk = run("DRK", [["hard_slash", 0], ["edge_of_shadow", 1000], ["syphon_strike", 2500], ["souleater", 30_000]], [use("divination", 2000), use("chain_stratagem", 2000)]);
  expect(all(drk, "0")).toEqual({ own: [], party: [] });
  expect(all(drk, "2")).toEqual({ own: ["darkside"], party: ["divination", "chain_stratagem"] });
  expect(all(drk, "3")).toEqual({ own: ["darkside"], party: [] });
  expect(all(run("WAR", [["inner_release", 0], ["fell_cleave", 1000]], undefined), "1").own).toContain("inner_release");
  expect(all(run("MCH", [["reassemble", 0], ["drill", 1000], ["air_anchor", 4000]], undefined), "1").own).toEqual(["reassembled"]);
  expect(all(run("MCH", [["reassemble", 0], ["drill", 1000], ["air_anchor", 4000]], undefined), "2").own).toEqual([]);
});
