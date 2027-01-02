import { describe, expect, it } from "vitest";
import { DEFAULT_GEAR, JOBS, PRESET_FIGHTS } from "../src/data";
import { moveSlot, slotFor } from "../src/engine/checks";
import { hints } from "../src/engine/hints";
import { simulate, tryPlace, type SimInput } from "../src/engine/simulate";
import { cooldownUse, grants, wasteOf } from "../src/engine/waste";
import type { InitialState } from "../src/engine/types";
import { FROM_ZERO } from "./settings";

const fight = PRESET_FIGHTS.find((f) => f.id === "striking-dummy")!;
const input = (code: string, ids: string[], state?: Partial<InitialState>): SimInput => ({
  job: JOBS[code]!, fight, gear: DEFAULT_GEAR.find((g) => g.job === code)!, steps: ids.map((x, i) => { const [actionId, at] = x.split("@"); return { id: `${i}`, actionId: actionId!, ...(at ? { atMs: +at * 1000 } : {}) }; }),
  prepullMs: 0, focus: state ? { startMs: 0, endMs: fight.durationMs, initialState: { gauges: {}, statuses: [], cooldowns: [], ...state } } : null, settings: FROM_ZERO,
});
const lit = (code: string, ids: string[], state?: Partial<InitialState>, index = ids.length) => {
  const i = input(code, ids, state), sim = simulate(i);
  return [...hints(i.job, sim, () => index, new Map(i.job.actions.map((a) => [a.id, tryPlace(i, index, { id: "probe", actionId: a.id })])), i.focus?.initialState).keys()].sort();
};

describe("outlined skills", () => {
  it("combos: the next step, both branches, and nothing before one starts", () => {
    expect(lit("DRK", [])).toEqual([]);
    expect(lit("DRK", ["hard_slash"])).toEqual(["syphon_strike"]);
    expect(lit("WAR", ["heavy_swing", "maim"])).toEqual(["storms_eye", "storms_path"]);
    expect(lit("DRK", ["hard_slash", "syphon_strike", "souleater"], undefined, 2)).toEqual(["souleater"]);
  });
  it("procs: only while they're up, and only where the skill works", () => {
    expect(lit("DRK", ["the_blackest_night"])).toEqual([]);
    expect(lit("DRK", ["the_blackest_night", "hard_slash", "unmend@5"])).toEqual(expect.arrayContaining(["edge_of_shadow", "flood_of_shadow"]));
    expect(lit("DRK", ["delirium"])).toEqual(["impalement", "scarlet_delirium"]);
    expect(lit("DRK", ["delirium", "scarlet_delirium"])).toContain("comeuppance");
  });
  it("picks the stronger one of two, or both if neither is", () => {
    const reaver = { statuses: [{ id: "soul_reaver", remainingMs: 30_000, stacks: 2 }] };
    expect(lit("RPR", [], reaver)).toEqual(expect.arrayContaining(["gallows", "gibbet"]));
    expect(lit("RPR", ["gibbet"], reaver)).toContain("gallows");
    expect(lit("RPR", ["gibbet"], reaver)).not.toContain("gibbet");
  });
  it("Viper: the second step leads to the finisher your venom makes stronger", () => {
    const venom = (id: string) => lit("VPR", ["steel_fangs"], { statuses: [{ id, remainingMs: 60_000 }] });
    expect(venom("flankstung_venom")).toEqual(["hunters_sting"]);
    expect(venom("hindsbane_venom")).toEqual(["swiftskins_sting"]);
  });
  it("Reaper: the last stack goes to Communio", () => {
    const left = (stacks: number) => lit("RPR", [], { statuses: [{ id: "enshrouded", remainingMs: 30_000, stacks }] });
    expect(left(1)).toContain("communio");
    expect(left(1)).not.toContain("void_reaping");
    expect(left(3)).not.toContain("communio");
  });
  it("Monk: the current form, and the skill that uses or builds its fury", () => {
    expect(lit("MNK", ["dragon_kick"])).toEqual(expect.arrayContaining(["twin_snakes", "four_point_fury"]));
    // Dragon Kick only builds its fury in Opo-opo Form.
    expect(lit("MNK", ["dragon_kick", "twin_snakes", "demolish"])).toEqual(["dragon_kick", "shadow_of_the_destroyer"]);
    expect(lit("MNK", ["dragon_kick", "twin_snakes", "demolish"], { statuses: [{ id: "opo_opo_form", remainingMs: 30_000 }] })).toEqual(["leaping_opo", "shadow_of_the_destroyer"]);
  });
  it("every skill only lists buffs its job has", () => {
    for (const job of Object.values(JOBS)) for (const a of job.actions) for (const s of [...(a.litBy ?? []), ...(a.litAt?.status ? [a.litAt.status] : [])]) expect(job.statuses.some((x) => x.id === s), `${a.name}: ${s}`).toBe(true);
  });
});

