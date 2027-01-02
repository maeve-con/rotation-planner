import { describe, expect, it } from "vitest";
import { DEFAULT_GEAR, jobAt, JOBS, PRESET_FIGHTS } from "../src/data";
import { attackPower, damageModel, determination, recastWithSpeed } from "../src/engine/damage";
import { simulate, type SimInput } from "../src/engine/simulate";
import type { InitialState, Step } from "../src/engine/types";
import { DEFAULT_SETTINGS, FROM_ZERO } from "./settings";

const job = JOBS.RDM!, gear = DEFAULT_GEAR.find((g) => g.job === "RDM")!, dummy = PRESET_FIGHTS.find((f) => f.id === "striking-dummy")!;
type Given = string | Partial<Step> & { actionId: string };
const input = (ids: Given[], state?: Partial<InitialState>, more: Partial<SimInput> = {}): SimInput => ({
  job, fight: dummy, gear, prepullMs: 0, settings: { ...FROM_ZERO, partyBonusPct: 0 },
  steps: ids.map((x, i) => (typeof x === "string" ? { id: `${i}`, actionId: x } : { id: `${i}`, ...x })),
  focus: state ? { startMs: 0, endMs: dummy.durationMs, initialState: { gauges: {}, statuses: [], cooldowns: [], ...state } } : null, ...more,
});
const run = (...a: Parameters<typeof input>) => simulate(input(...a));
type Run = ReturnType<typeof run>;
const problems = (r: Run) => r.steps.flatMap((s) => (s.problem ? [`${s.actionId}: ${s.problem.text}`] : []));
const mine = (r: Run, i: number) => r.hits.filter((h) => h.stepId === `${i}`);
const up = (...ids: string[]) => ({ statuses: ids.map((id) => ({ id, remainingMs: 15_000, ...(id === "magicked_swordplay" ? { stacks: 3 } : {}) })) });
const has = (r: Run, i: number, id: string) => r.steps[i]!.after.statuses.some((s) => s.id === id);
const last = (r: Run) => ["black_mana", "white_mana", "mana_stacks"].map((g) => r.gaugeLog[g]!.at(-1)!.value);
const casts = (r: Run) => r.steps.map((s) => s.castMs);

describe("casts", () => {
  it("lock in half a second before they end, and the hit travels from there", () => {
    const r = run(["jolt_iii"]);
    expect(r.steps[0]!.castMs).toBe(2000);
    expect(mine(r, 0)[0]).toMatchObject({ snapshotMs: 1500, impactMs: 2300 });
  });
  it("one that's longer than the GCD holds up the next, which isn't clipping", () => {
    const r = run(["verthunder_iii", "veraero_iii"]);
    expect([r.steps[1]!.pressMs, r.steps[1]!.clipMs]).toEqual([5200, 0]);
  });
  it("before the pull, it starts early enough to land on time", () => {
    const r = run(["veraero_iii", "verthunder_iii"], undefined, { prepullMs: 1000, settings: { ...DEFAULT_SETTINGS, pullHitMs: 100 } });
    expect([r.steps[0]!.pressMs, mine(r, 0)[0]!.impactMs]).toEqual([-5160, 100]);
  });
  it("spell speed shortens spells and their casts, but not the melee combo", () => {
    const fast = { ...gear, stats: { ...gear.stats, skillSpeed: 1200 } }, r = run(["jolt_iii", "enchanted_riposte", "enchanted_zwerchhau", "enchanted_redoublement"], up("magicked_swordplay"), { gear: fast });
    expect([r.steps[0]!.castMs, r.steps[0]!.recastMs]).toEqual([recastWithSpeed(2000, 1200), recastWithSpeed(2500, 1200)]);
    expect(r.steps[0]!.recastMs).toBeLessThan(2500);
    expect(r.steps.slice(1).map((s) => s.recastMs)).toEqual([1500, 1500, 2200]);
  });
});

