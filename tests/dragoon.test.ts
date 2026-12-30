import { describe, expect, it } from "vitest";
import { DEFAULT_GEAR, JOBS, PRESET_FIGHTS } from "../src/data";
import { critFactor, critMultiplier, critRate, damageModel } from "../src/engine/damage";
import { DEFAULT_SETTINGS, simulate, totals, tryPlace, type SimInput } from "../src/engine/simulate";
import type { Fight, InitialState } from "../src/engine/types";

const job = JOBS.DRG!, gear = DEFAULT_GEAR.find((g) => g.job === "DRG")!, dummy = PRESET_FIGHTS.find((f) => f.id === "striking-dummy")!;
const input = (ids: string[], state?: Partial<InitialState>, fight: Fight = dummy): SimInput => ({
  job, fight, gear, steps: ids.map((x, i) => { const [actionId, at] = x.split("@"); return { id: `${i}`, actionId: actionId!, ...(at ? { atMs: +at * 1000 } : {}) }; }),
  prepullMs: 0, focus: state ? { startMs: 0, endMs: fight.durationMs, initialState: { gauges: {}, statuses: [], cooldowns: [], ...state } } : null, settings: DEFAULT_SETTINGS,
});
const run = (ids: string[], state?: Partial<InitialState>, fight?: Fight) => simulate(input(ids, state, fight));
const problems = (r: ReturnType<typeof run>) => r.steps.flatMap((s) => (s.problem ? [`${s.actionId}: ${s.problem.text}`] : []));
const potency = (r: ReturnType<typeof run>, id: number, kind = "direct") => r.hits.filter((h) => h.stepId === `${id}` && h.kind === kind).reduce((n, h) => n + h.potency, 0);
const fill = (ids: string[], id: string) => { const r = tryPlace(input(ids), ids.length, { id: "new", actionId: id }); return r.problem ? r.problem.text : r.fill.map((a) => a.id); };
const has = (r: ReturnType<typeof run>, i: number, s: string) => r.steps[i]!.after.statuses.find((x) => x.id === s);
const SPIRAL = ["true_thrust", "spiral_blow", "chaotic_spring", "wheeling_thrust"], LANCE = ["true_thrust", "lance_barrage", "heavens_thrust", "fang_and_claw"];
const c = gear.stats.crit;