describe("drift and unused buffs", () => {
  const filler = (n: number) => Array.from({ length: n }, () => "hard_slash");
  const use = (ids: string[], name: string, state?: Partial<InitialState>, code = "DRK") => { const i = input(code, ids, state); return cooldownUse(i.job, i.fight, simulate(i), i.focus?.initialState).find((c) => c.action.name === name); };
  it("counts from when it was ready, and ignores short waits and the time before the first use", () => {
    const late = use(["hard_slash@0", "delirium@20", "delirium@90", "hard_slash@91"], "Delirium")!;
    expect(late.idle).toEqual([{ startMs: 80_000, endMs: 90_000, lateMs: 10_000, stepId: "2" }]);
    expect(use(["hard_slash@0", "delirium@20", "delirium@82", "hard_slash@83"], "Delirium")!.idle).toEqual([]);
  });
  it("says how many uses would have fit, and counts the time at the end", () => {
    const d = use(["delirium@1", "hard_slash@190"], "Delirium")!;
    expect(d).toMatchObject({ uses: 1, most: 4 });
    expect(d.idle.at(-1)!.stepId).toBeNull();
    expect(use(["delirium@1", "delirium@61", "delirium@121", "delirium@181", "hard_slash@190"], "Delirium")).toMatchObject({ uses: 4, most: 4 });
    // Drifting a little each time costs the last one.
    expect(use(["delirium@1", "delirium@70", "delirium@140", "hard_slash@190"], "Delirium")).toMatchObject({ uses: 3, most: 4 });
  });
  it("counts from the first use, or from the start if that came too late", () => {
    expect(use(["hard_slash@0", "living_shadow@20", "living_shadow@140", "hard_slash@150"], "Living Shadow")).toMatchObject({ uses: 2, most: 2 });
    expect(use(["hard_slash@0", "living_shadow@130", "hard_slash@150"], "Living Shadow")).toMatchObject({ uses: 1, most: 2 });
  });
  it("lists a cooldown that was never used, but doesn't count it as missed", () => {
    const i = input("DRK", ["delirium@1", "scarlet_delirium@2", "comeuppance", "torcleaver", "delirium@61", "hard_slash@62"]), w = wasteOf(i.job, i.fight, simulate(i));
    expect(w.cooldowns.find((c) => c.action.name === "Carve and Spit")).toMatchObject({ uses: 0, most: 1, idle: [] });
    expect(w.missed).toBe(0);
  });
  it("with charges, only time with all of them counts", () => {
    expect(use(["hard_slash@0", "shadowbringer@10", "shadowbringer@60", "hard_slash@61"], "Shadowbringer", { statuses: [{ id: "darkside", remainingMs: 600_000 }] })!.idle).toEqual([]);
  });
  it("time when it couldn't be used doesn't count", () => {
    // Shoha needs 3 Meditation.
    expect(use(["shoha@1", "gyofu@40", "gyofu@43"], "Shoha", { gauges: { meditation: 3 } }, "SAM")!.idle).toEqual([]);
  });
  it("mitigation, movement and potions are left out", () => {
    const i = input("DRK", ["the_blackest_night@1", "potion@2", "shadowstride@4", "hard_slash@300"]);
    expect(cooldownUse(i.job, i.fight, simulate(i)).filter((c) => c.uses)).toEqual([]);
  });
  const given = (code: string, ids: string[], id: string) => { const i = input(code, ids); return grants(i.job, simulate(i)).find((g) => g.id === id); };
  it("skills another one gives you have no drift, only whether they were used", () => {
    const i = input("DRG", ["true_thrust@0", "geirskogul@1", "stardiver@15", "true_thrust@40"]), w = wasteOf(i.job, i.fight, simulate(i));
    expect(w.cooldowns.some((c) => c.action.id === "stardiver")).toBe(false);
    expect(w.grants.find((g) => g.id === "life_of_the_dragon")).toMatchObject({ given: 1, used: 1, missed: [] });
    expect(given("DRG", ["true_thrust@0", "geirskogul@1", "true_thrust@40"], "life_of_the_dragon")).toMatchObject({ given: 1, used: 0, missed: [{ what: "Stardiver", left: null }] });
    expect(given("DRK", ["living_shadow@1", "hard_slash@40"], "scorn")).toMatchObject({ given: 1, used: 0 });
    // Darkside is nearly always up, so Shadowbringer keeps its drift.
    expect(given("DRK", ["edge_of_shadow@1", "hard_slash@40"], "darkside")).toBeUndefined();
  });
  it("each skill of a trance counts by itself", () => {
    const i = input("SMN", ["summon_solar_bahamut@0", "umbral_impulse@3", "enkindle_solar_bahamut@4", "ruin_iii@20"]);
    expect(grants(i.job, simulate(i)).filter((g) => g.id === "lightwyrm_trance").map((g) => [g.actions[0]!.name, g.used, g.given])).toEqual([["Enkindle Solar Bahamut", 1, 1], ["Sunflare", 0, 1]]);
  });
  it("counts stacks that were left", () => {
    expect(given("DRK", ["delirium@1", "hard_slash@30"], "delirium")).toMatchObject({ given: 3, used: 0, missed: [{ left: null }] });
    expect(given("DRK", ["delirium@1", "scarlet_delirium@3", "hard_slash@30"], "delirium")).toMatchObject({ given: 3, used: 1, missed: [{ left: 2 }] });
    expect(given("DRK", ["delirium@1", "scarlet_delirium@3", "comeuppance", "torcleaver", "hard_slash@30"], "delirium")).toMatchObject({ given: 3, used: 3, missed: [] });
    // Still up at the end, so there's time to use it.
    expect(given("DRK", ["delirium@1", ...filler(2)], "delirium")).toBeUndefined();
  });
});