describe("instant spells", () => {
  it("a real cast gives Dualcast, an instant one doesn't", () => {
    const r = run(["jolt_iii", "verthunder_iii", "jolt_iii"]);
    expect(casts(r)).toEqual([2000, 0, 2000]);
    expect(r.steps[1]!.instantFrom).toBe("dualcast");
    expect([has(r, 0, "dualcast"), has(r, 1, "dualcast")]).toEqual([true, false]);
  });
  it("Acceleration goes first, then Dualcast, then Swiftcast", () => {
    const r = run(["verthunder_iii", "jolt_iii", "veraero_iii"], up("acceleration", "swiftcast"));
    expect(r.steps.map((s) => s.instantFrom)).toEqual(["acceleration", "swiftcast", undefined]);
    expect(run(["verthunder_iii"], up("dualcast", "swiftcast")).steps[0]!.instantFrom).toBe("dualcast");
  });
  it("Dualcast survives when Acceleration is used up first, so the spell after it is instant too", () => {
    const r = run(["jolt_iii", "acceleration", "verthunder_iii", "veraero_iii", "grand_impact"]);
    expect([problems(r), r.steps.map((s) => s.instantFrom), r.steps.flatMap((s) => s.warnings)]).toEqual([[], [undefined, undefined, "acceleration", "dualcast", undefined], []]);
    expect([has(r, 2, "dualcast"), has(r, 3, "dualcast")]).toEqual([true, false]);
  });
  it("a spell Acceleration can't help uses Dualcast, and Acceleration stays", () => {
    const r = run(["verfire", "verthunder_iii"], up("acceleration", "dualcast", "verfire_ready"));
    expect([r.steps.map((s) => s.instantFrom), has(r, 0, "acceleration")]).toEqual([["dualcast", "acceleration"], true]);
  });
  it("Acceleration only helps the long spells", () => expect(casts(run(["jolt_iii"], up("acceleration")))).toEqual([2000]));
  it("the melee combo and finishers lose Dualcast, abilities and Grand Impact don't", () => {
    const melee = run(["enchanted_riposte"], up("dualcast", "magicked_swordplay"));
    expect(has(melee, 0, "dualcast")).toBe(false);
    expect(melee.steps[0]!.warnings).toContain("Loses Dualcast");
    const kept = run(["fleche", "grand_impact"], up("dualcast", "grand_impact_ready"));
    expect([problems(kept), has(kept, 1, "dualcast")]).toEqual([[], true]);
  });
  it("a potion loses Dualcast, and so do Verflare and Verholy", () => {
    const pot = job.actions.find((a) => a.kind === "item")!.id, r = run(["jolt_iii", pot, "verthunder_iii"]);
    expect([has(r, 1, "dualcast"), r.steps[1]!.warnings, r.steps[2]!.castMs]).toEqual([false, ["Loses Dualcast"], 5000]);
    expect(has(run(["verholy"], { ...up("dualcast"), gauges: { mana_stacks: 3 } }), 0, "dualcast")).toBe(false);
  });
  it("Vercure gives it with nobody to hit", () => expect(has(run(["vercure"]), 0, "dualcast")).toBe(true));
});

describe("mana", () => {
  it("more than 30 behind only fills half as fast, rounded down", () => {
    expect(last(run(["jolt_iii", "fleche"], { gauges: { black_mana: 50, white_mana: 20 } })).slice(0, 2)).toEqual([52, 22]);
    const r = run(["veraero_iii", "jolt_iii", "fleche"], { gauges: { black_mana: 51, white_mana: 10 } });
    expect(last(r).slice(0, 2)).toEqual([53, 14]);
    expect(r.steps[0]!.warnings.join()).toMatch(/Only half the White Mana/);
  });
  it("one stack of Magicked Swordplay pays for both kinds", () => {
    const r = run(["enchanted_riposte", "enchanted_zwerchhau", "enchanted_redoublement"], { ...up("magicked_swordplay"), gauges: { black_mana: 30, white_mana: 30 } });
    expect([problems(r), last(r), has(r, 1, "magicked_swordplay"), has(r, 2, "magicked_swordplay")]).toEqual([[], [30, 30, 3], true, false]);
    expect(last(run(["enchanted_riposte"], { gauges: { black_mana: 30, white_mana: 30 } }))).toEqual([10, 10, 1]);
  });
  it("3 Mana Stacks turn the long spells into the finishers, and any other spell loses them", () => {
    const full = { gauges: { mana_stacks: 3, black_mana: 10, white_mana: 10 } };
    expect(problems(run(["verthunder_iii", "veraero_ii"], full))).toEqual(["verthunder_iii: Verthunder III is replaced by Verflare while you have 3 Mana Stacks", "veraero_ii: Veraero II is replaced by Verholy while you have 3 Mana Stacks"]);
    expect(run(["jolt_iii"], full).steps[0]!.problem).toMatchObject({ code: "combo", canBreak: true, text: "Jolt III would lose your 3 Mana Stacks. Verflare or Verholy comes next" });
    const r = run([{ actionId: "jolt_iii", breaksCombo: true }, "verholy"], full);
    expect([last(r)[2], r.steps[0]!.warnings, r.steps[1]!.problem?.text]).toEqual([0, ["Loses 3 Mana Stacks"], "Verholy needs 3 Mana Stacks, you have 0"]);
    expect(problems(run(["fleche", "enchanted_reprise", "verflare", "scorch"], { gauges: { mana_stacks: 3, black_mana: 20, white_mana: 20 } }))).toEqual([]);
  });
  it("Jolt III is Grand Impact while that's ready", () => expect(run(["jolt_iii"], up("grand_impact_ready")).steps[0]!.problem).toBeTruthy());
  it("Scorch and Resolution follow in order, and Manafication breaks it", () => {
    const full = { gauges: { mana_stacks: 3 } };
    expect(problems(run(["verholy", "scorch", "resolution"], full))).toEqual([]);
    expect(run(["verholy", "manafication"], full).steps[1]!.problem?.code).toBe("combo");
  });
});

