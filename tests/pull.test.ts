import { describe, expect, it } from "vitest";
import { DEFAULT_GEAR, JOBS, PRESET_FIGHTS } from "../src/data";
import { DEFAULT_SETTINGS as APP, landedHits, simulate, type SimInput } from "../src/engine/simulate";
import { DEFAULT_SETTINGS } from "./settings";
import type { Fight, InitialState } from "../src/engine/types";

it("the app starts with 25ms ping, so a weave takes 0.625s, as in real logs", () => expect(APP.extraLockMs).toBe(25));

const dummy = PRESET_FIGHTS.find((f) => f.id === "striking-dummy")!;
const run = (job: string, ids: string[], more: Partial<SimInput> & { pull?: number } = {}) => simulate({
  job: JOBS[job]!, fight: dummy, gear: DEFAULT_GEAR.find((g) => g.job === job)!, prepullMs: 0, focus: null, settings: { ...DEFAULT_SETTINGS, pullHitMs: more.pull ?? 100 },
  steps: ids.map((x, i) => { const [actionId, at] = x.split("@"); return { id: `${i}`, actionId: actionId!, ...(at ? { atMs: +at * 1000 } : {}) }; }), ...more,
});
const lands = (r: ReturnType<typeof run>, i = 0) => r.hits.find((h) => h.stepId === `${i}`)!.impactMs;
const countedHits = (r: ReturnType<typeof run>) => landedHits(r, r.lastActionEndMs).map((h) => h.name);
const problems = (r: ReturnType<typeof run>) => r.steps.flatMap((s) => (s.problem ? [s.problem.text] : []));
const focus = (startMs: number, state: Partial<InitialState> = {}) => ({ startMs, endMs: startMs + 60_000, initialState: { gauges: {}, statuses: [], cooldowns: [], ...state } });

describe("the first GCD of the fight", () => {
  it("lands at 0.1s for every job, and wherever you set it", () => {
    for (const [job, first] of Object.entries({ DRK: "hard_slash", WAR: "heavy_swing", GNB: "keen_edge", PLD: "holy_spirit", DRG: "true_thrust", RPR: "harpe", SAM: "gyofu", MNK: "dragon_kick", NIN: "suiton", VPR: "reaving_fangs" })) {
      const r = run(job, [first]);
      expect([job, problems(r), lands(r)]).toEqual([job, [], 100]);
      expect(r.hits.find((h) => h.stepId === "0")!.ghosted).toBe(false);
    }
    for (const pull of [0, 50, 200]) expect(lands(run("DRK", ["hard_slash"], { pull }))).toBe(pull);
  });
  it("the rest of the rotation moves with it", () => {
    const r = run("DRK", ["hard_slash", "syphon_strike"]);
    expect(r.steps.map((s) => s.pressMs)).toEqual([-480, 2020]);
    expect(r.steps[1]!.clipMs).toBe(0);
  });
  it("prepull actions keep their time, and the GCD still lands on it", () => {
    const r = run("DRK", ["the_blackest_night", "hard_slash"], { prepullMs: 3000 });
    expect([r.steps[0]!.pressMs, lands(r, 1), r.steps[1]!.warnings]).toEqual([-3000, 100, []]);
  });
  it("says so when something before it makes it late", () => {
    const r = run("DRK", ["the_blackest_night", "hard_slash"]);
    expect(lands(r, 1)).toBeGreaterThan(1000);
    expect(r.steps[1]!.warnings[0]).toMatch(/^Lands at 0:01\.\d\d, not 0:00\.10, because of what's before it/);
  });
  it("nothing after it lands before it does", () => {
    const r = run("NIN", ["suiton", "dokumori", "spinning_edge"]), first = lands(r);
    expect(first).toBe(100);
    for (const h of r.hits) expect(h.impactMs).toBeGreaterThanOrEqual(first);
  });
  it("skills that need combat wait for that hit", () => {
    const r = run("MNK", ["dragon_kick", "perfect_balance"]);
    expect([problems(r), r.steps[1]!.pressMs]).toEqual([[], 100]);
    expect(problems(run("MNK", ["perfect_balance", "dragon_kick"], { prepullMs: 3000 }))[0]).toMatch(/only be used in combat/);
  });
  it("counts in full for DPS", () => {
    const r = run("DRK", ["hard_slash"]);
    expect(countedHits(r)).toContain("Hard Slash");
  });
});
it("put at 0:00 or before by hand still means at the pull", () => {
  for (const at of ["0", "-1.19", "-5"]) for (const prepullMs of [0, 15_000]) {
    const r = run("MNK", prepullMs ? ["forbidden_meditation", "form_shift", `dragon_kick@${at}`] : [`dragon_kick@${at}`], { prepullMs });
    expect([problems(r), r.steps.at(-1)!.pressMs, r.steps.at(-1)!.warnings.filter((w) => /later|Lands/.test(w))]).toEqual([[], -1190, []]);
  }
});
it("settings saved before this existed use the usual 0.1s", () => {
  const r = run("DRK", ["hard_slash"], { settings: { extraLockMs: 100, partyBonusPct: 5 } });
  expect(lands(r)).toBe(100);
});
describe("only the pull", () => {
  it("unsnapped actions stay where you put them", () => {
    expect(run("DRK", ["hard_slash@0.5"]).steps[0]!.pressMs).toBe(500);
    expect(run("MNK", ["form_shift@-8", "dragon_kick"], { prepullMs: 15_000 }).steps[0]!.pressMs).toBe(-8000);
  });
  it("a section that starts with the pull does it too, with the buffs it starts with", () => {
    const r = run("SAM", ["gyofu"], { focus: focus(0, { statuses: [{ id: "fuka", remainingMs: 20_000 }] }) });
    expect(lands(r)).toBe(100);
    expect(r.steps[0]!.recastMs).toBeLessThan(2200);
    expect(r.steps[0]!.after.statuses.find((s) => s.id === "fuka")!.remainingMs).toBeGreaterThan(20_000);
  });
  it("later sections and bosses that come back don't", () => {
    expect(run("DRK", ["hard_slash"], { focus: focus(30_000) }).steps[0]!.pressMs).toBe(30_000);
    const f: Fight = structuredClone(dummy); f.targets[0]!.targetable = [{ startMs: 5000, endMs: f.durationMs }];
    expect(run("DRK", ["hard_slash"], { fight: f }).steps[0]!.pressMs).toBe(5000);
  });
});
