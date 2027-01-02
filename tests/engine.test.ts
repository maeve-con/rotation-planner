import { describe, expect, it } from "vitest";
import { DEFAULT_GEAR, JOBS, PRESET_FIGHTS } from "../src/data";
import * as D from "../src/engine/damage";
import { cleaveWindows, downtimes, lostHits, secondsLeft, simulate, totals, tryInsert, tryPlace, type SimInput } from "../src/engine/simulate";
import { packBars, unlockedBy } from "../src/ui/BuffBars";
import { repairFight } from "../src/repair";
import type { ActionDef, Fight, JobData, Step } from "../src/engine/types";
import { FROM_ZERO } from "./settings";

const job = JOBS.DRK!;
const gear = DEFAULT_GEAR[0]!;
const dummy = PRESET_FIGHTS.find((f) => f.id === "striking-dummy")!;
const ghost = PRESET_FIGHTS.find((f) => f.id === "ghosting-test")!;
let n = 0;
const S = (actionId: string, extra: Partial<Step> = {}): Step => ({ id: `s${n++}`, actionId, ...extra });
const input = (ids: (string | Step)[], over: Partial<SimInput> = {}): SimInput => ({
  job, gear, fight: dummy, steps: ids.map((x) => (typeof x === "string" ? S(x) : x)), prepullMs: 0, focus: null, settings: FROM_ZERO, ...over,
});
const run = (ids: (string | Step)[], over: Partial<SimInput> = {}) => simulate(input(ids, over));
const fightWith = (...up: [number, number][]): Fight => ({ ...dummy, targets: [{ id: "x", name: "x", targetable: up.map(([startMs, endMs]) => ({ startMs, endMs })) }] });
const at = (startMs: number, gauges: Record<string, number> = {}, statuses: { id: string; remainingMs: number; stacks?: number }[] = [], cooldowns: { key: string; remainingMs: number; charges?: number }[] = []) =>
  ({ startMs, endMs: startMs + 60_000, initialState: { gauges, statuses, cooldowns } });

describe("formulas match Xivgear for the 2.50 relic set", () => {
  const s = gear.stats;
  it("stats", () => {
    const m = D.damageModel(gear, job, 5);
    expect(m.main).toBe(6795);
    expect(D.attackPower(m.main, 190)).toBe(28.44);
    expect(D.critRate(s.crit)).toBe(0.278);
    expect(D.critMultiplier(s.crit)).toBe(1.628);
    expect(D.directHitRate(s.directHit)).toBe(0.16);
    expect(D.determination(s.determination)).toBe(1.136);
    expect(D.tenacity(s.tenacity)).toBe(1.01);
    expect(D.weaponMultiplier(158, 105)).toBe(2.04);
  });
  it("recast", () => {
    expect(D.recastWithSpeed(2500, 420)).toBe(2500);
    expect(D.recastWithSpeed(2500, 1000)).toBe(2430);
    // Double Down's tooltip in game.
    expect([D.recastWithSpeed(2500, 720), D.recastWithSpeed(60_000, 720)]).toEqual([2460, 59_160]);
  });
  it("average hits, from running Xivgear's own code with this set", () => {
    const m = D.damageModel(gear, job, 5);
    const xivgear = [["direct", 600, 48785.736], ["direct", 1000, 81313.631], ["pet", 420, 39665.514], ["auto", 90, 7209.691], ["tick", 50, 4065.376]] as const;
    for (const [kind, potency, average] of xivgear) expect(m.hit(potency, kind)).toBeCloseTo(average, 2);
  });
  it("one hit, worked by hand", () => {
    // 600 × 28.44 = 17064; × 1.136 = 19384; × 1.01 = 19577; × 2.04 = 39937
    expect(D.damageModel(gear, job, 5).hit(600, "direct")).toBeCloseTo(39937 * (1 + 0.278 * 0.628) * 1.04, 3);
  });
});

describe("timing", () => {
  it("GCDs follow each other with no gap", () => {
    const r = run(["hard_slash", "syphon_strike", "souleater"]);
    expect(r.steps.map((s) => s.pressMs)).toEqual([0, 2500, 5000]);
    expect(r.steps.every((s) => !s.problem && s.clipMs === 0)).toBe(true);
  });
  it("two weaves fit, three clip", () => {
    const two = run(["hard_slash", "delirium", "living_shadow", "syphon_strike"]);
    expect(two.steps.map((s) => s.pressMs)).toEqual([0, 700, 1400, 2500]);
    const three = run(["hard_slash", "delirium", "living_shadow", "salted_earth", "syphon_strike"]);
    expect(three.steps[4]).toMatchObject({ pressMs: 2800, clipMs: 300 });
  });
  it("inserting early shifts everything after it", () => {
    const r = run(["unmend", "hard_slash", "syphon_strike"]);
    expect(r.steps.map((s) => s.pressMs)).toEqual([0, 2500, 5000]);
  });
  it("a deliberate wait is kept and is not called clipping", () => {
    const r = run(["hard_slash", S("syphon_strike", { waitMs: 1000 })]);
    expect(r.steps[1]).toMatchObject({ pressMs: 3500, clipMs: 0 });
  });
  it("prepull runs before zero and the first GCD waits for the pull", () => {
    const r = run(["the_blackest_night", "hard_slash"], { prepullMs: 3000 });
    expect(r.steps.map((s) => s.pressMs)).toEqual([-3000, 0]);
  });
  it("casts lock you for the cast and lock in half a second before the end", () => {
    const spell: ActionDef = { ...job.actions.find((a) => a.id === "unmend")!, id: "cast", castMs: 1500 };
    const j: JobData = { ...job, actions: [...job.actions, spell] };
    const r = run(["cast", "delirium"], { job: j });
    expect(r.steps[1]!.pressMs).toBe(1700);
    expect(r.hits.find((h) => h.name === "Unmend")).toMatchObject({ snapshotMs: 1000, impactMs: 1980 });
  });
});

