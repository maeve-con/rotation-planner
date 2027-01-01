import { describe, expect, it } from "vitest";
import { DEFAULT_GEAR, JOBS, PRESET_FIGHTS } from "../src/data";
import { recastWithSpeed } from "../src/engine/damage";
import { simulate, type SimInput } from "../src/engine/simulate";
import { FightSchema, type Fight, type InitialState, type Step } from "../src/engine/types";
import { FROM_ZERO } from "./settings";

const job = JOBS.RPR!, gear = DEFAULT_GEAR.find((g) => g.job === "RPR")!, dummy = PRESET_FIGHTS.find((f) => f.id === "striking-dummy")!;
const two: Fight = FightSchema.parse({ ...dummy, targets: ["a", "b"].map((id) => ({ id, name: id, targetable: [{ startMs: 0, endMs: dummy.durationMs }] })) });
type Given = string | Partial<Step> & { actionId: string };
const input = (ids: Given[], state?: Partial<InitialState>, fight = dummy, prepullMs = 0): SimInput => ({
  job, fight, gear, steps: ids.map((x, i): Step => ({ id: `${i}`, ...(typeof x === "string" ? { actionId: x } : x) })), prepullMs,
  focus: state ? { startMs: 0, endMs: fight.durationMs, initialState: { gauges: {}, statuses: [], cooldowns: [], ...state } } : null, settings: FROM_ZERO,
});
const run = (ids: Given[], state?: Partial<InitialState>, fight?: Fight, prepullMs?: number) => simulate(input(ids, state, fight, prepullMs));
const problems = (r: ReturnType<typeof run>) => r.steps.flatMap((s) => (s.problem ? [`${s.actionId}: ${s.problem.text}`] : []));
const potency = (r: ReturnType<typeof run>, i: number) => Math.round(r.hits.filter((h) => h.stepId === `${i}`).reduce((n, h) => n + h.potency, 0));
const has = (r: ReturnType<typeof run>, i: number, id: string) => r.steps[i]!.after.statuses.find((x) => x.id === id);
const full = { gauges: { soul: 100, shroud: 100 } };

describe("Death's Design", () => {
  it("adds 10% to later hits, not to the one that starts it", () => {
    const r = run(["shadow_of_death", "slice", "shadow_of_death"]);
    expect([0, 1, 2].map((i) => potency(r, i))).toEqual([300, 462, 330]);
    expect(has(r, 2, "deaths_design")!.remainingMs).toBeGreaterThan(50_000);
  });
  it("stacks up to 60s", () => expect(has(run(["shadow_of_death", "shadow_of_death", "shadow_of_death"]), 2, "deaths_design")!.remainingMs).toBe(60_000));
  it("only helps hits on enemies that have it", () => {
    const cleave = { actionId: "harvest_moon", targets: 2 };
    expect(potency(run(["shadow_of_death", cleave], undefined, two), 1)).toBe(Math.round(800 * 1.1 + 480));
    expect(potency(run([{ actionId: "whorl_of_death", targets: 2 }, cleave], undefined, two), 1)).toBe(Math.round(800 * 1.1 + 480 * 1.1));
    expect(potency(run([{ actionId: "whorl_of_death" }, cleave], undefined, two), 1)).toBe(Math.round(800 * 1.1 + 480));
  });
  it("Shadow of Death can go on the other enemy, but only when there is one", () => {
    const other = { actionId: "shadow_of_death", otherEnemy: true };
    const r = run(["shadow_of_death", other, { actionId: "harvest_moon", targets: 2 }], undefined, two);
    expect(potency(r, 1)).toBe(300);
    expect(potency(r, 2)).toBe(Math.round(800 * 1.1 + 480 * 1.1));
    expect(has(run([other]), 0, "deaths_design")).toBeTruthy();
  });
  it("is cleared between TOP P3 and P4, and stays on Ultima through Suppression", () => {
    const at = (id: string, phase: string, before: number) => { const f = PRESET_FIGHTS.find((x) => x.id === id)!; return { f, ms: f.phases.find((p) => p.id === phase)!.startMs - before }; };
    const last = ({ f, ms }: { f: Fight; ms: number }) => run([{ actionId: "shadow_of_death", atMs: ms }, { actionId: "shadow_of_death", atMs: ms + 2500 }], undefined, f).buffs.find((b) => b.id === "deaths_design")!;
    const top = at("top", "p4", 30_000), uwu = at("uwu", "p5b", 10_000);
    expect(last(top).endMs).toBeLessThanOrEqual(top.ms + 30_000);
    expect(last(uwu).endMs).toBeGreaterThan(uwu.ms + 55_000);
  });
});

