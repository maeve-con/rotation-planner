import { describe, expect, it } from "vitest";
import { DEFAULT_GEAR, JOBS, PRESET_FIGHTS } from "../src/data";
import { cooldownCheck } from "../src/engine/checks";
import { damageModel, critMultiplier } from "../src/engine/damage";
import { simulate, type SimInput, SERVER_STEP_MS } from "../src/engine/simulate";
import type { InitialState } from "../src/engine/types";
import { FROM_ZERO } from "./settings";
/** An auto-attack comes at the first of the server's steps after its delay. */
const swing = (ms: number) => Math.round(Math.ceil(Math.floor(ms) / SERVER_STEP_MS) * SERVER_STEP_MS);

const fight = PRESET_FIGHTS.find((f) => f.id === "striking-dummy")!;
const input = (code: string, ids: string[], state?: Partial<InitialState>): SimInput => ({
  job: JOBS[code]!, fight, gear: DEFAULT_GEAR.find((g) => g.job === code)!, steps: ids.map((x, i) => { const [actionId, at] = x.split("@"); return { id: `${i}`, actionId: actionId!, ...(at ? { atMs: +at * 1000 } : {}) }; }),
  prepullMs: 0, focus: state ? { startMs: 0, endMs: fight.durationMs, initialState: { gauges: {}, statuses: [], cooldowns: [], ...state } } : null, settings: FROM_ZERO,
});
const run = (code: string, ids: string[], state?: Partial<InitialState>) => simulate(input(code, ids, state));
const problems = (r: ReturnType<typeof run>) => r.steps.flatMap((s) => (s.problem ? [`${s.actionId}: ${s.problem.text}`] : []));
const potency = (r: ReturnType<typeof run>, id: number) => Math.round(r.hits.filter((h) => h.stepId === `${id}` && h.kind === "direct").reduce((n, h) => n + h.potency, 0));
const has = (r: ReturnType<typeof run>, i: number, s: string) => r.steps[i]!.after.statuses.find((x) => x.id === s);
const full = { gauges: { beast: 100 } };

describe("Warrior", () => {
  it("Infuriate can't be used before the pull", () => {
    const at = (s: number) => problems(simulate({ ...input("WAR", [`infuriate@${s}`]), prepullMs: 5000 }));
    expect(at(-3)[0]).toMatch(/only be used in combat/);
    expect(at(1)).toEqual([]);
  });
  it("the combo splits into Storm's Path or Storm's Eye", () => {
    for (const end of ["storms_path", "storms_eye"]) expect(problems(run("WAR", ["heavy_swing", "maim", end]))).toEqual([]);
    expect(problems(run("WAR", ["heavy_swing", "maim", "heavy_swing"]))[0]).toMatch(/Storm's Path or Storm's Eye come next/);
  });
  it("Storm's Eye gives 10% and Beast, and Inner Release adds 10s", () => {
    const r = run("WAR", ["heavy_swing", "maim", "storms_eye", "inner_release", "heavy_swing"]);
    expect(potency(r, 4)).toBe(264);
    expect(r.steps[4]!.after.gauges.beast).toBe(20);
    expect(has(r, 2, "surging_tempest")!.remainingMs).toBe(30_000);
    expect(has(r, 3, "surging_tempest")!.remainingMs).toBeGreaterThan(39_000);
    expect(has(run("WAR", ["inner_release"]), 0, "surging_tempest")).toBeUndefined();
  });
  it("Inner Release: three free Fell Cleaves, always critical direct hits, then Primal Wrath", () => {
    const r = run("WAR", ["inner_release", "fell_cleave", "fell_cleave", "fell_cleave", "primal_wrath", "primal_rend", "primal_ruination", "fell_cleave"]);
    expect(problems(r)).toEqual(["fell_cleave: Fell Cleave needs 50 Beast, you have 0"]);
    const gear = DEFAULT_GEAR.find((g) => g.job === "WAR")!, m = damageModel(gear, JOBS.WAR!, 5);
    expect(r.hits.find((h) => h.stepId === "1")!.damage).toBeCloseTo(m.hit(580, "direct", { sureCrit: true, sureDirect: true }), 5);
    expect(m.hit(580, "direct", { sureCrit: true, sureDirect: true })).toBeGreaterThan((m.hit(580, "direct") / 1.3) * critMultiplier(gear.stats.crit) * 1.25 * 0.95);
    expect(has(r, 2, "burgeoning_fury")!.stacks).toBe(2);
    expect(problems(run("WAR", ["fell_cleave", "fell_cleave", "primal_wrath"], full))[0]).toMatch(/Primal Wrath needs Wrathful/);
  });
  it("Infuriate turns Fell Cleave into Inner Chaos, and both take 5s off it", () => {
    expect(problems(run("WAR", ["infuriate", "fell_cleave"]))[0]).toMatch(/replaced/);
    const r = run("WAR", ["infuriate", "inner_chaos", "infuriate", "inner_chaos", "infuriate@49", "infuriate@50.5"]);
    expect(problems(r)).toEqual([expect.stringMatching(/^infuriate: Infuriate is on cooldown for another 1\.\d/)]);
  });
  it("a drop on the timeline knows about the shorter cooldown", () => {
    const r = run("WAR", ["infuriate", "inner_chaos", "infuriate", "inner_chaos"]), check = cooldownCheck(JOBS.WAR!, r, JOBS.WAR!.actions.find((a) => a.id === "infuriate")!, new Set());
    expect(check.at(49_000)).toMatchObject({ why: "before" });
    expect(check.at(50_500)).toBeNull();
    expect(check.nearest(45_000)).toBe(50_000);
  });
});