describe("Dragoon combos", () => {
  it("both five-part combos end in Drakesbane", () => {
    for (const x of [SPIRAL, LANCE]) expect(problems(run([...x, "drakesbane"]))).toEqual([]);
    expect(problems(run(["true_thrust", "lance_barrage", "wheeling_thrust"]))[0]).toMatch(/would break the combo. Heavens' Thrust comes next/);
  });
  it("Drakesbane turns True Thrust into Raiden Thrust, which starts both combos", () => {
    const r = run([...SPIRAL, "drakesbane", "raiden_thrust", ...LANCE.slice(1), "drakesbane", "raiden_thrust"]);
    expect(problems(r)).toEqual([]);
    expect(r.steps.at(-1)!.after.gauges.focus).toBe(1);
    expect(r.gaugeLog.focus!.at(-1)!.value).toBe(2);
    expect(problems(run([...SPIRAL, "drakesbane", "true_thrust"]))[0]).toMatch(/replaced/);
  });
  it("Piercing Talon doesn't use up Draconian Fire", () => expect(problems(run([...SPIRAL, "drakesbane", "piercing_talon", "raiden_thrust"]))).toEqual([]));
  it("clicking Drakesbane finishes the combo you're in", () => {
    expect(fill(SPIRAL.slice(0, 2), "drakesbane")).toEqual(["chaotic_spring", "wheeling_thrust"]);
    expect(fill(LANCE.slice(0, 2), "drakesbane")).toEqual(["heavens_thrust", "fang_and_claw"]);
  });
  it("outside a combo it brings the one used longest ago, Spiral Blow's first", () => {
    expect(fill([], "drakesbane")).toEqual(SPIRAL);
    expect(fill([...SPIRAL, "drakesbane"], "drakesbane")).toEqual(["raiden_thrust", ...LANCE.slice(1)]);
    expect(fill([...SPIRAL, "drakesbane", "raiden_thrust", ...LANCE.slice(1), "drakesbane"], "drakesbane")).toEqual(["raiden_thrust", ...SPIRAL.slice(1)]);
  });
  it("positionals always count", () => expect([2, 3].map((i) => Math.round(potency(run(SPIRAL), i)))).toEqual([374, 374]));
  it("Spiral Blow has Power Surge itself when it's still up", () => {
    const r = run([...SPIRAL, "drakesbane", "raiden_thrust", "spiral_blow"]);
    expect(Math.round(potency(r, 1))).toBe(300);
    expect(Math.round(potency(r, 6))).toBe(330);
    expect(has(r, 6, "power_surge")!.remainingMs).toBe(30_000);
  });
});

describe("critical hits", () => {
  it("Battle Litany raises potency and DPS by the same amount", () => {
    const plain = run(["true_thrust"]), lit = run(["battle_litany", "true_thrust"]);
    const more = (1 + (critRate(c) + 0.1) * (critMultiplier(c) - 1)) / (1 + critRate(c) * (critMultiplier(c) - 1));
    expect(more).toBeGreaterThan(1.04);
    expect(potency(lit, 1)).toBeCloseTo(230 * more, 6);
    expect(lit.hits.find((h) => h.stepId === "1")!.damage / plain.hits.find((h) => h.stepId === "0")!.damage).toBeCloseTo(more, 6);
  });
  it("Life Surge makes one weaponskill a critical hit", () => {
    const r = run(["life_surge", "true_thrust", "spiral_blow"]);
    expect(potency(r, 1)).toBeCloseTo((230 * critMultiplier(c)) / (1 + critRate(c) * (critMultiplier(c) - 1)), 6);
    expect(potency(r, 2)).toBe(300);
    expect(potency(run(["life_surge", "high_jump", "true_thrust"]), 1)).toBe(400);
  });
  it("a guaranteed critical hit still gains from Battle Litany, by a tenth of its bonus", () => {
    const m = critMultiplier(c);
    expect(critFactor(c, { sureCrit: true, critRate: 0.1 }) / critFactor(c, { sureCrit: true })).toBeCloseTo(1 + (m - 1) * 0.1, 2);
    // The example The Balance gives for Reassemble: 1.25 × crit × (1 + rate × (crit - 1))
    const d = damageModel(gear, job, 5), both = { sureCrit: true, sureDirect: true };
    expect(d.hit(660, "direct", { ...both, critRate: 0.1 }) / d.hit(660, "direct", both)).toBeCloseTo(1 + (m - 1) * 0.1, 2);
    expect(potency(run(["battle_litany", "life_surge", "true_thrust"]), 2)).toBeGreaterThan(potency(run(["life_surge", "true_thrust"]), 1) * 1.05);
  });
  it("a row's potency and DPS agree on which buff order is better", () => {
    const sum = (ids: string[]) => { const s = run(ids); return totals(s, dummy, 30_000); };
    const a = sum(["true_thrust", "life_surge", "lance_barrage", "heavens_thrust"]), b = sum(["true_thrust", "lance_barrage", "life_surge", "heavens_thrust"]);
    expect(b.potency).toBeGreaterThan(a.potency);
    expect(b.dps).toBeGreaterThan(a.dps);
  });
});

describe("damage over time", () => {
  const spring = { combos: ["spiral_blow"] };
  it("8 ticks, faster with skill speed only in damage", () => {
    const r = run(["chaotic_spring"], spring);
    expect(potency(r, 0, "tick")).toBe(360);
    const fast = damageModel({ ...gear, stats: { ...gear.stats, skillSpeed: 1420 } }, job, 5), slow = damageModel(gear, job, 5);
    expect(fast.hit(45, "tick") / slow.hit(45, "tick")).toBeCloseTo(1.046, 2);
    expect(fast.hit(340, "direct")).toBe(slow.hit(340, "direct"));
  });
  it("used again early, the new one takes over and the ticks left are gone", () => {
    const r = run([...SPIRAL, "drakesbane", "raiden_thrust", "spiral_blow", "chaotic_spring"]), second = r.steps[7]!.pressMs;
    const ticks = r.hits.filter((h) => h.kind === "tick"), first = ticks.filter((h) => h.stepId === "2");
    expect(first).toHaveLength(4);
    expect(first.every((h) => h.impactMs < second)).toBe(true);
    expect(ticks.filter((h) => h.stepId === "7")).toHaveLength(8);
    expect(r.steps[7]!.warnings[0]).toMatch(/4 ticks of it are lost/);
  });
  it("keeps the buffs from when it was put on, after they end", () => {
    const r = run(["battle_litany", "lance_charge", "chaotic_spring"], spring), all = r.hits.filter((h) => h.kind === "tick").map((h) => h.potency);
    expect(new Set(all.map((x) => x.toFixed(6))).size).toBe(1);
    expect(all[0]).toBeGreaterThan(45 * 1.1 * 1.04);
    expect(r.hits.filter((h) => h.kind === "tick").at(-1)!.impactMs).toBeGreaterThan(20_700);
    const late = run(["chaotic_spring", "lance_charge", "battle_litany"], spring);
    expect(late.hits.filter((h) => h.kind === "tick").every((h) => h.potency === 45)).toBe(true);
  });
  it("Life Surge doesn't make its ticks critical", () => {
    const r = run(["life_surge", "chaotic_spring"], spring);
    expect(potency(r, 1)).toBeGreaterThan(340);
    expect(potency(r, 1, "tick")).toBe(360);
  });
  it("a ghosted Chaotic Spring puts nothing on the boss", () => {
    const f: Fight = { ...dummy, targets: [{ ...dummy.targets[0]!, targetable: [{ startMs: 0, endMs: 200 }, { startMs: 5000, endMs: 60_000 }] }] };
    const r = run(["chaotic_spring"], spring, f);
    expect(r.hits.filter((h) => h.stepId === "0").every((h) => h.ghosted)).toBe(true);
    expect(has(r, 0, "chaotic_spring")).toBeUndefined();
  });
});

describe("Life of the Dragon", () => {
  it("unlocks Nastrond once, Stardiver, then Starcross", () => {
    expect(problems(run(["geirskogul", "nastrond", "stardiver", "starcross"]))).toEqual([]);
    expect(problems(run(["stardiver"]))[0]).toMatch(/needs Life of the Dragon/);
  });
  it("Starcross is lost when it ends", () => {
    const r = run(["geirskogul", "stardiver@15", "starcross@21"]);
    expect(has(r, 1, "starcross_ready")!.remainingMs).toBeLessThan(5001);
    expect(problems(r)[0]).toMatch(/needs Starcross Ready/);
  });
  it("Stardiver locks you for 1.5s", () => { const s = run(["geirskogul", "stardiver"]).steps[1]!; expect(s.freeMs - s.pressMs).toBe(1600); });
});

it("the default set: a two-handed weapon, no tenacity", () => {
  expect(gear.stats).toMatchObject({ tenacity: 420, skillSpeed: 420 });
  expect([gear.weaponDamage, gear.build!.items.weapon!.id]).toEqual([158, 51003]);
});
it("every skill can be placed when it has what it needs", () => {
  for (const a of job.actions) {
    const state = { gauges: { focus: 2 }, statuses: a.requires.map((r) => ({ id: r.status, remainingMs: 20_000 })), cooldowns: [], combos: a.combo ? [a.combo] : [] };
    expect(tryPlace(input([], state), 0, { id: "x", actionId: a.id }).problem, a.name).toBeNull();
  }
});
it("stays quick on a long row", () => {
  const loop = [...SPIRAL, "drakesbane"], ids = [...loop, ...Array.from({ length: 36 }, (_, i) => ["raiden_thrust", ...(i % 2 ? SPIRAL : LANCE).slice(1), "drakesbane"]).flat()];
  const i = input(ids), t = performance.now(), before = simulate(i);
  for (const a of job.actions) tryPlace(i, ids.length, { id: "x", actionId: a.id }, before);
  const ms = performance.now() - t; console.log(`${ids.length} actions, every skill checked in ${ms.toFixed(0)}ms`);
  expect(ms).toBeLessThan(1500);
});
