import { describe, expect, it } from "vitest";
import { DEFAULT_GEAR, JOBS, PRESET_FIGHTS } from "../src/data";
import { hints } from "../src/engine/hints";
import { simulate, tryPlace, type SimInput } from "../src/engine/simulate";
import { cooldownUse, unusedBuffs } from "../src/engine/waste";
import type { InitialState } from "../src/engine/types";
import { FROM_ZERO } from "./settings";

const fight = PRESET_FIGHTS.find((f) => f.id === "striking-dummy")!;
const input = (code: string, ids: string[], state?: Partial<InitialState>): SimInput => ({
  job: JOBS[code]!, fight, gear: DEFAULT_GEAR.find((g) => g.job === code)!, steps: ids.map((x, i) => { const [actionId, at] = x.split("@"); return { id: `${i}`, actionId: actionId!, ...(at ? { atMs: +at * 1000 } : {}) }; }),
  prepullMs: 0, focus: state ? { startMs: 0, endMs: fight.durationMs, initialState: { gauges: {}, statuses: [], cooldowns: [], ...state } } : null, settings: FROM_ZERO,
});
const lit = (code: string, ids: string[], state?: Partial<InitialState>, index = ids.length) => {
  const i = input(code, ids, state), sim = simulate(i);
  return [...hints(i.job, sim, index, new Map(i.job.actions.map((a) => [a.id, tryPlace(i, index, { id: "probe", actionId: a.id }, sim)])), i.focus?.initialState).keys()].sort();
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
  it("says when more uses would have fit, and counts the time at the end", () => {
    const d = use(["delirium@1", "hard_slash@190"], "Delirium")!;
    expect(d).toMatchObject({ uses: 1, room: 2 });
    expect(d.idle.at(-1)!.stepId).toBeNull();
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
    expect(cooldownUse(i.job, i.fight, simulate(i))).toEqual([]);
  });
  it("buffs that ran out, with or without stacks used", () => {
    const go = (ids: string[]) => { const i = input("DRK", ids); return unusedBuffs(i.job, simulate(i)); };
    expect(go(["delirium@1", "hard_slash@30"])).toMatchObject([{ id: "delirium", left: null }]);
    expect(go(["delirium@1", "scarlet_delirium@3", "hard_slash@30"])).toMatchObject([{ id: "delirium", left: 2 }]);
    expect(go(["delirium@1", "scarlet_delirium@3", "comeuppance", "torcleaver", "hard_slash@30"])).toEqual([]);
    // Still up at the end, so there's time to use it.
    expect(go(["delirium@1", ...filler(2)])).toEqual([]);
  });
});
