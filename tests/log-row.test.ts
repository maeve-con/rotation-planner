// A real pull as a row. The logs here are made from a plan, because real ones aren't in the repo.
import { describe, expect, it } from "vitest";
import { DEFAULT_GEAR, JOBS, PRESET_FIGHTS } from "../src/data";
import { simulate, type SimInput } from "../src/engine/simulate";
import { gcdFromLog, logSteps, playLog, type LogReport } from "../src/logRow";
import { newRow, planFromLog } from "../src/state";
import { FightSchema, PullsSchema } from "../src/engine/types";
import { jobsIn } from "../src/ui/SideMenu";
import { FROM_ZERO } from "./settings";

const dummy = PRESET_FIGHTS.find((f) => f.id === "striking-dummy")!;
const base = (job: string) => ({ job: JOBS[job]!, fight: dummy, gear: DEFAULT_GEAR.find((g) => g.job === job)!, settings: FROM_ZERO });
const empty: LogReport = { casts: [], castStarts: [], hits: [], buffs: [] };
/** What FF Logs would show for a plan, from the pull on. */
const logOf = (job: string, ids: string[], prepullMs = 0): LogReport => {
  const b = base(job), input: SimInput = { ...b, steps: ids.map((actionId, i) => ({ id: `${i}`, actionId })), prepullMs, focus: null };
  const sim = simulate(input), log: LogReport = { casts: [], castStarts: [], hits: [], buffs: [] };
  expect(sim.steps.filter((s) => s.problem)).toEqual([]);
  for (const s of sim.steps) {
    const a = b.job.actions.find((x) => x.id === s.actionId)!, t = s.pressMs + (s.castMs ? s.castMs - 500 : 0);
    if (t < 0) continue;
    if (s.castMs && s.pressMs >= 0) log.castStarts.push({ t: s.pressMs, name: a.name });
    log.casts.push({ t, gameId: a.gameId ?? 0, name: a.name });
  }
  return log;
};
const OPENER = ["hard_slash", "edge_of_shadow", "living_shadow", "syphon_strike", "souleater", "delirium", "disesteem", "salted_earth", "edge_of_shadow", "scarlet_delirium", "shadowbringer", "comeuppance", "carve_and_spit", "torcleaver", "bloodspiller"];

describe("a log as steps", () => {
  it("puts every skill at its own time, and agrees with its own rules", () => {
    const log = logOf("DRK", OPENER), { sim, log: made } = playLog(base("DRK"), log);
    expect(made.steps.map((s) => s.actionId)).toEqual(OPENER);
    expect(sim.steps.map((s) => s.pressMs)).toEqual(log.casts.map((c) => c.t));
    expect(sim.steps.filter((s) => s.disagrees || s.problem)).toEqual([]);
  });
  it("starts a cast at the start of its bar, and knows which were instant", () => {
    const { sim, log } = playLog(base("RDM"), logOf("RDM", ["jolt_iii", "verthunder_iii", "jolt_iii", "veraero_iii"]));
    expect(log.steps.map((s) => s.instant)).toEqual([undefined, true, false, true]);
    expect(sim.steps.filter((s) => s.disagrees)).toEqual([]);
  });
  it("leaves out skills PPDP doesn't have, and the second half of ones logged twice", () => {
    const r = logSteps(JOBS.DRK!, { ...empty, casts: [{ t: 0, gameId: 3617, name: "Hard Slash" }, { t: 600, gameId: 3, name: "Sprint" }, { t: 700, gameId: 3, name: "Sprint" }] });
    expect(r.steps.map((s) => s.actionId)).toEqual(["hard_slash"]);
    expect(r.skipped).toEqual({ Sprint: 2 });
    expect(logSteps(JOBS.PCT!, { ...empty, casts: [{ t: 0, gameId: 34681, name: "Star Prism" }, { t: 620, gameId: 34682, name: "Star Prism" }] }).steps).toHaveLength(1);
  });
  it("a skill that breaks a rule is still used, with a note, and nothing after it falls over", () => {
    const log = logOf("DRK", ["hard_slash", "syphon_strike", "souleater", "hard_slash"]);
    log.casts.splice(3, 0, { t: 6000, gameId: 7392, name: "Bloodspiller" });
    const { sim } = playLog(base("DRK"), log);
    expect(sim.steps.map((s) => s.problem)).toEqual(Array(5).fill(null));
    expect(sim.steps.map((s) => s.disagrees?.map((d) => d.text))).toEqual([undefined, undefined, undefined, ["Bloodspiller needs 50 Blood, you have 20"], undefined]);
    expect(sim.hits.find((h) => h.name === "Bloodspiller")!.damage).toBeGreaterThan(0);
  });
  it("works out what was used before the pull", () => {
    const made = playLog(base("SAM"), logOf("SAM", ["meikyo_shisui", "gekko", "kasha", "yukikaze"], 5000));
    expect(made.log.before).toEqual(["Meikyo Shisui"]);
    expect(made.sim.steps.filter((s) => s.disagrees)).toEqual([]);
  });
  it("measures the GCD, or says it can't", () => {
    const casts = Array.from({ length: 30 }, (_, i) => ({ t: i * 2460, gameId: 3617, name: "Hard Slash" }));
    expect(gcdFromLog(JOBS.DRK!, { ...empty, casts })).toBe(2460);
    expect(gcdFromLog(JOBS.DRK!, { ...empty, casts: casts.slice(0, 5) })).toBeNull();
  });
});

it("a copy you can edit follows on as usual, and keeps its time only after a pause", () => {
  const log = logOf("DRK", ["hard_slash", "edge_of_shadow", "syphon_strike", "souleater"]);
  log.casts.push({ t: 20_000, gameId: 3617, name: "Hard Slash" });
  const { sim, log: made } = playLog(base("DRK"), log), row = { ...newRow("Real pull", made.steps), log: true };
  const copy = planFromLog(row, sim, (steps) => simulate({ ...base("DRK"), steps, prepullMs: 0, focus: null }));
  expect(copy.log).toBeUndefined();
  expect(copy.steps.map((s) => s.atMs)).toEqual([made.steps[0]!.atMs, undefined, undefined, undefined, 20_000]);
  expect(simulate({ ...base("DRK"), steps: copy.steps, prepullMs: 0, focus: null }).steps.filter((s) => s.problem)).toEqual([]);
});

it("an imported log knows which jobs it can be loaded as, and keeps only what a row needs", () => {
  const fight = { ...dummy, id: "log-x-1", source: "log" as const, logJobs: ["Paladin", "WhiteMage", "DarkKnight"] };
  expect(jobsIn(FightSchema.parse(fight)).map((j) => j.job)).toEqual(["PLD", "DRK"]);
  expect(jobsIn(dummy)).toEqual([]);
  const log = logOf("DRK", ["hard_slash", "syphon_strike"]);
  const kept = PullsSchema.parse({ id: "log-x-1", jobs: [{ job: "DarkKnight", ...log, damageTotal: 5, note: "x" }] });
  expect(Object.keys(kept.jobs[0]!)).toEqual(["job", "casts", "castStarts", "hits", "buffs"]);
  expect(playLog(base("DRK"), kept.jobs[0]!).log.steps.map((s) => s.actionId)).toEqual(["hard_slash", "syphon_strike"]);
});
