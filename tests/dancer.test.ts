import { describe, expect, it } from "vitest";
import { DEFAULT_GEAR, JOBS, PRESET_FIGHTS } from "../src/data";
import { damageModel } from "../src/engine/damage";
import { landedHits, simulate, type SimInput } from "../src/engine/simulate";
import type { InitialState, Step } from "../src/engine/types";
import { newPlan, rollProcs } from "../src/state";
import { FROM_ZERO } from "./settings";

const job = JOBS.DNC!, gear = DEFAULT_GEAR.find((g) => g.job === "DNC")!, dummy = PRESET_FIGHTS.find((f) => f.id === "striking-dummy")!;
type Given = string | Partial<Step> & { actionId: string };
const input = (ids: Given[], state?: Partial<InitialState>, more: Partial<SimInput> = {}): SimInput => ({
  job, fight: dummy, gear, prepullMs: 0, settings: { ...FROM_ZERO, partyBonusPct: 0 },
  steps: ids.map((x, i) => (typeof x === "string" ? { id: `${i}`, actionId: x } : { id: `${i}`, ...x })),
  focus: state ? { startMs: 0, endMs: dummy.durationMs, initialState: { gauges: {}, statuses: [], cooldowns: [], ...state } } : null, ...more,
});
const run = (...a: Parameters<typeof input>) => simulate(input(...a));
type Run = ReturnType<typeof run>;
const problems = (r: Run) => r.steps.flatMap((s) => (s.problem ? [`${s.actionId}: ${s.problem.text}`] : []));
const warnings = (r: Run) => r.steps.flatMap((s) => s.warnings);
const mine = (r: Run, i: number) => r.hits.filter((h) => h.stepId === `${i}`);
const up = (...ids: string[]) => ({ statuses: ids.map((id) => ({ id, remainingMs: 30_000 })) });
const has = (r: Run, i: number, id: string) => r.steps[i]!.after.statuses.some((s) => s.id === id);
const last = (r: Run, g: string) => r.gaugeLog[g]!.at(-1)!.value;