describe("cooldowns", () => {
  it("blocks and says when it is ready", () => {
    const r = tryInsert(input(["hard_slash", "delirium"]), 2, S("delirium"));
    expect(r.problem).toMatchObject({ code: "cooldown", readyAtMs: 60_700 });
    expect(r.problem!.text).toBe(`Delirium is on cooldown for another ${secondsLeft(r.waitMs)}s`);
    expect(r.waitMs).toBe(59_300);
    expect(run(["hard_slash", "delirium", S("delirium", { waitMs: r.waitMs })]).steps[2]!.problem).toBeNull();
  });
  it("rounds time left up, so it never shows 0 early", () => {
    expect([60_000, 59_300, 59_310, 20].map(secondsLeft)).toEqual(["60.0", "59.3", "59.4", "0.1"]);
  });
  it("the same short oGCD fits twice in one GCD, without clipping", () => {
    const r = run(["hard_slash", "edge_of_shadow", "edge_of_shadow", "syphon_strike"]);
    expect(r.steps.map((s) => [s.pressMs, s.problem, s.clipMs])).toEqual([[0, null, 0], [700, null, 0], [1700, null, 0], [2500, null, 0]]);
    expect(r.steps[2]!.after.gauges.mp).toBe(4000);
    // Flood shares Edge's cooldown, so it follows the same rule.
    expect(run(["hard_slash", "edge_of_shadow", "flood_of_shadow"]).steps[2]).toMatchObject({ pressMs: 1700, problem: null });
  });
  it("that needs a GCD of 2.40s or slower", () => {
    const at = (skillSpeed: number) => run(["hard_slash", "edge_of_shadow", "edge_of_shadow", "syphon_strike"], { gear: { ...gear, stats: { ...gear.stats, skillSpeed } } });
    const slow = at(1275), fast = at(1300);
    expect([slow.steps[0]!.recastMs, fast.steps[0]!.recastMs]).toEqual([2400, 2390]);
    expect([slow.steps[2]!.problem, slow.steps[3]!.clipMs]).toEqual([null, 0]);
    expect(fast.steps[2]!.problem?.code).toBe("cooldown");
  });
  it("a repeat weave still can't land after the boss leaves", () => {
    const r = run([S("hard_slash"), "edge_of_shadow", "edge_of_shadow"], { fight: fightWith([0, 1500], [9000, 60_000]) });
    expect(r.steps[2]!.problem?.code).toBe("no-target");
  });
  it("shared cooldowns", () => {
    expect(run(["hard_slash", "carve_and_spit", "abyssal_drain"]).steps[2]!.problem?.code).toBe("cooldown");
  });
  it("two charges, and the third waits for the first to recharge", () => {
    const r = run(["hard_slash", "edge_of_shadow", "syphon_strike", "shadowbringer", "shadowbringer", "shadowbringer"]);
    expect(r.steps.slice(3).map((s) => s.problem?.code ?? null)).toEqual([null, null, "cooldown"]);
    expect(r.steps[5]!.problem).toMatchObject({ readyAtMs: r.steps[3]!.pressMs + 60_000 });
  });
  it("an edit that breaks a later step reports it", () => {
    const r = tryInsert(input(["hard_slash", "delirium", "scarlet_delirium"]), 1, S("delirium"));
    expect(r).toMatchObject({ problem: null, breaks: 1 });
  });
});

