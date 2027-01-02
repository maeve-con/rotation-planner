import { describe, expect, it } from "vitest";
import { DEFAULT_GEAR, JOBS, PRESET_FIGHTS } from "../src/data";
import { killablePhases, setKillTime } from "../src/engine/killTimes";
import { simulate, tryInsert, type SimInput } from "../src/engine/simulate";
import { PlanSchema, type Step } from "../src/engine/types";
import { newPlan, placeAt, removeSteps, snapBack } from "../src/state";

const job = JOBS.DRK!, fight = PRESET_FIGHTS.find((f) => f.id === "striking-dummy")!, umad = PRESET_FIGHTS.find((f) => f.id === "umad")!;
const input = (steps: Step[], extra: Partial<SimInput> = {}): SimInput => ({ job, fight, gear: DEFAULT_GEAR[0]!, steps, prepullMs: 0, focus: null, settings: { extraLockMs: 100, partyBonusPct: 5, pullHitMs: null }, ...extra });
const S = (actionId: string, extra: Partial<Step> = {}): Step => ({ id: actionId, actionId, ...extra });
const times = (steps: Step[]) => simulate(input(steps)).steps.map((s) => [s.actionId, s.pressMs, s.problem?.code ?? null]);
const planOf = (steps: Step[]) => { const p = newPlan("umad", "x", "7.5"); return { ...p, rows: [{ ...p.rows[0]!, steps }] }; };
const put = (steps: Step[], ids: string[], ms: number) => { const p = planOf(steps); return placeAt(p.rows[0]!.id, new Set(ids), ms, simulate(input(steps)))(p).rows[0]!.steps; };

describe("unsnapped actions", () => {
  it("start at their time with nothing before them, and what follows carries on from there", () => {
    expect(times([S("hard_slash", { atMs: 300_000 }), S("syphon_strike")])).toEqual([["hard_slash", 300_000, null], ["syphon_strike", 302_500, null]]);
  });
  it("empty time isn't clipping, but a weave that delays the GCD still is", () => {
    const clip = (steps: Step[]) => simulate(input(steps)).steps.at(-1)!.clipMs;
    expect(clip([S("hard_slash"), S("living_shadow", { atMs: 100_000 }), S("syphon_strike")])).toBe(0);
    expect(clip([S("hard_slash"), S("living_shadow", { atMs: 2300 }), S("syphon_strike")])).toBe(500);
  });
  it("MP keeps ticking through the empty time", () => {
    const r = simulate(input([S("edge_of_shadow"), S("hard_slash", { atMs: 60_000 })]));
    expect(r.steps[0]!.after.gauges.mp).toBe(7000);
    expect(r.steps[1]!.after.gauges.mp).toBe(10_000);
  });
  it("can't overlap what comes before, and say so", () => {
    const r = simulate(input([S("hard_slash"), S("syphon_strike", { atMs: 1000 })]));
    expect(r.steps[1]).toMatchObject({ pressMs: 2500, heldMs: 0 });
    expect(r.steps[1]!.warnings.join()).toMatch(/1\.50s later than you set/);
  });
  it("filling in the time before one doesn't move it", () => {
    const steps = [S("hard_slash"), S("living_shadow", { atMs: 100_000 })];
    const more = [steps[0]!, S("syphon_strike"), S("souleater"), steps[1]!];
    expect(times(more).at(-1)).toEqual(["living_shadow", 100_000, null]);
    expect(tryInsert(input(steps), 1, S("syphon_strike")).breaks).toBe(0);
  });
  it("dragging one out of a chain closes the gap it leaves", () => {
    const steps = put([S("hard_slash"), S("syphon_strike"), S("souleater"), S("bloodspiller")], ["bloodspiller"], 200_000);
    expect(steps.map((s) => [s.id, s.atMs])).toEqual([["hard_slash", undefined], ["syphon_strike", undefined], ["souleater", undefined], ["bloodspiller", 200_000]]);
    const out = put([S("hard_slash"), S("living_shadow"), S("syphon_strike")], ["living_shadow"], 200_000);
    expect(out.map((s) => s.id)).toEqual(["hard_slash", "syphon_strike", "living_shadow"]);
    expect(out[1]!.atMs).toBeUndefined();
  });
  it("what it was holding in place stays there when it's moved or removed", () => {
    const steps = [S("hard_slash", { atMs: 60_000 }), S("living_shadow"), S("syphon_strike")];
    const before = times(steps);
    const moved = put(steps, ["hard_slash"], 120_000);
    expect(moved.map((s) => s.id)).toEqual(["living_shadow", "syphon_strike", "hard_slash"]);
    expect(moved[0]!.atMs).toBe(before[1]![1]);
    const p = planOf(steps);
    expect(removeSteps(p.rows[0]!.id, new Set(["hard_slash"]), simulate(input(steps)))(p).rows[0]!.steps[0]).toMatchObject({ id: "living_shadow", atMs: before[1]![1] });
  });
  it("several chosen actions move together, behind the first", () => {
    const steps = put([S("shadowstride"), S("hard_slash"), S("syphon_strike"), S("souleater")], ["hard_slash", "syphon_strike", "souleater"], 90_000);
    expect(steps.map((s) => s.atMs)).toEqual([undefined, 90_000, undefined, undefined]);
    expect(times(steps).slice(1)).toEqual([["hard_slash", 90_000, null], ["syphon_strike", 92_500, null], ["souleater", 95_000, null]]);
  });
  it("a pet carries on through time left empty on purpose", () => {
    const pet = (steps: Step[]) => simulate(input(steps)).pets[0]!.actions.filter((a) => a.lost).length;
    expect(pet([S("living_shadow", { atMs: 60_000 }), S("hard_slash", { atMs: 200_000 })])).toBe(0);
    // An ordinary wait in the chain still counts as you not attacking.
    expect(pet([S("living_shadow"), S("hard_slash", { waitMs: 100_000 })])).toBe(5);
  });
  it("snapping back puts it right after the one before", () => {
    const p = planOf([S("hard_slash"), S("syphon_strike", { atMs: 20_000 })]);
    expect(times(snapBack(p.rows[0]!.id, new Set(["syphon_strike"]))(p).rows[0]!.steps)[1]).toEqual(["syphon_strike", 2500, null]);
  });
  it("stays at the same place in its phase when a kill time changes", () => {
    const p5 = umad.phases[4]!.startMs - 10_000; // as shown with P3's usual kill
    const plan = setKillTime(planOf([S("hard_slash", { atMs: p5 + 5000 }), S("living_shadow", { atMs: 1000 })]), umad, "p3", killablePhases(umad)[0]!.usualMs - 8_000);
    expect(plan.rows[0]!.steps.map((s) => s.atMs)).toEqual([p5 - 3_000, 1000]);
    expect(() => PlanSchema.parse(plan)).not.toThrow();
  });
});
