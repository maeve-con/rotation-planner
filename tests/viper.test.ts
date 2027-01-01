import { describe, expect, it } from "vitest";
import { DEFAULT_GEAR, JOBS, PRESET_FIGHTS } from "../src/data";
import { usualGcdMs } from "../src/engine/damage";
import { simulate, type SimInput } from "../src/engine/simulate";
import { DEFAULT_SETTINGS } from "./settings";
import type { InitialState } from "../src/engine/types";

const job = JOBS.VPR!, gear = DEFAULT_GEAR.find((g) => g.job === "VPR")!, dummy = PRESET_FIGHTS.find((f) => f.id === "striking-dummy")!;
const input = (ids: string[], state?: Partial<InitialState>): SimInput => ({
  job, fight: dummy, gear, prepullMs: 0, settings: { ...DEFAULT_SETTINGS, partyBonusPct: 0 }, steps: ids.map((actionId, i) => ({ id: `${i}`, actionId })),
  focus: state ? { startMs: 0, endMs: dummy.durationMs, initialState: { gauges: {}, statuses: [], cooldowns: [], ...state } } : null,
});
const run = (...a: Parameters<typeof input>) => simulate(input(...a));
const problems = (r: ReturnType<typeof run>) => r.steps.flatMap((s) => (s.problem ? [`${s.actionId}: ${s.problem.text}`] : []));
const warnings = (r: ReturnType<typeof run>) => r.steps.flatMap((s) => s.warnings);
const potency = (r: ReturnType<typeof run>, i: number) => Math.round(r.hits.find((h) => h.stepId === `${i}`)!.potency);
const up = (...ids: string[]) => ({ statuses: ids.map((id) => ({ id, remainingMs: 30_000 })) });
const has = (r: ReturnType<typeof run>, i: number, id: string) => r.steps[i]!.after.statuses.find((s) => s.id === id);