describe("resources", () => {
  it("MP: costs, combo gain and 200 every 3s", () => {
    const r = run(["hard_slash", "edge_of_shadow", "syphon_strike", "souleater"]);
    expect(r.steps[1]!.after.gauges.mp).toBe(7000);
    // Syphon lands at 3120 (+600) and a tick at 3000 (+200)
    expect(r.steps[3]!.after.gauges.mp).toBe(7800);
  });
  it("keeps a history of each gauge, for the strip under the timeline", () => {
    const r = run(["hard_slash", "edge_of_shadow", "syphon_strike"]);
    expect(r.gaugeLog.mp!.slice(0, 4)).toEqual([{ ms: 0, value: 10_000 }, { ms: 700, value: 7000 }, { ms: 3000, value: 7200 }, { ms: 3120, value: 7800 }]);
    expect(r.buffs).toEqual([{ id: "darkside", startMs: 700, endMs: 30_700 }]);
  });
  it("MP spent before the pull already comes back", () => {
    const r = run(["the_blackest_night", S("hard_slash", { atMs: 0 })], { prepullMs: 10_000 });
    expect(r.gaugeLog.mp!.filter((x) => x.ms < 0).map((x) => [x.ms, x.value])).toEqual([[-10_000, 10_000], [-10_000, 7000], [-9000, 7200], [-6000, 7400], [-3000, 7600]]);
  });
  it("MP comes when the hit lands, or would have landed", () => {
    for (const end of [60_000, 3000]) {
      const r = run(["hard_slash", "syphon_strike"], { fight: fightWith([0, end], [20_000, 60_000]), focus: at(0, { mp: 5000 }) });
      expect(r.hits.find((h) => h.name === "Syphon Strike")!.ghosted).toBe(end === 3000);
      expect(r.gaugeLog.mp!.find((x) => x.value >= 5600)!.ms).toBe(3120);
    }
  });
  it("Dark Arts comes when the shield breaks", () => {
    const go = (shieldBreakMs?: number) => run([S("the_blackest_night", { shieldBreakMs }), "edge_of_shadow", S("edge_of_shadow", { waitMs: 3000 })]).steps.map((s) => s.after.gauges.mp);
    const late = (shieldBreakMs?: number) => run([S("the_blackest_night", { shieldBreakMs }), S("edge_of_shadow", { waitMs: 3000 })]).steps[1]!.after.gauges.mp;
    expect(go(0).slice(1)).toEqual([7000, 4200]);
    expect(go(2000)).toEqual([7000, 4000, 4200]);
    expect(late()).toBe(late(4000));
    expect(late()).not.toBe(late(2000));
  });
  it("a job without passive regen gets none", () => {
    const j: JobData = { ...job, gauges: job.gauges.map((g) => ({ ...g, passiveRegen: null })) };
    expect(run(["hard_slash", "edge_of_shadow", S("hard_slash", { waitMs: 30_000 })], { job: j }).steps[2]!.after.gauges.mp).toBe(7000);
  });
  it("Blood blocks Bloodspiller", () => {
    expect(run(["bloodspiller"]).steps[0]!.problem).toMatchObject({ code: "resource" });
    expect(run(["bloodspiller"], { focus: at(0, { blood: 50 }) }).steps[0]!.problem).toBeNull();
  });
  it("Blood Weapon pays 3 GCDs, then stops", () => {
    const r = run(["hard_slash", "delirium", "scarlet_delirium", "comeuppance", "torcleaver", "syphon_strike", "souleater"]);
    expect(r.steps.map((s) => s.problem)).toEqual(Array(7).fill(null));
    expect(r.steps[5]!.after.gauges.blood).toBe(30);
    expect(r.steps[6]!.after.gauges.blood).toBe(50);
  });
  it("The Blackest Night gives a free Edge only if the shield breaks", () => {
    const go = (shieldBreaks: boolean) => run(["hard_slash", S("the_blackest_night", { shieldBreaks, shieldBreakMs: 0 }), "syphon_strike", "edge_of_shadow"]).steps[3]!.after.gauges.mp;
    expect(go(true)! - go(false)!).toBe(3000);
  });
  it("warns when a gain is wasted", () => {
    expect(run(["hard_slash", "syphon_strike"]).steps[1]!.warnings.join()).toMatch(/Wastes 600 MP/);
  });
});

describe("skill rules", () => {
  const codes = (ids: (string | Step)[], f = {}) => run(ids, f).steps.map((s) => s.problem?.code ?? null);
  it("combos can't be used out of order or broken", () => {
    expect(codes(["hard_slash", "syphon_strike", "souleater", "hard_slash"])).toEqual([null, null, null, null]);
    for (const id of ["syphon_strike", "souleater", "stalwart_soul"]) expect(codes([id])).toEqual(["combo"]);
    for (const id of ["hard_slash", "souleater", "unleash", "stalwart_soul"]) expect(codes(["hard_slash", id])).toEqual([null, "combo"]);
    expect(codes(["unleash", "unleash"])).toEqual([null, "combo"]);
    expect(run(["hard_slash", "unleash"]).steps[1]!.problem!.text).toBe("Unleash would break the combo. Syphon Strike comes next");
  });
  it("skills outside the combo fit in the middle of it", () => {
    expect(codes(["hard_slash", "syphon_strike", "bloodspiller", "unmend", "souleater"], { focus: at(0, { blood: 50 }) })).toEqual(Array(5).fill(null));
  });
  it("a combo that ran out can be started again", () => {
    expect(codes(["hard_slash", S("hard_slash", { waitMs: 28_000 })])).toEqual([null, null]);
    expect(codes(["hard_slash", S("syphon_strike", { waitMs: 28_000 })])).toEqual([null, "combo"]);
  });
  it("a focused section can start mid-combo", () => {
    const focus = { ...at(0), initialState: { ...at(0).initialState, combos: ["syphon_strike"] } };
    expect(codes(["souleater", "hard_slash"], { focus })).toEqual([null, null]);
    expect(codes(["hard_slash"], { focus })).toEqual(["combo"]);
  });
  it("Delirium combo must go in order", () => {
    expect(codes(["scarlet_delirium"])).toEqual(["requirement"]);
    expect(codes(["hard_slash", "delirium", "comeuppance"])).toEqual([null, null, "combo"]);
    expect(codes(["hard_slash", "delirium", "scarlet_delirium", "scarlet_delirium"])).toEqual([null, null, null, "combo"]);
  });
  it("Disesteem needs Living Shadow first and is used once", () => {
    expect(run(["disesteem", "living_shadow", "disesteem", "disesteem"]).steps.map((s) => s.problem?.code ?? null)).toEqual(["requirement", null, null, "requirement"]);
  });
});

