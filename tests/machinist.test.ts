import { describe, expect, it } from "vitest";
import { DEFAULT_GEAR, JOBS, PRESET_FIGHTS } from "../src/data";
import { damageModel, usualGcdMs } from "../src/engine/damage";
import { clanBonus } from "../src/engine/gear";
import { simulate, type SimInput } from "../src/engine/simulate";
import type { Fight, GearSet, InitialState } from "../src/engine/types";
import { FROM_ZERO } from "./settings";

const job = JOBS.MCH!, gear = DEFAULT_GEAR.find((g) => g.job === "MCH")!, dummy = PRESET_FIGHTS.find((f) => f.id === "striking-dummy")!;
const run = (ids: string[], state?: Partial<InitialState>, more: Partial<SimInput> = {}) => simulate({
  job, fight: dummy, gear, prepullMs: 0, settings: { ...FROM_ZERO, partyBonusPct: 0 },
  steps: ids.map((x, i) => { const [actionId, at] = x.split("@"); return { id: `${i}`, actionId: actionId!, ...(at ? { atMs: +at * 1000 } : {}) }; }),
  focus: state ? { startMs: 0, endMs: dummy.durationMs, initialState: { gauges: {}, statuses: [], cooldowns: [], ...state } } : null, ...more,
});
type Run = ReturnType<typeof run>;
const problems = (r: Run) => r.steps.flatMap((s) => (s.problem ? [`${s.actionId}: ${s.problem.text}`] : []));
const warnings = (r: Run) => r.steps.flatMap((s) => s.warnings);
const mine = (r: Run, i: number) => r.hits.filter((h) => h.stepId === `${i}`);
/** Potency is weighed by luck, which Wildfire has none of. */
const noLuck = damageModel(gear, job, 0).roll(1000, "tick").base / damageModel(gear, job, 0).hit(1000, "tick");
const potency = (r: Run, i: number) => Math.round(mine(r, i)[0]!.potency);
const up = (...ids: string[]) => ({ statuses: ids.map((id) => ({ id, remainingMs: 30_000, ...(id === "overheated" ? { stacks: 5 } : {}) })) });
const blazing = (n: number) => Array<string>(n).fill("blazing_shot");
const awayAt = (startMs: number, endMs: number): Fight => { const f = structuredClone(dummy); f.targets[0]!.targetable = [{ startMs: 0, endMs: startMs }, { startMs: endMs, endMs: f.durationMs }]; return f; };