describe("Soul Reaver and Executioner", () => {
  it("Blood Stalk opens one Gibbet or Gallows, and they strengthen each other", () => {
    const r = run(["blood_stalk", "gibbet", "unveiled_gallows", "gallows"], full);
    expect(problems(r)).toEqual([]);
    expect([1, 3].map((i) => potency(r, i))).toEqual([560, 620]);
    expect(r.steps[3]!.after.gauges.soul).toBe(0);
    expect(problems(run(["gibbet"], full))[0]).toMatch(/needs Soul Reaver/);
  });
  it("any other GCD loses it, with a warning. oGCDs don't", () => {
    for (const id of ["slice", "shadow_of_death", "harvest_moon", "harpe"]) {
      const r = run(["blood_stalk", id, "gibbet"], { ...full, statuses: [{ id: "soulsow", remainingMs: 60_000 }] });
      expect(r.steps[1]!.warnings, id).toContain("Loses Soul Reaver");
      expect(r.steps[2]!.problem, id).toBeTruthy();
    }
    expect(problems(run(["blood_stalk", "arcane_circle", "gibbet"], full))).toEqual([]);
  });
  it("Gluttony gives two, and they can't be mixed with Soul Reaver", () => {
    expect(problems(run(["gluttony", "executioners_gibbet", "executioners_gallows"], full))).toEqual([]);
    expect(run(["gluttony", "blood_stalk"], full).steps[1]!.warnings).toContain("Loses Executioner");
  });
});