describe("damage buffs and pets", () => {
  // Two bosses up throughout, but tied to one from 10s to 20s.
  const pair: Fight = { ...dummy, targets: [...dummy.targets, { ...dummy.targets[0]!, id: "b" }], locks: [{ name: "Epic Hero", startMs: 10_000, endMs: 20_000 }] };
  it("Darkside does not buff the Edge that starts it, but buffs what follows", () => {
    const h = run(["hard_slash", "edge_of_shadow", "syphon_strike"]).hits;
    expect(h.find((x) => x.name === "Edge of Shadow")!.potency).toBe(460);
    expect(h.find((x) => x.name === "Syphon Strike")!.potency).toBeCloseTo(418);
  });
  it("Darkside stacks to 60s at most", () => {
    const r = run(["hard_slash", "edge_of_shadow", "syphon_strike", "edge_of_shadow", "souleater", "edge_of_shadow"]);
    expect(r.steps[5]!.after.statuses.find((s) => s.id === "darkside")!.remainingMs).toBe(60_000);
  });
  it("Living Shadow: 5 hits, 2450 potency, ignores Darkside", () => {
    const h = run(["hard_slash", "edge_of_shadow", "living_shadow"]).hits.filter((x) => x.kind === "pet");
    expect([h.length, h.reduce((a, x) => a + x.potency, 0)]).toEqual([5, 2450]);
  });
  const pet = (r: ReturnType<typeof simulate>) => r.pets[0]!.actions.map((a) => [a.name, a.startMs, a.lost]);
  it("Living Shadow's order and timing", () => {
    expect(pet(run(["living_shadow"]))).toEqual([["Abyssal Drain", 7000, false], ["Shadowstride", 9180, false], ["Shadowbringer", 11_360, false], ["Edge of Shadow", 13_540, false], ["Bloodspiller", 15_720, false], ["Disesteem", 17_900, false]]);
  });
  it("with nothing to hit, a pet waits, which pushes the rest back", () => {
    // Boss away 8s to 12s. Shadowstride waits from 9.18 to 12.
    const r = run(["living_shadow"], { fight: fightWith([0, 8000], [12_000, 60_000]) });
    expect(pet(r).map((x) => x[1])).toEqual([7000, 12_000, 14_180, 16_360, 18_540, 20_720]);
    expect(totals(r, dummy, 60_000)).toMatchObject({ potency: 2450, lostPetHits: 0 });
  });
  it("what it hasn't started when it leaves at 22s is lost", () => {
    const f = fightWith([0, 8000], [16_000, 60_000]);
    const r = run(["living_shadow"], { fight: f });
    expect(pet(r)).toEqual([["Abyssal Drain", 7000, false], ["Shadowstride", 16_000, false], ["Shadowbringer", 18_180, false], ["Edge of Shadow", 20_360, false], ["Bloodspiller", null, true], ["Disesteem", null, true]]);
    expect(totals(r, f, 60_000)).toMatchObject({ potency: 420 + 570 + 420, lostPetHits: 2, ghosted: 0 });
  });
  it("a pet carries on through a phase change", () => {
    const f = { ...fightWith([0, 60_000]), phases: [{ id: "a", name: "A", startMs: 0, endMs: 10_000 }, { id: "b", name: "B", startMs: 10_000, endMs: 60_000 }] };
    expect(totals(run(["living_shadow"], { fight: f }), f, 60_000).potency).toBe(2450);
  });
  // Steps: Living Shadow at 0, then two GCDs. A hit lands about 600ms after the press.
  const slashAt = (a: number, b: number) => [S("living_shadow"), S("hard_slash", { waitMs: a }), S("syphon_strike", { waitMs: b })];
  it("after downtime, a pet waits for your first hit", () => {
    const fight = fightWith([0, 8000], [12_000, 60_000]);
    const r = run(slashAt(0, 11_500), { fight });
    const back = r.hits.find((h) => h.kind === "direct" && h.impactMs > 12_000)!.snapshotMs;
    expect(back).toBeGreaterThan(12_000);
    expect(pet(r).slice(0, 3).map((x) => x[1])).toEqual([7000, back, back + 2180]);
  });
  it("a new phase with no downtime also needs a new hit", () => {
    const fight = { ...fightWith([0, 60_000]), phases: [{ id: "a", name: "A", startMs: 0, endMs: 10_000 }, { id: "b", name: "B", startMs: 10_000, endMs: 60_000 }] };
    const r = run(slashAt(0, 11_500), { fight });
    const first = r.hits.find((h) => h.kind === "direct" && h.impactMs > 10_000)!.snapshotMs;
    expect(first).toBeGreaterThan(13_000);
    expect(pet(r).map((x) => x[1]).slice(0, 4)).toEqual([7000, 9180, first, first + 2180]);
  });
  it("a hit before the summon doesn't start it", () => {
    const r = run([S("hard_slash"), S("living_shadow"), S("syphon_strike", { waitMs: 12_000 })]);
    const second = r.hits.filter((h) => h.kind === "direct")[1]!.snapshotMs;
    expect(pet(r)[0]![1]).toBe(second);
  });
  it("a job without a pet still gets damage numbers", () => {
    const { pet: _, ...stats } = job.stats;
    expect(D.damageModel(gear, { ...job, stats }, 5).hit(300, "direct")).toBe(D.damageModel(gear, job, 5).hit(300, "direct"));
  });
  it("the fight ending cuts it off", () => {
    // Shadowbringer starts at 11.36 and lands 0.67s later.
    const f = fightWith([0, 12_500]);
    expect(totals(run(["living_shadow"], { fight: f }), f, 60_000)).toMatchObject({ potency: 420 + 570, lostPetHits: 3 });
  });
  it("each pet action has its own number of enemies", () => {
    // Tied to one boss from 10s to 14s, so only Shadowbringer (11.36) is capped at 1.
    const f = { ...pair, locks: [{ name: "Epic Hero", startMs: 10_000, endMs: 14_000 }] };
    const go = (petTargets?: number[]) => run([S("living_shadow", { petTargets })], { fight: f });
    expect(go().pets[0]!.actions.map((a) => a.maxTargets)).toEqual([2, 1, 1, 1, 1, 2]);
    expect(go().hits.filter((h) => h.kind === "pet").map((h) => h.potency)).toEqual([420, 570, 420, 420, 620]);
    // Abyssal Drain has no falloff. Edge and Bloodspiller can only hit one.
    expect(go([2, 2, 2, 2, 2, 2]).hits.filter((h) => h.kind === "pet").map((h) => h.potency)).toEqual([840, 570, 420, 420, 1085]);
    expect(go([1, 1, 1, 1, 1, 2]).hits.filter((h) => h.kind === "pet").map((h) => h.potency)).toEqual([420, 570, 420, 420, 1085]);
  });
  it("pet hits are stronger than yours at the same potency, unless you have Darkside", () => {
    const m = D.damageModel(gear, job, 5);
    expect(m.hit(420, "pet") / m.hit(420, "direct")).toBeCloseTo(1.16, 2);
    expect(m.hit(620, "pet") / (m.hit(620, "direct") * 1.1)).toBeCloseTo(1.056, 2);
  });
  it("Salted Earth: 6 ticks, 300 potency", () => {
    const h = run(["salted_earth"]).hits.filter((x) => x.kind === "tick");
    expect([h.length, h.reduce((a, x) => a + x.potency, 0)]).toEqual([6, 300]);
  });
  const unleash = (fight: Fight, targets: number, waitMs = 0) => run([S("unleash", { targets, waitMs })], { fight });
  const potency = (r: ReturnType<typeof simulate>) => r.hits.find((h) => h.kind === "direct")!.potency;
  it("enemies hit is capped by how many can be hurt at that moment", () => {
    expect([1, 2, 9].map((n) => potency(unleash(dummy, n)))).toEqual([120, 120, 120]);
    expect([1, 2, 9].map((n) => potency(unleash(pair, n)))).toEqual([120, 240, 240]);
    expect([0, 12_000, 21_000].map((w) => unleash(pair, 2, w).steps[0]!.maxTargets)).toEqual([2, 1, 2]);
    expect(potency(unleash(pair, 2, 12_000))).toBe(120);
    expect(totals(unleash(pair, 2), pair, 2500).dps).toBeGreaterThan(totals(unleash(pair, 1), pair, 2500).dps);
    expect(run(["living_shadow", S("disesteem", { targets: 2 })], { fight: pair }).hits.find((h) => h.name === "Disesteem")!.potency).toBe(1750);
  });
  it("each DoT tick has its own cap", () => {
    // Ticks at 5.76, 7.26 hit both, 10.26, 13.26, 16.26 and 19.26 hit one.
    const r = run([S("salted_earth", { targets: 2, waitMs: 5000 })], { fight: pair });
    expect(r.hits.filter((h) => h.kind === "tick").map((h) => h.potency)).toEqual([100, 100, 50, 50, 50, 50]);
  });
  it("cleave windows leave out the time you're tied to one boss", () => {
    expect(cleaveWindows(pair, 0, 60_000)).toEqual([{ startMs: 0, endMs: 10_000, enemies: 2 }, { startMs: 20_000, endMs: 60_000, enemies: 2 }]);
    expect(cleaveWindows(pair, 12_000, 18_000)).toEqual([]);
    expect(cleaveWindows(dummy, 0, 60_000)).toEqual([]);
    const umad = PRESET_FIGHTS.find((f) => f.id === "umad")!, p3 = umad.phases[2]!;
    const w = cleaveWindows(umad, 0, umad.durationMs);
    expect(w.length).toBeGreaterThan(0);
    w.forEach((c) => expect(c.startMs >= p3.startMs && c.endMs <= p3.endMs && c.enemies === 2).toBe(true));
  });
});