describe("damage", () => {
  it("matches what Xivgear's authors saw in game for the Queen with 50 Battery", () => {
    const seen: GearSet = { ...gear, weaponDamage: 134, racialBonus: clanBonus("Rava", job), stats: { main: 958, crit: 420, determination: 440, directHit: 420, skillSpeed: 420, tenacity: 420 } };
    const m = damageModel(seen, job, 0);
    expect([120, 340, 390].map((p) => m.roll(p, "pet").base)).toEqual([873, 2475, 2838]);
  });
  it("the 20% trait counts for everything but auto-attacks", () => {
    const without = damageModel(gear, { ...job, stats: { ...job.stats, traitMultiplier: 1 } }, 5), m = damageModel(gear, job, 5);
    for (const kind of ["direct", "tick", "pet"] as const) expect(m.roll(1000, kind).base / without.roll(1000, kind).base).toBeCloseTo(1.2, 3);
    expect(m.roll(1000, "auto")).toEqual(without.roll(1000, "auto"));
  });
  it("the default sets have no speed", () => {
    expect(DEFAULT_GEAR.filter((g) => g.job === "MCH" && (!g.fight || g.fight === "fru")).map((g) => usualGcdMs(job, g.stats.skillSpeed))).toEqual([2500, 2500, 2500, 2500, 2500]);
  });
});
describe("combo and tools", () => {
  it("Heat and Battery from the combo, and tools don't break it", () => {
    const r = run(["heated_split_shot", "drill", "heated_slug_shot", "air_anchor", "chain_saw", "excavator", "heated_clean_shot", "drill"]);
    expect(problems(r)).toEqual([]);
    expect([0, 1, 2, 3, 4, 5, 6].map((i) => potency(r, i))).toEqual([220, 660, 320, 660, 660, 660, 420]);
    expect([r.gaugeLog.heat!.at(-1)!.value, r.gaugeLog.battery!.at(-1)!.value]).toEqual([15, 70]);
  });
  it("Drill and Bioblaster share two charges, and speed doesn't shorten their 20s", () => {
    expect(problems(run(["drill", "bioblaster", "drill"]))[0]).toMatch(/Drill is on cooldown/);
    const fast = { ...gear, stats: { ...gear.stats, skillSpeed: 1500 } };
    expect(problems(run(["drill", "drill", "drill@19.9"], undefined, { gear: fast }))).toHaveLength(1);
    expect(problems(run(["drill", "drill", "drill@20"], undefined, { gear: fast }))).toEqual([]);
    expect(problems(run(["air_anchor", "air_anchor@39"], undefined, { gear: fast }))).toEqual([]);
  });
  it("Bioblaster: one hit, then five ticks", () => {
    expect(mine(run(["bioblaster"]), 0).map((h) => [h.kind, Math.round(h.potency)])).toEqual([["direct", 50], ...Array(5).fill(["tick", 50])]);
  });
});
describe("Reassemble", () => {
  it("makes the next weaponskill a critical direct hit, but not its damage over time", () => {
    const r = run(["reassemble", "drill", "drill"]), [a, b] = [mine(r, 1)[0]!, mine(r, 2)[0]!];
    expect([a.roll.crit[0], a.roll.direct[0], b.roll.direct[0] < 1]).toEqual([1, 1, true]);
    const bio = mine(run(["reassemble", "bioblaster"]), 1);
    expect([bio[0]!.roll.crit[0], bio[1]!.roll.crit[0] < 1]).toEqual([1, true]);
  });
  it("isn't used up by Full Metal Field or by abilities", () => {
    const r = run(["reassemble", "double_check", "full_metal_field", "drill"], up("full_metal_machinist"));
    expect(problems(r)).toEqual([]);
    expect([mine(r, 2)[0]!.roll.crit[0], mine(r, 3)[0]!.roll.crit[0]]).toEqual([1, 1]);
  });
});
describe("Hypercharge", () => {
  it("costs 50 Heat, or nothing after Barrel Stabilizer", () => {
    expect(problems(run(["hypercharge"]))[0]).toMatch(/needs 50 Heat/);
    const r = run(["heated_split_shot", "barrel_stabilizer", "hypercharge"], { gauges: { heat: 50 } });
    expect([problems(r), r.steps[2]!.after.gauges.heat]).toEqual([[], 55]);
  });
  it("five Blazing Shots, 1.5s apart whatever your speed, each 15s off Double Check and Checkmate", () => {
    const r = run(["double_check", "double_check", "double_check", "hypercharge", "blazing_shot", "double_check", ...blazing(5)], { gauges: { heat: 50 } }, { gear: { ...gear, stats: { ...gear.stats, skillSpeed: 1500 } } });
    expect(problems(r).map((x) => x.split(":")[0])).toEqual(["double_check", "blazing_shot"]);
    expect([r.steps[4]!.recastMs, potency(r, 4)]).toEqual([1500, 260]);
    expect(problems(run(["double_check", "double_check", "double_check", "hypercharge", ...blazing(2), "double_check"], { gauges: { heat: 50 } }))).toEqual([]);
  });
  it("other single-target weaponskills also get 20 more, without using a stack. AoE ones don't", () => {
    const r = run(["drill", "chain_saw", "auto_crossbow", "blazing_shot"], up("overheated"));
    expect([0, 1, 2, 3].map((i) => potency(r, i))).toEqual([680, 660, 180, 260]);
    expect(r.steps.map((s) => s.after.statuses.find((x) => x.id === "overheated")?.stacks)).toEqual([5, 5, 4, 3]);
  });
});
describe("Wildfire", () => {
  const wf = (ids: string[], more: Partial<SimInput> = {}) => { const r = run(ids, up("overheated"), more); return { r, hit: mine(r, 0)[0] }; };
  it("counts weaponskills that land in its 10s, up to 6, without luck", () => {
    const { r, hit } = wf(["wildfire", ...blazing(5), "drill", "drill"]);
    expect(problems(r)).toEqual([]);
    expect(hit).toMatchObject({ impactMs: 10_622, ghosted: false });
    expect(hit!.potency / noLuck).toBeCloseTo(1440, -1);
    expect([hit!.roll.crit[0], hit!.roll.direct[0]]).toEqual([0, 0]);
    expect(wf(["wildfire", "drill", "double_check", "checkmate", "air_anchor"]).hit!.potency / noLuck).toBeCloseTo(480, -1);
  });
  it("says so when fewer than 6 landed", () => {
    expect(warnings(wf(["wildfire", "heated_split_shot", "heated_slug_shot", "heated_clean_shot", "heated_split_shot", "heated_slug_shot"]).r)).toEqual(["Only 4 of 6 weaponskills landed in time"]);
  });
  it("Detonator sets it off early", () => {
    const { r, hit } = wf(["wildfire", "blazing_shot", "blazing_shot", "detonator", "blazing_shot"]);
    expect(problems(r)).toEqual([]);
    expect(hit!.potency / noLuck).toBeCloseTo(480, -1);
    expect([hit!.impactMs]).toEqual([r.steps[3]!.pressMs + 670]);
    expect(problems(run(["detonator"]))[0]).toMatch(/needs Wildfire/);
  });
  it("is lost if the boss is gone when it goes off", () => {
    expect(wf(["wildfire", ...blazing(5)], { fight: awayAt(9000, 20_000), focus: null }).hit?.ghosted ?? true).toBe(true);
    const r = run(["heated_split_shot", "wildfire", "drill"], undefined, { fight: awayAt(9000, 20_000) });
    expect(mine(r, 1)[0]!.ghosted).toBe(true);
  });
});
describe("Automaton Queen", () => {
  const queen = (battery: number, ids = ["automaton_queen"], more: Partial<SimInput> = {}) => run(ids, { gauges: { battery } }, more);
  const names = (r: Run) => mine(r, 0).map((h) => h.name.split(": ")[1]);
  it("uses all your Battery, and hits harder for it", () => {
    for (const [b, total] of [[50, 1330], [80, 2128], [100, 2660]] as const) {
      const r = queen(b);
      expect([r.steps[0]!.after.gauges.battery, mine(r, 0).reduce((n, h) => n + Math.round(h.potency), 0)]).toEqual([0, total]);
      expect(mine(r, 0).every((h) => h.kind === "pet")).toBe(true);
    }
    expect(problems(queen(40))[0]).toMatch(/needs 50 Battery/);
  });
  it("only one at a time", () => {
    const r = run(["automaton_queen", "air_anchor", "chain_saw", "excavator", "automaton_queen"], { gauges: { battery: 100 } });
    expect(problems(r)[0]).toMatch(/Automaton Queen/);
  });
  it("Queen Overdrive skips to her last two hits", () => {
    const r = queen(100, ["automaton_queen", "queen_overdrive@9"]);
    expect(problems(r)).toEqual([]);
    expect(names(r)).toEqual(["Roller Dash", "Arm Punch", "Pile Bunker", "Crowned Collider"]);
    expect(mine(r, 0).map((h) => h.impactMs)).toEqual([6462, 9488, 11_292, 14_010]);
    expect(r.pets[0]!.actions.filter((x) => x.lost).map((x) => x.name)).toEqual(["Arm Punch", "Arm Punch"]);
    expect(problems(queen(100, ["queen_overdrive"]))[0]).toMatch(/needs Automaton Queen/);
  });
  it("what she does while the boss is away is lost", () => {
    const r = run(["air_anchor", "chain_saw", "excavator", "automaton_queen"], undefined, { fight: awayAt(14_000, 30_000) });
    expect(problems(r)).toEqual([]);
    expect(r.pets[0]!.actions.map((x) => x.lost)).toEqual([false, true, true, true, true, true]);
  });
});
it("Flamethrower ticks every second until your next action, and stops auto-attacks", () => {
  const r = run(["flamethrower", "scattergun@5"]);
  expect([mine(r, 0).length, warnings(r)]).toEqual([5, ["Cut short: 5 ticks were left when you used Scattergun"]]);
  expect(r.hits.filter((h) => h.kind === "auto" && h.snapshotMs > 0 && h.snapshotMs < 5000)).toEqual([]);
  expect(r.hits.some((h) => h.kind === "auto" && h.snapshotMs >= 5000 && h.snapshotMs < 6000)).toBe(true);
});
it("the standard opener works from start to end", () => {
  const r = run(["reassemble", "air_anchor", "checkmate", "double_check", "drill", "barrel_stabilizer", "chain_saw", "excavator", "automaton_queen", "reassemble", "drill", "checkmate", "wildfire", "full_metal_field", "double_check", "hypercharge",
    "blazing_shot", "checkmate", "blazing_shot", "double_check", "blazing_shot", "checkmate", "blazing_shot", "double_check", "blazing_shot", "checkmate", "drill", "double_check", "checkmate", "heated_split_shot", "double_check", "heated_slug_shot", "heated_clean_shot"], undefined, { prepullMs: 5000, settings: { ...FROM_ZERO, pullHitMs: 100 } });
  expect(problems(r)).toEqual([]);
  expect(warnings(r)).toEqual([]);
  expect(mine(r, 12)[0]!.potency / noLuck).toBeCloseTo(1440, -1);
});
