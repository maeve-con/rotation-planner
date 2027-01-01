import { describe, expect, it } from "vitest";
import { DEFAULT_GEAR, JOBS, PRESET_FIGHTS } from "../src/data";
import { damageModel } from "../src/engine/damage";
import { simulate, type SimInput } from "../src/engine/simulate";
import type { InitialState, Step } from "../src/engine/types";
import { newPlan, rollProcs } from "../src/state";
import { FROM_ZERO } from "./settings";

const job = JOBS.BRD!, gear = DEFAULT_GEAR.find((g) => g.job === "BRD")!, dummy = PRESET_FIGHTS.find((f) => f.id === "striking-dummy")!;
const slow = { ...gear, stats: { ...gear.stats, skillSpeed: 420 } };
type Given = string | Partial<Step> & { actionId: string };
const input = (ids: Given[], state?: Partial<InitialState>, more: Partial<SimInput> = {}): SimInput => ({
  job, fight: dummy, gear: slow, prepullMs: 0, settings: { ...FROM_ZERO, partyBonusPct: 0 },
  steps: ids.map((x, i) => (typeof x === "string" ? { id: `${i}`, actionId: x } : { id: `${i}`, ...x })),
  focus: state ? { startMs: 0, endMs: dummy.durationMs, initialState: { gauges: {}, statuses: [], cooldowns: [], ...state } } : null, ...more,
});
const run = (...a: Parameters<typeof input>) => simulate(input(...a));
type Run = ReturnType<typeof run>;
const problems = (r: Run) => r.steps.flatMap((s) => (s.problem ? [`${s.actionId}: ${s.problem.text}`] : []));
const warnings = (r: Run) => r.steps.flatMap((s) => s.warnings);
const mine = (r: Run, i: number) => r.hits.filter((h) => h.stepId === `${i}`);
const up = (...ids: string[]) => ({ statuses: ids.map((id) => ({ id, remainingMs: 30_000 })) });
const at = (actionId: string, s: number, more: Partial<Step> = {}) => ({ actionId, atMs: s * 1000, ...more });
const gaugeAt = (r: Run, g: string, ms: number) => r.gaugeLog[g]!.filter((x) => x.ms <= ms).at(-1)!.value;
const ALL = "1".repeat(14), NONE = "0".repeat(14);