describe("downtime and ghosting", () => {
  it("the Balance's example: Bloodspiller 0.7s before the boss leaves ghosts, Hard Slash does not", () => {
    const go = (id: string) => run([S(id, { waitMs: 9300 })], { fight: fightWith([0, 10_000]), focus: at(0, { blood: 50 }) });
    const spill = go("bloodspiller");
    expect(spill.hits.find((h) => h.kind === "direct")!.ghosted).toBe(true);
    expect(spill.steps[0]!.after.gauges.blood).toBe(0);
    expect(totals(spill, dummy, 60_000)).toMatchObject({ potency: 0, ghosted: 1 });
    expect(go("hard_slash").hits.find((h) => h.kind === "direct")!.ghosted).toBe(false);
  });
  it("a skill that ghosts still gives its gauge and continues the combo", () => {
    const f = fightWith([0, 5300], [20_000, 60_000]), r = run(["hard_slash", "syphon_strike", "souleater", "hard_slash"], { fight: f, focus: at(0, { mp: 5000 }) });
    expect(r.hits.filter((h) => h.kind === "direct").map((h) => h.ghosted)).toEqual([false, false, true, false]);
    expect(r.steps[2]!).toMatchObject({ problem: null, inCombo: true });
    expect(r.steps[2]!.after.gauges.blood).toBe(20);
    expect(r.steps[3]!.problem).toBeNull();
  });
  it("GCDs wait for the boss; targetless actions do not; oGCDs that need a target are refused", () => {
    const f = fightWith([0, 3000], [20_000, 60_000]);
    const r = run(["hard_slash", "syphon_strike", "souleater"], { fight: f });
    expect(r.steps[2]).toMatchObject({ pressMs: 20_000, targetWaitMs: 15_000 });
    const free = run(["hard_slash", "syphon_strike", "souleater", "unleash", "living_shadow", "edge_of_shadow"], { fight: fightWith([0, 6000], [20_000, 60_000]) });
    expect(free.steps.map((s) => s.problem?.code ?? null)).toEqual([null, null, null, null, null, "no-target"]);
    expect(free.steps[3]!.pressMs).toBe(7500);
  });
  it("downtime is worked out from the targets", () => {
    expect(downtimes(ghost, 0, 120_000)).toEqual([{ startMs: 20_000, endMs: 26_000 }, { startMs: 55_000, endMs: 65_000 }, { startMs: 90_500, endMs: 95_000 }]);
  });
});