describe("procs", () => {
  const combo = ["cascade", "fountain", "cascade", "fountain"];
  it("saved-up chances: every second one works", () => {
    const r = run(combo);
    expect(problems(r)).toEqual([]);
    expect(r.steps.map((s) => s.chance?.got)).toEqual([0, 0, 1, 1]);
    expect([has(r, 1, "silken_symmetry"), has(r, 2, "silken_symmetry"), has(r, 3, "silken_flow")]).toEqual([false, true, true]);
  });
  it("a changed rate changes how soon", () => {
    expect(run(combo, undefined, { procs: { symmetry: 100, flow: 0 } }).steps.map((s) => s.chance?.got)).toEqual([1, 0, 1, 0]);
  });
  it("deciding one by hand leaves the rest as they were", () => {
    const r = run([{ actionId: "cascade", proc: true }, "reverse_cascade", "fountain", "cascade", "fountain", "cascade"]);
    expect(problems(r)).toEqual([]);
    expect(r.steps.map((s) => s.chance?.got)).toEqual([1, 0, 0, 0, 1, 1]);
  });
  it("needs its proc, and uses Silken before Flourishing", () => {
    expect(problems(run(["fountainfall"]))[0]).toMatch(/Fountainfall needs Silken Flow or Flourishing Flow/);
    const r = run(["reverse_cascade", "reverse_cascade", "reverse_cascade"], up("silken_symmetry", "flourishing_symmetry"));
    expect([has(r, 0, "silken_symmetry"), has(r, 0, "flourishing_symmetry")]).toEqual([false, true]);
    expect(problems(r)).toHaveLength(1);
  });
  it("says so when a proc is wasted", () => {
    expect(warnings(run([{ actionId: "cascade", proc: true }], up("silken_symmetry")))).toEqual(["Silken Symmetry was already up, so one is wasted"]);
  });
  it("feathers: up to 4, and Fan Dance uses one", () => {
    const yes = (actionId: string) => ({ actionId, proc: true });
    const r = run([yes("reverse_cascade"), yes("fountainfall"), yes("fan_dance"), "fan_dance_iii"], up("silken_symmetry", "silken_flow"));
    expect([problems(r), last(r, "feathers")]).toEqual([[], 1]);
    expect(problems(run(["fan_dance"]))[0]).toMatch(/needs 1 Feather, you have 0/);
  });
  it("Roll procs decides every one, and going back clears them", () => {
    const plan = { ...newPlan("DNC", dummy.id, gear.id), rows: [{ id: "r", label: "A", gearSetId: null, prepullMs: 0, steps: input(combo).steps }] }, sim = run(combo);
    const rolled = rollProcs("r", sim, () => 0.4)(plan);
    expect(rolled.rows[0]!.steps.map((s) => s.proc)).toEqual([true, true, true, true]);
    expect(rollProcs("r", sim, null)(rolled).rows[0]!.steps.map((s) => s.proc)).toEqual([undefined, undefined, undefined, undefined]);
  });
});
describe("dances", () => {
  it("Standard Step takes 3.5s with its steps, Technical Step 5.5s, and the finishes 1.5s", () => {
    const r = run(["standard_step", "standard_finish", "technical_step", "technical_finish", "cascade"]);
    expect(problems(r)).toEqual([]);
    expect(r.steps.map((s) => s.pressMs)).toEqual([0, 3500, 5000, 10_500, 12_000]);
    expect([mine(r, 1)[0]!.potency, Math.round(mine(r, 3)[0]!.potency / 1.05)]).toEqual([850, 1300]);
  });
  it("nothing else works while dancing, except a potion", () => {
    expect(problems(run(["standard_step", "cascade"]))[0]).toMatch(/Only Standard Finish works while you're dancing/);
    expect(problems(run(["technical_step", "devilment"]))).toHaveLength(1);
    expect(problems(run(["technical_step", "potion", "technical_finish"]))).toEqual([]);
  });
  it("prepull: the finish lands at the pull", () => {
    const r = run(["standard_step", "standard_finish", "technical_step"], undefined, { prepullMs: 15_000, settings: { ...FROM_ZERO, pullHitMs: 100 } });
    expect([problems(r), r.steps[0]!.pressMs, mine(r, 1)[0]!.impactMs]).toEqual([[], -15_000, 100]);
  });
  it("Flourish turns Standard Step into Finishing Move, on the same cooldown", () => {
    const r = run(["flourish", "standard_step", "finishing_move", "last_dance"], {});
    expect(problems(r).map((x) => x.split(":")[0])).toEqual(["standard_step"]);
    expect(problems(run(["flourish", "finishing_move", "last_dance", "standard_step"], {}))[0]).toMatch(/Standard Step is on cooldown/);
  });
});
describe("Esprit", () => {
  const party = { settings: { ...FROM_ZERO, partyBonusPct: 5 } };
  it("only while a finish is up: 5 from the combo, 10 from procs", () => {
    expect(last(run(["cascade", "fountain"]), "esprit")).toBe(0);
    expect(last(run(["cascade", "fountain", "reverse_cascade"], up("standard_finish", "silken_symmetry")), "esprit")).toBe(20);
  });
  it("your partner adds about 2 per GCD, and the whole party 14 during Technical Finish", () => {
    const gcds = Array.from({ length: 8 }, (_, i) => (i % 2 ? "fountain" : "cascade"));
    const std = run(["standard_step", "standard_finish", ...gcds], undefined, party), tech = run(["standard_step", "standard_finish", "technical_step", "technical_finish", ...gcds.slice(0, 6)], undefined, party);
    const gained = (r: Run, from: number, to: number) => { const at = (t: number) => r.gaugeLog.esprit!.filter((x) => x.ms <= t).at(-1)!.value; return at(to) - at(from); };
    expect(gained(std, 5000, 15_000) - 20).toBeCloseTo(8, 0);
    expect((gained(tech, 13_000, 18_000) - 10) / 2).toBeCloseTo(14, 0);
  });
  it("a refreshed Standard Finish doesn't count your partner twice", () => {
    const r = run(["standard_step", "standard_finish", "flourish", { actionId: "finishing_move", atMs: 33_500 }, { actionId: "cascade", atMs: 50_000 }], undefined, party);
    expect(last(r, "esprit")).toBeCloseTo(0.8 * 52 + 5, 0);
  });
  it("Tillana gives 50, and Dance of the Dawn takes Saber Dance's place once", () => {
    const r = run(["tillana", "saber_dance", "dance_of_the_dawn", "saber_dance"], { ...up("flourishing_finish", "dance_of_the_dawn_ready"), gauges: { esprit: 50 } });
    expect(problems(r).map((x) => x.split(":")[0])).toEqual(["saber_dance"]);
    expect(r.steps[3]!.after.gauges.esprit).toBe(0);
  });
});
it("Devilment: 20% critical and direct hit rate, and a guaranteed hit gains from both", () => {
  const r = run(["cascade", "devilment", "fountain", "starfall_dance"]), m = damageModel(gear, job, 0), plain = m.roll(100, "direct"), lucky = mine(r, 2)[0]!.roll;
  expect([lucky.crit[0] - plain.crit[0], lucky.direct[0] - plain.direct[0]]).toEqual([expect.closeTo(0.2, 6), expect.closeTo(0.2, 6)]);
  const star = mine(r, 3)[0]!.roll, sure = m.roll(600, "direct", { sureCrit: true, sureDirect: true });
  expect([star.crit[0], star.direct[0]]).toEqual([1, 1]);
  expect(star.direct[1]).toBeCloseTo(1.25 * 1.05, 3);
  expect(star.crit[1]).toBeGreaterThan(sure.crit[1]);
});
it("the standard opener works from start to end", () => {
  const r = run(["standard_step", "standard_finish", "technical_step", "technical_finish", "devilment", "tillana", "flourish", "dance_of_the_dawn", "fan_dance_iv", "last_dance", "fan_dance_iii", "finishing_move", "starfall_dance", "reverse_cascade", "reverse_cascade", "fountainfall", "saber_dance", "fan_dance", "last_dance"],
    undefined, { prepullMs: 15_000, settings: { ...FROM_ZERO, pullHitMs: 100, partyBonusPct: 5 } });
  expect(problems(r).map((x) => x.split(":")[0])).toEqual(["reverse_cascade"]);
  expect(landedHits(r, r.lastActionEndMs).length).toBeGreaterThan(15);
});