describe("procs", () => {
  it("Verfire is sure with Acceleration, and an average chance without", () => {
    const r = run(["verthunder_iii"], up("acceleration"));
    expect([has(r, 0, "verfire_ready"), r.steps[0]!.chance]).toEqual([true, undefined]);
    expect(run(["verthunder_iii"]).steps[0]!.chance).toMatchObject({ p: 0.5, got: 0 });
  });
  it("Dualcast with Acceleration up still makes it sure", () => expect(has(run(["verthunder_iii"], up("acceleration", "dualcast")), 0, "verfire_ready")).toBe(true));
  it("Acceleration does nothing for the finishers, and they don't use it", () => {
    const r = run(["verflare"], { ...up("acceleration"), gauges: { mana_stacks: 3, black_mana: 20, white_mana: 20 } });
    expect([r.steps[0]!.chance?.p, has(r, 0, "acceleration")]).toEqual([0.2, true]);
  });
  it("the finisher for the lower mana is sure, the other is 20%", () => {
    const state = { gauges: { mana_stacks: 3, black_mana: 20, white_mana: 10 } };
    const holy = run(["verholy"], state), flare = run(["verflare"], state);
    expect([has(holy, 0, "verstone_ready"), holy.steps[0]!.chance]).toEqual([true, undefined]);
    expect([has(flare, 0, "verfire_ready"), flare.steps[0]!.chance?.p]).toEqual([false, 0.2]);
  });
});

describe("damage", () => {
  it("Embolden only helps magic", () => {
    const r = run(["fleche", "vice_of_thorns"], up("embolden", "thorned_flourish"));
    expect([mine(r, 0)[0]!.potency, mine(r, 1)[0]!.potency]).toEqual([480, expect.closeTo(1045, 6)]);
  });
  it("casters round in their own order, with 30% from traits", () => {
    const s = gear.stats, power = attackPower(s.main, 237), weapon = (Math.floor((440 * 115) / 1000 + 1e-7) + gear.weaponDamage) / 100;
    const want = Math.floor((Math.floor(power * determination(s.determination) * 100 + 1e-7) / 100) * Math.floor(weapon * 380 + 1e-7) + 1e-7);
    expect(damageModel(gear, job, 0).roll(380, "direct").base).toBe(Math.floor(want * 1.3 + 1e-7));
  });
  it("auto-attacks use Strength: next to nothing at 100, a little at 70", () => {
    const auto = (level: number, code = "RDM") => damageModel(DEFAULT_GEAR.find((g) => g.job === code)!, jobAt(code, level), 5).roll(90, "auto").base;
    expect(auto(100)).toBe(1);
    expect(auto(70)).toBeGreaterThan(40);
    expect(auto(70, "BLM")).toBeLessThan(auto(70));
    expect(run(["jolt_iii"]).hits.some((h) => h.kind === "auto")).toBe(true);
  });
});

it("a full opener works", () => {
  const ids = ["veraero_iii", "verthunder_iii", "acceleration", "verthunder_iii", "fleche", "grand_impact", "embolden", "manafication", "enchanted_riposte", "contre_sixte", "enchanted_zwerchhau", "engagement", "enchanted_redoublement", "corps_a_corps", "verholy", "vice_of_thorns", "prefulgence", "scorch", "resolution", "verfire", "veraero_iii"];
  const r = run(ids, undefined, { prepullMs: 6000, settings: { ...DEFAULT_SETTINGS, pullHitMs: 100 } });
  expect([problems(r), r.steps.reduce((n, s) => n + s.clipMs, 0)]).toEqual([[], 0]);
});