describe("focused sections", () => {
  it("starts with whatever the user typed in", () => {
    const r = run(["comeuppance", "delirium", "shadowbringer"], {
      focus: at(50_000, { mp: 200, blood: 90 }, [{ id: "darkside", remainingMs: 5000 }], [{ key: "delirium", remainingMs: 10_000 }, { key: "shadowbringer", remainingMs: 30_000, charges: 0 }]),
    });
    expect(r.steps[1]!.problem).toMatchObject({ readyAtMs: 60_000 });
    expect(r.steps[2]!.problem).toMatchObject({ readyAtMs: 80_000 });
    expect(r.steps[0]!.after).toMatchObject({ gauges: { mp: 200, blood: 90 }, statuses: [{ id: "darkside", remainingMs: 5000 }] });
  });
  it("a buff held at the start counts for the first press", () => {
    const r = run(["hard_slash"], { focus: at(50_000, {}, [{ id: "darkside", remainingMs: 5000 }]) });
    expect(r.hits.find((h) => h.kind === "direct")!.potency).toBeCloseTo(330);
  });
});

describe("totals", () => {
  it("each action adds its own potency at once, and pets and DoT ticks as they happen", () => {
    const ids = ["hard_slash", "living_shadow", "salted_earth", "syphon_strike", "souleater", "hard_slash"];
    const pot = ids.map((_, i) => { const r = run(ids.slice(0, i + 1)); return totals(r, dummy, r.lastActionEndMs).potency; });
    expect(pot.map((p, i) => Math.round(p - (pot[i - 1] ?? 0)))).toEqual([300, 0, 50, 380 + 50, 480 + 50, 300 + 50 + 420]);
  });
  it("hits after the end of the section don't count", () => {
    const r = run([S("living_shadow", { waitMs: 58_000 })], { focus: at(0) });
    expect(totals(r, dummy, 60_000).potency).toBe(0);
  });
});

describe("DoTs are debuffs on the boss", () => {
  // Pressed at 0: ticks at 0.76s, 1.5, 4.5, 7.5, 10.5 and 13.5.
  const lost = (fight: Fight) => run(["salted_earth"], { fight }).hits.filter((h) => h.kind === "tick").map((h) => h.ghosted);
  const phases = (...p: [number, number][]) => p.map(([startMs, endMs], i) => ({ id: `p${i}`, name: `P${i}`, startMs, endMs }));
  it("ticks in downtime are lost, but the timer keeps running", () => {
    const f = fightWith([0, 4000], [9000, 60_000]);
    expect(lost(f)).toEqual([false, false, true, true, false, false]);
    const r = run(["salted_earth", S("unleash", { waitMs: 8000 })], { fight: f });
    expect(r.steps[1]!.after.statuses.find((s) => s.id === "salted_earth")!.remainingMs).toBe(15_000 - r.steps[1]!.pressMs);
    expect(r.buffs[0]).toEqual({ id: "salted_earth", startMs: 0, endMs: 15_000, away: [{ startMs: 4000, endMs: 9000 }] });
    expect(totals(r, f, 60_000)).toMatchObject({ potency: 120 + 4 * 50, lostTicks: 2, ghosted: 0 });
  });
  it("counts the ticks a kill cut off, but not what comes after a section", () => {
    const f = fightWith([0, 6000]), r = run(["salted_earth"], { fight: { ...f, durationMs: 6000 } });
    expect(totals(r, { ...f, durationMs: 6000 }, 60_000)).toMatchObject({ lostTicks: 3 });
    expect(lostHits(r, { ...f, durationMs: 6000 }).ticks.every((h) => h.impactMs > 6000)).toBe(true);
    const section = run(["salted_earth"], { focus: { ...at(0, {}), endMs: 6000 } });
    expect(totals(section, dummy, 60_000).lostTicks).toBe(0);
  });
  it("a phase change removes one on the boss, even with no downtime", () => {
    const f = { ...fightWith([0, 60_000]), phases: phases([0, 9000], [9000, 60_000]) }, gnb = JOBS.GNB!;
    const r = run(["bow_shock"], { fight: f, job: gnb, gear: DEFAULT_GEAR.find((g) => g.job === "GNB")! });
    expect(r.hits.filter((h) => h.kind === "tick").map((h) => h.ghosted)).toEqual([false, false, false, true, true]);
    expect(r.buffs[0]!.endMs).toBe(9000);
  });
  it("an area on the ground stays, and hurts the next boss", () => {
    const f = { ...fightWith([0, 60_000]), phases: phases([0, 9000], [9000, 60_000]) };
    expect(lost(f)).toEqual(Array(6).fill(false));
    expect(run(["salted_earth", S("salt_and_darkness", { waitMs: 9000 })], { fight: f }).steps[1]!.problem).toBeNull();
    expect(lost({ ...fightWith([0, 4000], [9000, 60_000]), phases: phases([0, 4000], [9000, 60_000]) })).toEqual([false, false, true, true, false, false]);
  });
  it("the pull isn't a phase change", () => {
    const r = run(["salted_earth"], { prepullMs: 1000 });
    expect(r.hits.filter((h) => h.kind === "tick" && h.ghosted && h.impactMs >= 0)).toEqual([]);
  });
  it("your own buffs survive a phase change", () => {
    const f = { ...fightWith([0, 60_000]), phases: phases([0, 2000], [2000, 60_000]) };
    expect(run(["hard_slash", "edge_of_shadow", "syphon_strike"], { fight: f }).hits.find((h) => h.name === "Syphon Strike")!.potency).toBeCloseTo(418);
  });
});