describe("adding in the middle of a row", () => {
  const row = ["hard_slash", "living_shadow", "delirium", "syphon_strike", "carve_and_spit", "souleater"];
  const slot = (index: number, id: string, list = row) => { const i = input("DRK", list); return slotFor(i.job, i.steps, simulate(i), index, id); };
  it("a GCD goes after the weaves that are there, and a weave goes exactly where the line is", () => {
    expect([slot(1, "unmend"), slot(2, "unmend"), slot(3, "unmend"), slot(4, "unmend")]).toEqual([3, 3, 3, 5]);
    expect([slot(1, "edge_of_shadow"), slot(2, "edge_of_shadow")]).toEqual([1, 2]);
  });
  it("leaves the start of the row and actions with their own time alone", () => {
    expect(slot(0, "hard_slash", ["living_shadow", "hard_slash"])).toBe(0);
    expect(slot(1, "unmend", ["hard_slash", "living_shadow@30", "syphon_strike"])).toBe(1);
  });
  it("unsnapped weaves stay too, if they come before the next GCD", () => {
    expect(slot(1, "unmend", ["hard_slash", "living_shadow@0.8", "delirium@1.5", "syphon_strike"])).toBe(3);
  });
  it("moving a GCD does the same, except back to where it was", () => {
    const move = (id: string, index: number) => { const i = input("DRK", row); return moveSlot(i.job, i.steps, simulate(i), new Set([id]), index); };
    expect([move("5", 1), move("0", 1), move("4", 1)]).toEqual([3, 1, 1]);
  });
  it("a refused GCD doesn't give the weave after it what only comes later", () => {
    // By 11.5s, three MP ticks would pay for Edge. At 0.6s, when it really goes, nothing has.
    const r = simulate({ ...input("DRK", []), steps: [{ id: "a", actionId: "hard_slash" }, { id: "b", actionId: "souleater", waitMs: 9000 }, { id: "c", actionId: "edge_of_shadow" }], focus: { startMs: 0, endMs: 60_000, initialState: { gauges: { mp: 2500 }, statuses: [], cooldowns: [] } } });
    expect(r.steps.map((s) => s.problem?.code)).toEqual([undefined, "combo", "resource"]);
    for (const log of Object.values(r.gaugeLog)) expect(log.map((x) => x.ms)).toEqual(log.map((x) => x.ms).sort((a, b) => a - b));
  });
});