describe("songs", () => {
  it("an 80% chance every 3s, saved up: four of five", () => {
    const r = run(["the_wanderers_minuet", at("burst_shot", 46)], {}), rolls = r.steps[0]!.rolls!;
    expect(rolls.ticks.map((x) => x.ms)).toEqual(Array.from({ length: 14 }, (_, i) => 3000 * (i + 1)));
    expect(rolls.ticks.map((x) => Number(x.got)).join("")).toBe("01111011110111");
    expect(gaugeAt(r, "soul_voice", 45_000)).toBe(55);
  });
  it("the Minuet: up to 3 for Pitch Perfect, which uses them all", () => {
    const pots = [1, 2, 3].map((n) => { const r = run([{ actionId: "the_wanderers_minuet", rolls: ALL }, at("pitch_perfect", 3 * n + 0.5)], {}); expect(problems(r)).toEqual([]); return mine(r, 1)[0]!; });
    const m = damageModel(slow, job, 0);
    expect(pots.map((h) => Math.round(h.roll.base / m.roll(100, "direct").base))).toEqual([1, 2, 4]);
    expect(pots.map((h) => h.roll.base)).toEqual([100, 220, 360].map((p) => m.roll(p, "direct").base));
    expect(warnings(run([{ actionId: "the_wanderers_minuet", rolls: ALL }, at("burst_shot", 12.5)], {}))[0]).toMatch(/Repertoire was already full at 0:12\.0/);
    expect(problems(run(["pitch_perfect"], { gauges: { repertoire: 3 } }))[0]).toMatch(/needs The Wanderer's Minuet/);
  });
  it("the Ballad takes 7.5s off Heartbreak Shot for each", () => {
    const shots = ["heartbreak_shot", "heartbreak_shot", "heartbreak_shot"];
    expect(problems(run([{ actionId: "mages_ballad", rolls: ALL }, ...shots, at("heartbreak_shot", 6.1)], {}))).toEqual([]);
    expect(problems(run([{ actionId: "mages_ballad", rolls: NONE }, ...shots, at("heartbreak_shot", 6.1)], {}))).toHaveLength(1);
  });
  it("the Paeon: 4% faster for each, up to 16%, and then the Muse", () => {
    const r = run([{ actionId: "armys_paeon", rolls: ALL }, ...[1, 4, 7, 10, 13, 16].map((s) => at("burst_shot", s)), at("mages_ballad", 20), at("burst_shot", 21), at("burst_shot", 31)], {});
    expect(problems(r)).toEqual([]);
    expect(r.steps.filter((s) => s.actionId === "burst_shot").map((s) => s.recastMs)).toEqual([2500, 2400, 2300, 2200, 2100, 2100, 2200, 2500]);
  });
  it("the Muse still works up to 30s after the Paeon ran out", () => {
    const after = (s: number) => run([{ actionId: "armys_paeon", rolls: ALL }, at("mages_ballad", s), at("burst_shot", s + 1)], {}).steps[2]!.recastMs;
    expect([after(60), after(80)]).toEqual([2200, 2500]);
  });
  it("a new song ends the old one and its stacks", () => {
    const r = run([{ actionId: "the_wanderers_minuet", rolls: ALL }, at("mages_ballad", 10), at("burst_shot", 20)], {});
    expect(r.steps[1]!.after.gauges.repertoire).toBe(0);
    expect(r.steps[0]!.rolls!.ticks).toHaveLength(3);
    expect(r.buffs.find((b) => b.id === "the_wanderers_minuet")!.endMs).toBe(10_000);
  });
  it("Empyreal Arrow always gives one, but only during a song", () => {
    const r = run([{ actionId: "the_wanderers_minuet", rolls: NONE }, "empyreal_arrow", "burst_shot", "pitch_perfect"], {});
    expect([problems(r), gaugeAt(r, "soul_voice", 9999)]).toEqual([[], 5]);
    expect(gaugeAt(run(["empyreal_arrow", "burst_shot"], {}), "soul_voice", 9999)).toBe(0);
  });
  it("a section can start in the middle of a song", () => {
    const r = run([at("burst_shot", 9)], { statuses: [{ id: "mages_ballad", remainingMs: 20_000 }] });
    expect(gaugeAt(r, "soul_voice", 8000)).toBe(10);
  });
  it("Roll procs also rolls the songs", () => {
    const ids = ["the_wanderers_minuet", at("burst_shot", 20)], plan = { ...newPlan("BRD", dummy.id, gear.id), rows: [{ id: "r", label: "A", gearSetId: null, prepullMs: 0, steps: input(ids, {}).steps }] };
    const rolled = rollProcs("r", run(ids, {}), () => 0.5)(plan).rows[0]!.steps;
    expect([rolled[0]!.rolls, rolled[1]!.proc]).toEqual([ALL, false]);
  });
});
describe("arrows", () => {
  it("Hawk's Eye: at 35%, the third try works", () => {
    const r = run(["burst_shot", "burst_shot", "burst_shot", "refulgent_arrow"]);
    expect([problems(r), r.steps.map((s) => s.chance?.got)]).toEqual([[], [0, 0, 1, undefined]]);
  });
  it("Barrage: Refulgent Arrow hits three times, and leaves Hawk's Eye", () => {
    const r = run(["barrage", "refulgent_arrow", "refulgent_arrow"], up("hawks_eye"));
    expect([problems(r), mine(r, 1).length, mine(r, 2).length]).toEqual([[], 3, 1]);
    expect(Math.round(mine(run(["barrage", "shadowbite"]), 1)[0]!.potency)).toBe(300);
  });
  it("Apex Arrow grows with Soul Voice, and gives Blast Arrow from 80", () => {
    const apex = (soul_voice: number) => { const r = run(["apex_arrow", "blast_arrow"], { gauges: { soul_voice } }); return [Math.round(mine(r, 0)[0]?.potency ?? 0), problems(r).length]; };
    expect([apex(20), apex(75), apex(80), apex(100)]).toEqual([[140, 1], [525, 1], [560, 0], [700, 0]]);
  });
  it("Radiant Finale and Encore depend on how many songs you sang", () => {
    const after = (...songs: string[]) => { const r = run([...songs, "radiant_finale", "burst_shot", "radiant_encore"], {}), n = songs.length; expect(problems(r)).toEqual([]); const s = songs.at(-1) === "mages_ballad" ? 1.01 : 1; return [mine(r, n + 1)[0]!, mine(r, n + 2)[0]!].map((h) => Math.round((h.damage / damageModel(slow, job, 0).hit(100, "direct")) * 100 / s)); };
    const one = after("mages_ballad"), three = after("the_wanderers_minuet", "armys_paeon", "mages_ballad");
    expect([one[0]! / 220, three[0]! / 220]).toEqual([expect.closeTo(1.02, 1), expect.closeTo(1.06, 1)]);
    expect([one[1], three[1]]).toEqual([expect.closeTo(700 * 1.02, -1), expect.closeTo(1100 * 1.06, -1)]);
    expect(problems(run(["radiant_finale"]))[0]).toMatch(/needs at least 1 Coda/);
  });
});
describe("damage over time", () => {
  const ticks = (r: Run, i: number) => mine(r, i).filter((h) => h.kind === "tick");
  it("Iron Jaws starts both again with the buffs you have then", () => {
    const r = run(["caustic_bite", "stormbite", at("raging_strikes", 41), at("iron_jaws", 44)]);
    expect([problems(r), warnings(r)]).toEqual([[], []]);
    expect([ticks(r, 0).length, ticks(r, 1).length, ticks(r, 3).length]).toEqual([14, 14, 30]);
    expect(ticks(r, 3)[0]!.damage / ticks(r, 0)[0]!.damage).toBeCloseTo(1.15, 6);
  });
  it("does nothing for one that already ended", () => {
    const r = run(["caustic_bite", at("iron_jaws", 47)]);
    expect([ticks(r, 1).length, warnings(r)[0]]).toEqual([0, "Neither Caustic Bite nor Stormbite is on the target, so there's nothing to start again"]);
  });
  it("early is pointed out", () => {
    expect(warnings(run(["stormbite", at("iron_jaws", 30)]))).toEqual(["Starts Stormbite again early, so 5 ticks of it are lost"]);
  });
});
it("the standard opener works from start to end", () => {
  const r = run(["stormbite", "the_wanderers_minuet", "empyreal_arrow", "caustic_bite", "battle_voice", "burst_shot", "radiant_finale", "raging_strikes", "burst_shot", "heartbreak_shot", "radiant_encore", "barrage", "refulgent_arrow", "sidewinder", "resonant_arrow", "burst_shot", "empyreal_arrow", "burst_shot", "pitch_perfect", "iron_jaws"], undefined, { settings: { ...FROM_ZERO, pullHitMs: 100 } });
  expect(problems(r)).toEqual([]);
});