describe("empty rows", () => {
  it("do nothing at all, not even auto-attacks", () => {
    for (const ids of [[], ["bloodspiller"]]) {
      const r = run(ids);
      expect(r.hits).toEqual([]);
      expect(totals(r, dummy, 60_000)).toMatchObject({ dps: 0, pps: 0, potency: 0 });
    }
    expect(run(["hard_slash"]).hits.some((h) => h.kind === "auto")).toBe(true);
  });
});

describe("whole rotation", () => {
  // A plain priority list, only to compare the size of the result with Xivgear's
  // simulator (27,659 DPS for this set, over a full fight, with potions).
  it("lands near Xivgear's result", () => {
    let steps: Step[] = [];
    const chain = ["hard_slash", "syphon_strike", "souleater"]; let c = 0;
    const base = input([], {});
    const ok = (id: string) => { const s = S(id); const r = simulate({ ...base, steps: [...steps, s] }).steps.at(-1)!; return !r.problem && !r.warnings.length ? s : null; };
    const push = (id: string) => { const s = ok(id); if (s) steps.push(s); return !!s; };
    for (let i = 0; i < 145; i++) {
      if (!(push("disesteem") || push("torcleaver") || push("comeuppance") || push("scarlet_delirium") || push("bloodspiller"))) steps.push(S(chain[c++ % 3]!));
      let w = 0;
      for (const o of ["living_shadow", "delirium", "salted_earth", "shadowbringer", "carve_and_spit", "salt_and_darkness", "edge_of_shadow"]) if (w < 2 && push(o)) w++;
    }
    const r = simulate({ ...base, steps }); const t = totals(r, dummy, 360_000);
    console.log("DPS", Math.round(t.dps), "PPS", t.pps.toFixed(1), "raw actions", steps.length, "clip", t.clipMs, "uptime", t.gcdUptimePct.toFixed(1));
    expect(t.problems).toBe(0);
    expect(t.clipMs).toBe(0);
    expect(t.dps).toBeGreaterThan(27_659 * 0.95);
    expect(t.dps).toBeLessThan(27_659 * 1.05);
  }, 60_000);
});

