import { describe, expect, it } from "vitest";
import { DEFAULT_GEAR, JOBS, PRESET_FIGHTS } from "../src/data";
import { bothHastes, recastWithSpeed } from "../src/engine/damage";
import { simulate, type SimInput } from "../src/engine/simulate";
import type { InitialState, Step } from "../src/engine/types";
import { DEFAULT_SETTINGS, FROM_ZERO } from "./settings";

const job = JOBS.PCT!, gear = DEFAULT_GEAR.find((g) => g.job === "PCT")!, dummy = PRESET_FIGHTS.find((f) => f.id === "striking-dummy")!;
type Given = string | Partial<Step> & { actionId: string };
const input = (ids: Given[], state?: Partial<InitialState>, more: Partial<SimInput> = {}): SimInput => ({
  job, fight: dummy, gear, prepullMs: 0, settings: { ...FROM_ZERO, partyBonusPct: 0 },
  steps: ids.map((x, i) => (typeof x === "string" ? { id: `${i}`, actionId: x } : { id: `${i}`, ...x })),
  focus: state ? { startMs: 0, endMs: dummy.durationMs, initialState: { gauges: {}, statuses: [], cooldowns: [], ...state } } : null, ...more,
});
const run = (...a: Parameters<typeof input>) => simulate(input(...a));
type Run = ReturnType<typeof run>;
const problems = (r: Run) => r.steps.flatMap((s) => (s.problem ? [`${s.actionId}: ${s.problem.text}`] : []));
const STACKS: Record<string, number> = { hyperphantasia: 5, subtractive_palette: 3, hammer_time: 3 };
const up = (...ids: string[]) => ({ statuses: ids.map((id) => ({ id, remainingMs: 30_000, ...(STACKS[id] ? { stacks: STACKS[id] } : {}) })) });
const has = (r: Run, i: number, id: string) => r.steps[i]!.after.statuses.some((s) => s.id === id);
const stacks = (r: Run, i: number, id: string) => r.steps[i]!.after.statuses.find((s) => s.id === id)?.stacks ?? 0;
const last = (r: Run, g: string) => r.gaugeLog[g]!.at(-1)!.value;
const mine = (r: Run, i: number) => r.hits.filter((h) => h.stepId === `${i}`);

describe("colours", () => {
  const basic = ["fire_in_red", "aero_in_green", "water_in_blue"];
  it("go in order, and give Palette and paint", () => {
    const r = run([...basic, "holy_in_white"]);
    expect([problems(r), last(r, "palette"), last(r, "paint")]).toEqual([[], 25, 0]);
    expect(run(["aero_in_green"]).steps[0]!.problem?.text).toBe("Aero in Green needs Aetherhues");
    expect(run(["fire_in_red", "fire_in_red"]).steps[1]!.problem).toBeTruthy();
  });
  it("other spells can go in between", () => expect(problems(run(["fire_in_red", "rainbow_drip", "aero_in_green", "holy_in_white", "water_in_blue"]))).toEqual([]));
  it("Subtractive Palette can start in the middle, and the combo carries on after", () => {
    const r = run(["fire_in_red", "aero_in_green", "subtractive_palette", "thunder_in_magenta", "comet_in_black", "blizzard_in_cyan", "stone_in_yellow", "water_in_blue"], { gauges: { palette: 50 } });
    expect([problems(r), last(r, "palette"), last(r, "paint")]).toEqual([[], 25, 1]);
    expect(run(["fire_in_red"], up("subtractive_palette")).steps[0]!.problem).toBeTruthy();
  });
  it("Monochrome Tones swaps Holy for Comet", () => {
    const state = { gauges: { paint: 1 }, ...up("monochrome_tones") };
    expect(run(["holy_in_white"], state).steps[0]!.problem).toBeTruthy();
    const r = run(["comet_in_black"], state);
    expect([problems(r), has(r, 0, "monochrome_tones"), last(r, "paint"), r.steps[0]!.recastMs]).toEqual([[], false, 0, 3300]);
  });
});