describe("speed", () => {
  it("the default sets are 2.12, 2.11 and 2.10 with Swiftscaled", () => {
    expect(DEFAULT_GEAR.filter((g) => g.job === "VPR" && !g.fight).map((g) => usualGcdMs(job, g.stats.skillSpeed))).toEqual([2120, 2110, 2100]);
  });
  it("Swiftscaled shortens every GCD, whatever its length", () => {
    const g = { gauges: { offerings: 50, coils: 1 }, ...up("swiftscaled") };
    const r = run(["steel_fangs", "vicewinder", "uncoiled_fury", "reawaken", "first_generation"], g);
    expect(problems(r)).toEqual([]);
    expect(r.steps.map((s) => s.recastMs)).toEqual([2120, 2550, 2970, 1870, 1700]);
  });
});
describe("dual wield", () => {
  it("each finisher makes the next one stronger", () => {
    const r = run(["steel_fangs", "hunters_sting", "flanksting_strike", "reaving_fangs", "swiftskins_sting", "hindsting_strike", "steel_fangs", "hunters_sting", "flanksbane_fang", "reaving_fangs", "swiftskins_sting", "hindsbane_fang"]);
    expect(problems(r)).toEqual([]);
    expect([0, 2, 3, 5, 6, 8, 9, 11].map((i) => Math.round(r.hits.find((h) => h.stepId === `${i}`)!.potency / (i > 1 ? 1.1 : 1)))).toEqual([200, 400, 300, 500, 300, 500, 300, 500]);
    expect(r.gaugeLog.offerings!.at(-1)!.value).toBe(40);
  });
  it("the wrong finisher loses the venom you had", () => {
    expect(warnings(run(["steel_fangs", "swiftskins_sting", "hindsbane_fang"], up("hindstung_venom")))).toEqual(["Loses Hindstung Venom"]);
  });
  it("Death Rattle only works right after a finisher", () => {
    const start = ["steel_fangs", "hunters_sting", "flanksting_strike"];
    expect(problems(run([...start, "death_rattle"]))).toEqual([]);
    const late = run([...start, "steel_fangs", "death_rattle"]);
    expect(problems(late)[0]).toMatch(/needs Death Rattle Ready/);
    expect(warnings(late)).toEqual(["Loses Death Rattle Ready"]);
  });
});
describe("Vicewinder", () => {
  it("opens each coil once, in either order, without touching the combo", () => {
    for (const [a, b] of [["hunters_coil", "swiftskins_coil"], ["swiftskins_coil", "hunters_coil"]] as const) expect(problems(run(["steel_fangs", "vicewinder", a, b, "hunters_sting"], {}))).toEqual([]);
    expect(problems(run(["vicewinder", "hunters_coil", "hunters_coil"], {}))[0]).toMatch(/needs Hunter's Coil Ready/);
  });
  it("can't be used again while a coil is left", () => {
    expect(problems(run(["vicewinder", "hunters_coil", "vicewinder"], {}))[0]).toMatch(/wastes the coils you have left/);
  });
  it("Twinfang and Twinblood Bite are both stronger in the right order", () => {
    const pots = (coil: string, a: string, b: string) => { const r = run(["vicewinder", coil, a, b], up("hunters_instinct")); expect(problems(r)).toEqual([]); return [2, 3].map((i) => Math.round(potency(r, i) / 1.1)); };
    expect(pots("hunters_coil", "twinfang_bite", "twinblood_bite")).toEqual([170, 170]);
    expect(pots("hunters_coil", "twinblood_bite", "twinfang_bite")).toEqual([120, 170]);
    expect(pots("swiftskins_coil", "twinblood_bite", "twinfang_bite")).toEqual([170, 170]);
    expect(problems(run(["vicewinder", "hunters_coil", "twinfang_bite", "swiftskins_coil", "twinblood_bite", "twinfang_bite", "hunters_coil"], {})).length).toBe(1);
    expect(problems(run(["twinfang_bite"], {}))).toEqual(["twinfang_bite: Twinfang Bite must come after Hunter's Coil or after Swiftskin's Coil"]);
  });
  it("Uncoiled Fury and its two follow-ups", () => {
    const r = run(["uncoiled_fury", "uncoiled_twinfang", "uncoiled_twinblood"], { gauges: { coils: 1 } });
    expect([1, 2].map((i) => potency(r, i))).toEqual([170, 170]);
    expect(problems(run(["uncoiled_fury"], {}))[0]).toMatch(/needs 1 Coil, you have 0/);
  });
});
describe("Reawaken", () => {
  const all = ["reawaken", "first_generation", "first_legacy", "second_generation", "second_legacy", "third_generation", "third_legacy", "fourth_generation", "fourth_legacy", "ouroboros"];
  it("costs 50, and every step gets its full potency", () => {
    const r = run([...all, "steel_fangs"], { gauges: { offerings: 50 } });
    expect(problems(r)).toEqual([]);
    expect([1, 3, 5, 7].map((i) => potency(r, i))).toEqual([680, 680, 680, 680]);
    expect(r.steps.map((s) => s.after.gauges.tribute).slice(0, 10)).toEqual([5, 4, 4, 3, 3, 2, 2, 1, 1, 0]);
    expect(has(r, 9, "reawakened")).toBeUndefined();
  });
  it("Serpent's Ire makes one free, so two fit in a row", () => {
    const r = run(["steel_fangs", "serpents_ire", ...all, ...all], { gauges: { offerings: 50 } });
    expect(problems(r)).toEqual([]);
    expect(r.gaugeLog.offerings!.at(-1)!.value).toBe(0);
  });
  it("basic skills and coils are replaced while it's up", () => {
    expect(problems(run(["reawaken", "steel_fangs"], { gauges: { offerings: 50 } }))[0]).toMatch(/can't be used during Reawakened/);
    expect(problems(run(["reawaken", "second_generation"], { gauges: { offerings: 50 } })).length).toBe(1);
  });
  it("Ouroboros early skips the rest, only if you allow it, and doesn't get in the way of the next one", () => {
    const i = input(["reawaken", "first_generation", "ouroboros", "reawaken"], { gauges: { offerings: 100 } });
    expect(simulate(i).steps[2]!.problem).toMatchObject({ code: "combo", canBreak: true });
    expect(simulate({ ...i, steps: i.steps.map((s, k) => (k === 2 ? { ...s, breaksCombo: true } : s)) }).steps.flatMap((s) => (s.problem ? [s.problem.text] : []))).toEqual([]);
  });
});
it("the standard opener works from start to end", () => {
  const r = run(["reaving_fangs", "serpents_ire", "swiftskins_sting", "vicewinder", "potion", "hunters_coil", "twinfang_bite", "twinblood_bite", "swiftskins_coil", "twinblood_bite", "twinfang_bite",
    "reawaken", "first_generation", "first_legacy", "second_generation", "second_legacy", "third_generation", "third_legacy", "fourth_generation", "fourth_legacy", "ouroboros",
    "uncoiled_fury", "uncoiled_twinfang", "uncoiled_twinblood", "uncoiled_fury", "uncoiled_twinfang", "uncoiled_twinblood", "hindsting_strike", "death_rattle", "vicewinder", "hunters_coil", "twinfang_bite", "twinblood_bite", "swiftskins_coil", "twinblood_bite", "twinfang_bite"]);
  expect([problems(r), warnings(r)]).toEqual([[], []]);
});