describe("job data", () => {
  it("every buff and debuff we draw has its own colour", () => {
    for (const j of Object.values(JOBS)) {
      const colours = j.statuses.filter((s) => !s.quiet && (s.color || s.damageMultiplier || s.mainStat || s.debuff || s.readyFor || j.actions.some((a) => a.requires.some((q) => q.status === s.id)))).map((s) => s.color);
      colours.forEach((c) => expect(c).toMatch(/^#[0-9a-f]{6}$/));
      j.statuses.filter((s) => s.color).forEach((s) => expect(s.iconId, s.id).toBeGreaterThan(0));
      j.actions.forEach((a) => a.summon && colours.push(a.summon.color));
      expect(new Set(colours).size).toBe(colours.length);
    }
  });
  it.each(Object.values(JOBS).map((j) => [j.job, j] as const))("%s: every reference points at something real", (_, job) => {
    const ids = new Set(job.actions.map((a) => a.id)), st = new Set(job.statuses.map((s) => s.id)), g = new Set(job.gauges.map((x) => x.id));
    expect(ids.size).toBe(job.actions.length);
    expect(new Set(job.actions.map((a) => a.short)).size, "short names").toBe(job.actions.length);
    expect(DEFAULT_GEAR.some((x) => x.job === job.job)).toBe(true);
    job.statuses.forEach((s) => { s.readyFor?.forEach((id) => expect(ids).toContain(id)); Object.keys(s.raisesMax ?? {}).forEach((x) => expect(g).toContain(x)); [...[s.excludes].flat(), s.endsWith, s.others].forEach((x) => x && expect(st).toContain(x)); });
    for (const a of job.actions) {
      [a.combo, ...(a.comboAlso ?? [])].forEach((x) => x && expect(ids).toContain(x));
      if (a.replaces) expect(ids).toContain(a.replaces);
      a.costs.forEach((c) => { expect(g).toContain(c.gauge); if (c.freeWith) expect(st).toContain(c.freeWith); });
      [...a.requires.map((r) => r.status), ...(a.blockedBy ?? []), ...(a.variants ?? []).map((v) => v.status), ...(typeof a.sureHit === "object" ? [a.sureHit.during] : [])].forEach((s) => expect(st).toContain(s));
      a.effects.forEach((e) => {
        if (e.type === "changeGauge") expect(g).toContain(e.gauge);
        else if (e.type === "reduceCooldown") expect(ids).toContain(e.action);
        else if (e.type === "repertoire") expect(job.songs).toBeDefined();
        else { expect(st).toContain(e.status); if (e.type === "grantStatus") [e.during, e.endsWith, e.addsStacks?.becomes].forEach((x) => x && expect(st).toContain(x)); }
      });
    }
  });
});

describe("fights imported before 29 Dec 2026", () => {
  // Boss windows and phases from the real UMAD log, where phase 2 Kefka never left.
  const log: Fight = {
    schemaVersion: 1, id: "log-x-8", name: "Dancing Mad", source: "log", levelSync: 100, durationMs: 1_115_302, bossCasts: [],
    phases: [["p1", 0, 209_176], ["p2", 209_176, 428_924], ["p3", 428_924, 733_405], ["p4", 733_405, 896_999], ["p5", 896_999, 1_115_302]].map(([id, a, b]) => ({ id: id as string, name: id as string, startMs: a as number, endMs: b as number })),
    targets: ([["kefka", "Kefka", 0, 198_861], ["kefka-2", "Kefka", 209_176, 1_115_302], ["chaos", "Chaos", 428_924, 725_255], ["exdeath", "Exdeath", 428_924, 728_950], ["kefka-3", "Kefka", 733_405, 866_033], ["kefka-4", "Kefka", 896_999, 1_115_302]] as const).map(([id, name, startMs, endMs]) => ({ id, name, targetable: [{ startMs, endMs }] })),
    locks: [{ name: "Fated Hero", startMs: 432_100, endMs: 463_500 }, { name: "Fated Hero", startMs: 546_500, endMs: 725_300 }],
  };
  it("the leftover boss is removed, and only phase 3 can be cleaved", () => {
    expect(Math.max(...cleaveWindows(log, 0, log.durationMs).map((c) => c.enemies))).toBe(3);
    expect(cleaveWindows(repairFight(log), 0, log.durationMs)).toEqual([{ startMs: 428_924, endMs: 432_100, enemies: 2 }, { startMs: 463_500, endMs: 546_500, enemies: 2 }]);
  });
  it("only that mistake is touched", () => {
    const fixed = repairFight(log);
    expect(fixed.targets.filter((t, i) => t.targetable[0]!.endMs !== log.targets[i]!.targetable[0]!.endMs).map((t) => t.id)).toEqual(["kefka-2"]);
    expect(repairFight(fixed)).toBe(fixed);
    PRESET_FIGHTS.forEach((f) => expect(repairFight(f)).toBe(f));
  });
});

describe("windows for follow-up skills", () => {
  const bar = (r: ReturnType<typeof simulate>, id: string) => r.buffs.filter((b) => b.id === id);
  it("Scorn runs 30s, or until Disesteem is used", () => {
    expect(bar(run(["living_shadow"]), "scorn")).toEqual([{ id: "scorn", startMs: 0, endMs: 30_000 }]);
    const r = run(["living_shadow", "hard_slash", "disesteem"]);
    expect(bar(r, "scorn")[0]!.endMs).toBe(r.steps[2]!.pressMs);
  });
  it("Salted Earth stays up after Salt and Darkness, but says when it was used", () => {
    const r = run(["salted_earth", "hard_slash", "salt_and_darkness"]);
    expect(bar(r, "salted_earth")[0]).toMatchObject({ startMs: 0, endMs: 15_000, usedMs: r.steps[2]!.pressMs });
    expect(bar(run(["salted_earth"]), "salted_earth")[0]!.usedMs).toBeUndefined();
  });
  it("Delirium ends when its third stack is used", () => {
    const r = run(["delirium", "scarlet_delirium", "comeuppance", "torcleaver"]);
    expect(bar(r, "delirium")).toEqual([{ id: "delirium", startMs: 0, endMs: r.steps[3]!.pressMs, stacks: 3 }]);
  });
  it("Dark Arts ends when Edge uses it", () => {
    const r = run([S("the_blackest_night", { shieldBreakMs: 0 }), "hard_slash", "edge_of_shadow"]);
    expect(bar(r, "dark_arts")[0]!.endMs).toBe(r.steps[2]!.pressMs);
  });
  it("bars share lanes only when they don't overlap, and Darkside keeps the top one", () => {
    const r = run(["edge_of_shadow", "living_shadow", "hard_slash", "salted_earth", "delirium", "scarlet_delirium", "disesteem", "comeuppance", "torcleaver", S("the_blackest_night", { waitMs: 15_000 })]);
    const { bars, lanes } = packBars(job, r);
    expect(bars.filter((b) => b.lane === 0).every((b) => b.id === "darkside")).toBe(true);
    for (const a of bars) for (const b of bars) if (a !== b && a.lane === b.lane) expect(a.endMs <= b.startMs || b.endMs <= a.startMs).toBe(true);
    expect(lanes).toBe(5);
    expect(unlockedBy(job, "delirium").map((a) => a.name)).toEqual(["Scarlet Delirium", "Impalement"]);
  });
});

describe("combos fill themselves in", () => {
  const fill = (ids: string[], id: string, index = ids.length) => {
    const r = tryPlace(input(ids), index, S(id));
    return r.problem ? r.problem.code : r.fill.map((a) => a.id);
  };
  it("adds only what's missing", () => {
    expect(fill([], "souleater")).toEqual(["hard_slash", "syphon_strike"]);
    expect(fill(["hard_slash"], "souleater")).toEqual(["syphon_strike"]);
    expect(fill(["hard_slash", "syphon_strike"], "souleater")).toEqual([]);
    expect(fill(["hard_slash", "syphon_strike", "souleater"], "souleater")).toEqual(["hard_slash", "syphon_strike"]);
    expect(fill([], "stalwart_soul")).toEqual(["unleash"]);
    expect(fill([], "hard_slash")).toEqual([]);
  });
  it("works for Delirium's combo, but doesn't press Delirium for you", () => {
    expect(fill(["delirium"], "torcleaver")).toEqual(["scarlet_delirium", "comeuppance"]);
    expect(fill(["hard_slash", "delirium", "scarlet_delirium"], "torcleaver")).toEqual(["comeuppance"]);
    expect(fill([], "torcleaver")).toBe("requirement");
  });
  it("never breaks a combo under way, and says what comes next", () => {
    expect(fill(["hard_slash"], "stalwart_soul")).toBe("combo");
    expect(fill(["hard_slash", "syphon_strike"], "syphon_strike")).toBe("combo");
    expect(tryPlace(input(["hard_slash"]), 1, S("stalwart_soul")).problem!.text).toBe("Stalwart Soul would break the combo. Syphon Strike comes next");
  });
  it("fits a whole combo in the middle of a row without breaking what follows", () => {
    const combo = ["hard_slash", "syphon_strike", "souleater"];
    const r = tryPlace(input([...combo, ...combo]), 3, S("souleater"));
    expect(r.fill.length).toBe(2);
    expect(run([...combo, ...combo, ...combo]).steps.every((s) => !s.problem)).toBe(true);
  });
});