describe("motifs and muses", () => {
  it("creatures come round in order, with Mog halfway and Madeen at the end", () => {
    const r = run(["pom_muse", "wing_motif", "winged_muse", "mog_of_the_ages", "claw_motif", "clawed_muse", "maw_motif", { actionId: "fanged_muse", waitMs: 60_000 }, "retribution_of_the_madeen", "pom_motif"]);
    expect([problems(r), last(r, "depictions"), has(r, 9, "pom_motif")]).toEqual([[], 0, true]);
    expect(run(["pom_muse", "claw_motif"]).steps[1]!.problem?.text).toBe("Claw Motif comes after Winged Muse");
    expect(run(["pom_motif"]).steps[0]!.problem?.text).toBe("Pom Motif is already up");
  });
  it("a new portrait takes the place of the old one", () => {
    const r = run(["winged_muse"], { ...up("wing_motif", "madeen_portrait"), gauges: { depictions: 1 } });
    expect([has(r, 0, "madeen_portrait"), has(r, 0, "moogle_portrait"), r.steps[0]!.warnings]).toEqual([false, true, ["Loses Madeen Portrait"]]);
  });
  it("motifs take 3s, always 4s apart, and are instant before the fight or with Swiftcast", () => {
    const fast = { ...gear, stats: { ...gear.stats, skillSpeed: 1200 } };
    const r = run(["fire_in_red", "striking_muse", "swiftcast", "starry_muse", "pom_muse", "wing_motif", "starry_sky_motif"], undefined, { gear: fast });
    expect(r.steps[5]).toMatchObject({ castMs: 0, recastMs: 4000, instantFrom: "swiftcast" });
    expect(run(["wing_motif"], { gauges: { depictions: 1 } }, { gear: fast }).steps[0]).toMatchObject({ castMs: 3000, recastMs: 4000 });
    const early = run(["pom_muse", "wing_motif", "fire_in_red"], undefined, { prepullMs: 10_000, settings: DEFAULT_SETTINGS });
    expect([early.steps[0]!.problem, early.steps[1]!.castMs]).toEqual([null, 3000]);
  });
  it("the hammer: three sure critical direct hits, and no new one until it's done", () => {
    const r = run(["fire_in_red", "striking_muse", "hammer_stamp", "aero_in_green", "hammer_brush", "polishing_hammer", "hammer_motif"]);
    expect([problems(r), has(r, 5, "hammer_time")]).toEqual([[], false]);
    expect(mine(r, 2)[0]!.roll.crit[0]).toBe(1);
    expect(run(["hammer_motif"], up("hammer_time")).steps[0]!.problem).toBeTruthy();
  });
  it("Striking and Starry Muse need combat", () => expect(problems(run(["striking_muse", "starry_muse"], undefined, { prepullMs: 5000 }))).toHaveLength(2));
});

describe("Starry Muse", () => {
  const five = ["subtractive_palette", "blizzard_in_cyan", "stone_in_yellow", "thunder_in_magenta", "comet_in_black", "star_prism"];
  const r = run(["fire_in_red", "starry_muse", ...five, "rainbow_drip"], undefined);
  it("five spells are 25% faster, then Rainbow Drip is instant with a normal GCD", () => {
    // Fire left Aetherhues, so Stone comes before Blizzard.
    const s = run(["fire_in_red", "starry_muse", "subtractive_palette", "stone_in_yellow", "thunder_in_magenta", "blizzard_in_cyan", "comet_in_black", "star_prism", "rainbow_drip"]);
    expect([problems(s), problems(r).length > 0]).toEqual([[], true]);
    expect(s.steps[3]).toMatchObject({ castMs: recastWithSpeed(2300, 420, 25), recastMs: recastWithSpeed(3300, 420, bothHastes(0, 25)) });
    expect(s.steps.slice(3, 8).map((x) => x.recastMs)).toEqual([2470, 2470, 2470, 2470, 1870]);
    expect([stacks(s, 6, "hyperphantasia"), has(s, 7, "rainbow_bright"), has(s, 7, "hyperphantasia")]).toEqual([1, true, false]);
    expect(s.steps[8]).toMatchObject({ castMs: 0, recastMs: 2500, instantFrom: "rainbow_bright" });
    expect(last(s, "palette")).toBe(0);
  });
  it("hammers and motifs don't use it or get faster", () => {
    const s = run(["hammer_stamp", "wing_motif"], { ...up("hyperphantasia", "hammer_time"), gauges: { depictions: 1 } });
    expect([s.steps[0]!.recastMs, s.steps[1]!.castMs, stacks(s, 1, "hyperphantasia")]).toEqual([2500, 3000, 5]);
  });
  it("Rainbow Bright goes before Swiftcast", () => {
    const s = run(["rainbow_drip"], up("rainbow_bright", "swiftcast"));
    expect([s.steps[0]!.instantFrom, has(s, 0, "swiftcast"), has(s, 0, "rainbow_bright")]).toEqual(["rainbow_bright", true, false]);
  });
  it("without it, Rainbow Drip takes 4s and 6s", () => expect(run(["rainbow_drip"]).steps[0]).toMatchObject({ castMs: 4000, recastMs: 6000 }));
});

it("an opener works: Rainbow Drip lands at 0.1, and the whole burst fits", () => {
  const ids = ["rainbow_drip", "pom_muse", "striking_muse", "wing_motif", "starry_muse", "hammer_stamp", "subtractive_palette", "blizzard_in_cyan", "stone_in_yellow", "thunder_in_magenta", "comet_in_black", "winged_muse", "mog_of_the_ages", "star_prism", "rainbow_drip", "hammer_brush", "polishing_hammer", "claw_motif", "clawed_muse"];
  const r = run(ids, undefined, { prepullMs: 5000, settings: { ...DEFAULT_SETTINGS, pullHitMs: 100 } });
  expect([problems(r), r.steps[0]!.pressMs, mine(r, 0)[0]!.impactMs]).toEqual([[], -4640, 100]);
});
