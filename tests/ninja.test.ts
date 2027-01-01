import { describe, expect, it } from "vitest";
import { DEFAULT_GEAR, JOBS, PRESET_FIGHTS } from "../src/data";
import { damageModel, usualGcdMs } from "../src/engine/damage";
import { simulate, type SimInput } from "../src/engine/simulate";
import type { InitialState } from "../src/engine/types";
import { FROM_ZERO } from "./settings";

const job = JOBS.NIN!, gear = DEFAULT_GEAR.find((g) => g.job === "NIN")!, dummy = PRESET_FIGHTS.find((f) => f.id === "striking-dummy")!;
const input = (ids: string[], state?: Partial<InitialState>, more: Partial<SimInput> = {}): SimInput => ({
  job, fight: dummy, gear, prepullMs: 0, settings: { ...FROM_ZERO, partyBonusPct: 0 },
  steps: ids.map((x, i) => { const [actionId, at] = x.split("@"); return { id: `${i}`, actionId: actionId!, ...(at ? { atMs: +at * 1000 } : {}) }; }),
  focus: state ? { startMs: 0, endMs: dummy.durationMs, initialState: { gauges: {}, statuses: [], cooldowns: [], ...state } } : null, ...more,
});
const run = (...a: Parameters<typeof input>) => simulate(input(...a));
const problems = (r: ReturnType<typeof run>) => r.steps.flatMap((s) => (s.problem ? [`${s.actionId}: ${s.problem.text}`] : []));
const warnings = (r: ReturnType<typeof run>) => r.steps.flatMap((s) => s.warnings);
const mine = (r: ReturnType<typeof run>, i: number) => r.hits.filter((h) => h.stepId === `${i}`);
const potency = (r: ReturnType<typeof run>, i: number) => Math.round(mine(r, i)[0]!.potency);
const up = (...ids: string[]) => ({ statuses: ids.map((id) => ({ id, remainingMs: 30_000 })) });
const stacks = (r: ReturnType<typeof run>, i: number, id: string) => r.steps[i]!.after.statuses.find((s) => s.id === id)?.stacks;