describe("Enshroud", () => {
  const ALL = ["enshroud", "void_reaping", "cross_reaping", "lemures_slice", "void_reaping", "cross_reaping", "lemures_slice", "sacrificium", "communio"];
  it("runs from Enshroud to Communio, with 1.5s GCDs", () => {
    const r = run(ALL, full);
    expect(problems(r)).toEqual([]);
    expect(r.steps.filter((s) => /reaping/.test(s.actionId)).map((s) => s.recastMs)).toEqual([1500, 1500, 1500, 1500]);
    expect([1, 2, 4, 5].map((i) => potency(r, i))).toEqual([580, 640, 640, 640]);
    for (const id of ["enshrouded", "enhanced_void_reaping", "oblatio"]) expect(has(r, 8, id), id).toBeUndefined();
  });
  it("Void Shroud is lost when it ends", () => {
    const r = run(["enshroud", "void_reaping", "communio", "slice"], full);
    expect(r.steps[1]!.after.gauges.void_shroud).toBe(1);
    expect(r.steps[3]!.after.gauges.void_shroud).toBe(0);
  });
  it("only allows its own GCDs, Death's Design, Harvest Moon, Harpe and Soulsow", () => {
    const state = { ...full, statuses: [{ id: "soulsow", remainingMs: 60_000 }] };
    for (const id of ["shadow_of_death", "whorl_of_death", "harvest_moon", "void_reaping", "grim_reaping", "communio", "harpe"]) expect(problems(run(["enshroud", id], state)), id).toEqual([]);
    for (const id of ["slice", "soul_slice", "spinning_scythe", "blood_stalk", "gluttony", "enshroud"]) expect(run(["enshroud", id], state).steps[1]!.problem, id).toBeTruthy();
    expect(problems(run(["enshroud", "slice"], state))[0]).toMatch(/can't be used during Enshrouded/);
  });
  it("Arcane Circle leads to Plentiful Harvest, a free Enshroud, Communio and Perfectio", () => {
    const r = run(["arcane_circle", "slice", "waxing_slice", "infernal_slice", "plentiful_harvest", "enshroud", "void_reaping", "communio", "perfectio"]);
    expect(problems(r)).toEqual([]);
    expect(potency(r, 4)).toBe(1030);
    expect(problems(run(["arcane_circle", "plentiful_harvest"]))[0]).toMatch(/Bloodsown Circle/);
    expect(problems(run(["enshroud", "communio", "perfectio"], full))[0]).toMatch(/perfectio/);
  });
  it("a new Enshroud loses a Perfectio that wasn't used, and says so", () => {
    const r = run(["arcane_circle", "slice", "waxing_slice", "infernal_slice", "plentiful_harvest", "enshroud", "communio", "slice", "waxing_slice", "enshroud"], { gauges: { shroud: 100 }, statuses: [] });
    expect(has(r, 7, "perfectio_parata")).toBeTruthy();
    expect(has(r, 9, "perfectio_parata")).toBeFalsy();
    expect(r.steps[9]!.warnings).toEqual(["Loses Perfectio Parata"]);
  });
});

describe("Reaper's other rules", () => {
  it("starts with Soulsow, and casting it again takes 5s", () => {
    const r = run(["harvest_moon", "soulsow", "harvest_moon"]);
    expect(problems(r)).toEqual([]);
    expect(r.steps[2]!.pressMs - r.steps[1]!.pressMs).toBe(5200);
    expect(r.steps[2]!.clipMs).toBe(0);
    expect(run(["soulsow"]).steps[0]!.problem).toBeTruthy();
  });
  it("Harpe can be cast before the pull, to lock in as it starts", () => {
    const r = run(["harpe", "shadow_of_death"], undefined, dummy, 3000);
    expect(r.steps[0]!.pressMs).toBe(-800);
    expect(r.steps[1]!.pressMs).toBe(1700);
    expect(r.hits.find((h) => h.stepId === "0")!.ghosted).toBe(false);
  });
  it("Hell's Ingress makes Harpe instant, and only then does Harpe shorten it", () => {
    const back = (ids: string[]) => run(ids).cuts.length;
    expect(back(["hells_ingress", "harpe"])).toBe(1);
    expect(back(["harpe"])).toBe(0);
  });
  it("Soul Slice's 30s doesn't change with speed, but its GCD does", () => {
    const fast = { ...gear, stats: { ...gear.stats, skillSpeed: 1500 } }, r = simulate({ ...input(["soul_slice", "soul_slice", "soul_slice"]), gear: fast });
    expect(r.steps[0]!.recastMs).toBe(recastWithSpeed(2500, 1500));
    expect(r.steps[2]!.problem).toMatchObject({ code: "cooldown", readyAtMs: 30_000 });
  });
  it("the default set has a 2.49s GCD", () => expect(recastWithSpeed(2500, gear.stats.skillSpeed)).toBe(2490));
});

it("Death's Design goes on fresh after a phase change took it off early", () => {
  const f = structuredClone(dummy); f.id = "two-phases";
  f.phases = [{ ...f.phases[0]!, id: "a", endMs: 10_000 }, { ...f.phases[0]!, id: "b", startMs: 10_000 }];
  const r = run([{ actionId: "shadow_of_death", atMs: 0 }, { actionId: "shadow_of_death", atMs: 12_000 }], undefined, f);
  expect(r.buffs.filter((b) => b.id === "deaths_design").map((b) => [b.startMs, b.endMs])).toEqual([[0, 10_000], [12_000, 42_000]]);
});