describe("Gunbreaker", () => {
  it("skill speed shortens Double Down's cooldown, but not Gnashing Fang's", () => {
    const fixed = (name: string) => !!JOBS.GNB!.actions.find((a) => a.name === name)!.fixedCooldown;
    expect([fixed("Double Down"), fixed("Gnashing Fang")]).toEqual([false, true]);
  });
  it("Gnashing Fang has its own cooldown with 2 charges, and its follow-ups end on the next weaponskill", () => {
    const g = { gauges: { cartridges: 3 } };
    expect(problems(run("GNB", ["gnashing_fang", "jugular_rip", "savage_claw", "abdomen_tear", "wicked_talon", "eye_gouge"], g))).toEqual([]);
    expect(problems(run("GNB", ["gnashing_fang", "keen_edge", "jugular_rip"], g))[0]).toMatch(/needs Ready to Rip/);
    const set = ["gnashing_fang", "savage_claw", "wicked_talon"];
    expect(problems(run("GNB", [...set, ...set, "gnashing_fang"], g))[0]).toMatch(/Gnashing Fang is on cooldown for another 15/);
  });
  it("Bloodfest raises the limit to 6 for 30s from when it lands", () => {
    const r = run("GNB", ["bloodfest", "keen_edge@31"], { gauges: { cartridges: 3 } });
    expect(r.steps[0]!.after.gauges.cartridges).toBe(6);
    expect(r.steps[1]!.after.gauges.cartridges).toBe(3);
    expect(r.gaugeLog.cartridges!.at(-1)).toEqual({ ms: 30_470, value: 3 });
  });
  it("Sonic Break: a hit and 5 ticks", () => {
    const r = run("GNB", ["no_mercy", "sonic_break"]);
    expect(potency(r, 1)).toBe(408);
    expect(r.hits.filter((h) => h.kind === "tick")).toHaveLength(5);
  });
  it("Reign of Beasts can go in the middle of the main combo", () => {
    expect(problems(run("GNB", ["bloodfest", "keen_edge", "reign_of_beasts", "noble_blood", "lion_heart", "brutal_shell"]))).toEqual([]);
    expect(problems(run("GNB", ["bloodfest", "reign_of_beasts", "lion_heart"]))[0]).toMatch(/Noble Blood comes next/);
  });
  it("Double Down needs 2 cartridges", () => expect(problems(run("GNB", ["double_down"], { gauges: { cartridges: 1 } }))[0]).toMatch(/needs 2 Cartridges/));
});

describe("Paladin", () => {
  it("Divine Might is used before Requiescat, and both make Holy Spirit instant", () => {
    const r = run("PLD", ["fast_blade", "riot_blade", "royal_authority", "imperator", "holy_spirit", "holy_spirit", "holy_spirit"]);
    expect([4, 5].map((i) => potency(r, i))).toEqual([500, 700]);
    expect(has(r, 5, "requiescat")!.stacks).toBe(3);
    const cast = run("PLD", ["holy_spirit", "fast_blade"]);
    expect(potency(cast, 0)).toBe(400);
    expect(cast.steps[0]!.freeMs).toBe(1700);
  });
  it("Confiteor's four parts use the four stacks, then Blade of Honor", () => {
    const r = run("PLD", ["imperator", "confiteor", "blade_of_faith", "blade_of_truth", "blade_of_valor", "blade_of_honor"]);
    expect(problems(r)).toEqual([]);
    expect([1, 2, 3, 4, 5].map((i) => potency(r, i))).toEqual([1000, 760, 880, 1000, 1000]);
    expect(has(r, 4, "requiescat")).toBeUndefined();
  });
  it("Atonement, Supplication, Sepulchre in order", () => {
    expect(problems(run("PLD", ["fast_blade", "riot_blade", "royal_authority", "atonement", "supplication", "sepulchre", "atonement"]))).toEqual(["atonement: Atonement needs Atonement Ready"]);
  });
  it("a swing every 2.24s, at the next step of the server", () => expect(run("PLD", ["fast_blade"]).hits.filter((h) => h.kind === "auto")[1]!.snapshotMs).toBe(swing(2240)));
});