it("the trait's 15% is always on, so the default sets are 2.12", () => {
  expect(DEFAULT_GEAR.filter((g) => g.job === "NIN" && !g.fight).map((g) => usualGcdMs(job, g.stats.skillSpeed))).toEqual([2120, 2120]);
});
describe("ninjutsu", () => {
  it("takes half a second per mudra, then a GCD of 1.5s that speed doesn't change", () => {
    const r = run(["fuma_shuriken", "raiton", "spinning_edge"], {});
    expect(problems(r)).toEqual([]);
    expect(r.steps.map((s) => s.recastMs)).toEqual([2000, 2500, 2120]);
    expect(mine(r, 1)[0]).toMatchObject({ snapshotMs: 3000, impactMs: 3710 });
    expect(run(["suiton"], {}).steps[0]!.recastMs).toBe(3000);
  });
  it("one weave fits after it without clipping", () => {
    const r = run(["raiton", "dream_within_a_dream", "spinning_edge"], {});
    expect([r.steps[1]!.pressMs, r.steps[2]!.clipMs]).toEqual([1700, 0]);
  });
  it("all of them share two charges of 20s", () => {
    const r = run(["raiton", "suiton", "fuma_shuriken"], {});
    expect(problems(r)).toEqual(["fuma_shuriken: Fuma Shuriken is on cooldown for another 14.5s"]);
    expect(problems(run(["raiton", "suiton", "fuma_shuriken@20"], {}))).toEqual([]);
  });
  it("before the pull, the mudra come early and the hit lands on the pull", () => {
    const r = run(["suiton", "spinning_edge"], undefined, { prepullMs: 6000 });
    expect([r.steps[0]!.pressMs, mine(r, 0)[0]!.snapshotMs, r.steps[1]!.pressMs]).toEqual([-1500, 0, 1500]);
  });
  it("in downtime too", () => {
    const f = structuredClone(dummy); f.targets[0]!.targetable = [{ startMs: 0, endMs: 5000 }, { startMs: 10_000, endMs: f.durationMs }];
    expect(run(["raiton@6"], undefined, { fight: f }).steps[0]).toMatchObject({ pressMs: 9000, problem: null });
  });
  it("Kassatsu: no charge, 30% more damage, and better versions of two of them", () => {
    const r = run(["kassatsu", "raiton", "raiton", "raiton"], {});
    expect(problems(r)).toEqual([]);
    expect([potency(r, 1), potency(r, 2)]).toEqual([962, 740]);
    expect(potency(run(["kassatsu", "hyosho_ranryu"], {}), 1)).toBe(1690);
    expect(problems(run(["hyosho_ranryu"], {}))[0]).toMatch(/needs Kassatsu/);
    expect(problems(run(["kassatsu", "hyoton"], {}))[0]).toMatch(/replaced by another skill/);
    expect(mine(run(["kassatsu", "doton"], {}), 1).map((h) => Math.round(h.damage / damageModel(gear, job, 0).hit(104, "tick")))).toEqual([1, 1, 1, 1, 1, 1]);
  });
});
describe("Ten Chi Jin", () => {
  it("three ninjutsu, 1s apart, without charges", () => {
    const r = run(["raiton", "raiton", "ten_chi_jin", "fuma_shuriken", "raiton", "suiton", "meisui", "tenri_jindo"], {});
    expect(problems(r)).toEqual([]);
    expect([3, 4, 5].map((i) => r.steps[i]!.recastMs)).toEqual([1000, 1000, 1500]);
    expect(r.steps[7]!.after.gauges.ninki).toBe(50);
  });
  it("in the right order, each mudra once, and nothing else in between", () => {
    const why = (...ids: string[]) => problems(run(["ten_chi_jin", ...ids], {}))[0];
    expect(why("raiton")).toMatch(/needs a one-mudra ninjutsu next/);
    expect(why("fuma_shuriken", "suiton")).toMatch(/needs a two-mudra ninjutsu next/);
    expect(why("fuma_shuriken", "raiton", "doton")).toMatch(/ends on the same mudra/);
    expect(why("fuma_shuriken", "katon", "doton")).toBeUndefined();
    expect(why("spinning_edge")).toMatch(/Only ninjutsu work during Ten Chi Jin/);
    expect(problems(run(["kassatsu", "ten_chi_jin"], {}))[0]).toMatch(/can't be used during Kassatsu/);
  });
  it("stops auto-attacks until it's done", () => {
    const r = run(["spinning_edge", "ten_chi_jin", "fuma_shuriken", "raiton", "suiton"], {}), from = r.steps[1]!.pressMs, to = r.steps[4]!.pressMs;
    expect(to - from).toBeGreaterThan(3000);
    expect(r.hits.filter((h) => h.kind === "auto" && h.snapshotMs > from && h.snapshotMs < to)).toEqual([]);
  });
});
describe("weaponskills", () => {
  it("Raiju: one per Raiton, up to 3, lost to any other melee weaponskill", () => {
    const r = run(["raiton", "raiton", "fleeting_raiju", "forked_raiju", "fleeting_raiju"], {});
    expect([0, 1, 2, 3].map((i) => stacks(r, i, "raiju_ready"))).toEqual([1, 2, 1, undefined]);
    expect(problems(r)).toHaveLength(1);
    expect(problems(run(["raiton", "spinning_edge", "fleeting_raiju"], {}))).toHaveLength(1);
    expect(problems(run(["raiton", "throwing_dagger", "phantom_kamaitachi", "fleeting_raiju"], up("phantom_kamaitachi_ready")))).toEqual([]);
  });
  it("Kazematoi: two from Armor Crush, one used by each Aeolian Edge", () => {
    const c = (end: string) => ["spinning_edge", "gust_slash", end];
    const r = run([...c("armor_crush"), ...c("aeolian_edge"), ...c("aeolian_edge"), ...c("aeolian_edge")]);
    expect([2, 5, 8, 11].map((i) => potency(r, i))).toEqual([500, 560, 560, 460]);
    expect(r.gaugeLog.ninki!.at(-1)!.value).toBe(100);
  });
  it("Bunshin: five attacks by your shadow with its own stats, 5 Ninki each", () => {
    const r = run(["bunshin", "spinning_edge", "gust_slash", "raiton", "phantom_kamaitachi", "armor_crush", "death_blossom", "throwing_dagger", "hakke_mujinsatsu"], { gauges: { ninki: 50 } });
    expect(problems(r)).toEqual([]);
    const shadow = r.hits.filter((h) => h.name === "Bunshin");
    expect(shadow.map((h) => [h.stepId, h.kind, h.potency])).toEqual([["1", "pet", 160], ["2", "pet", 160], ["5", "pet", 160], ["6", "pet", 80], ["7", "pet", 160]]);
    expect(mine(r, 4)[0]!.kind).toBe("pet");
    expect(r.gaugeLog.ninki!.at(-1)!.value).toBe(5 + 5 + 10 + 15 + 5 + 5 + 5 + 25);
    // The Balance says about 7% lower than the same potency from you.
    const m = damageModel(gear, job, 5);
    expect(m.hit(1000, "pet") / m.hit(1000, "direct")).toBeGreaterThan(0.89);
    expect(m.hit(1000, "pet") / m.hit(1000, "direct")).toBeLessThan(0.95);
  });
  it("Hollow Nozuchi: only while Doton is down, and Hakke Mujinsatsu only in combo", () => {
    const names = (ids: string[]) => run(ids, up("phantom_kamaitachi_ready")).hits.filter((h) => h.name === "Hollow Nozuchi").map((h) => h.stepId);
    expect(names(["katon", "doton", "phantom_kamaitachi", "death_blossom", "hakke_mujinsatsu"])).toEqual(["2", "4"]);
  });
});
describe("abilities", () => {
  it("Kunai's Bane and Dokumori help from the press, last their full time from when they land, and don't help their own hit", () => {
    const r = run(["dokumori", "kunais_bane", "spinning_edge"], up("shadow_walker"));
    expect([potency(r, 0), potency(r, 1)]).toEqual([400, 735]);
    const b = (id: string) => r.buffs.find((x) => x.id === id)!;
    expect([b("dokumori").startMs, b("kunais_bane").startMs]).toEqual([0, 700]);
    expect([b("dokumori").endMs - b("dokumori").startMs, b("kunais_bane").endMs - b("kunais_bane").startMs]).toEqual([21_070, 16_290]);
  });
  it("Shadow Walker is used by Kunai's Bane or Meisui, not both", () => {
    expect(problems(run(["suiton", "kunais_bane", "meisui"], {}))[0]).toMatch(/Meisui needs Shadow Walker/);
  });
  it("Higi swaps Bhavacakra for Zesho Meppo, and Meisui makes the next one stronger", () => {
    const g = { gauges: { ninki: 100 }, ...up("higi", "meisui") };
    expect(problems(run(["bhavacakra"], g))[0]).toMatch(/replaced by another skill during Higi/);
    const r = run(["zesho_meppo", "spinning_edge", "bhavacakra"], g);
    expect([potency(r, 0), potency(r, 2)]).toEqual([850, 400]);
    expect(potency(run(["bhavacakra"], { gauges: { ninki: 50 }, ...up("meisui") }), 0)).toBe(550);
  });
  it("Dream Within a Dream hits three times, each with its own luck", () => {
    expect(mine(run(["dream_within_a_dream"], {}), 0).map((h) => h.potency)).toEqual([180, 180, 180]);
  });
});
it("the standard opener works from start to end", () => {
  const r = run(["suiton", "kassatsu", "spinning_edge", "potion", "gust_slash", "dokumori", "bunshin", "phantom_kamaitachi", "armor_crush", "kunais_bane", "hyosho_ranryu", "dream_within_a_dream", "raiton",
    "ten_chi_jin", "fuma_shuriken", "raiton", "suiton", "meisui", "fleeting_raiju", "zesho_meppo", "tenri_jindo", "fleeting_raiju", "raiton", "fleeting_raiju", "spinning_edge", "gust_slash", "bhavacakra"], undefined, { prepullMs: 5000 });
  expect(problems(r)).toEqual([]);
  expect(warnings(r)).toEqual([]);
});
