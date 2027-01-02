// Limit breaks: every job's two, how long they hold you, and how a log's become steps.
import { describe, expect, it } from "vitest";
import { DEFAULT_GEAR, JOBS, PRESET_FIGHTS } from "../src/data";
import { castText, formatTime, simulate, totals } from "../src/engine/simulate";
import { wasteOf } from "../src/engine/waste";
import { logSteps, playLog } from "../src/logRow";
import { FROM_ZERO } from "./settings";

const fight = PRESET_FIGHTS.find((f) => f.id === "striking-dummy")!;
const base = (job: string) => ({ job: JOBS[job]!, fight, gear: DEFAULT_GEAR.find((g) => g.job === job)!, settings: FROM_ZERO });
const play = (job: string, ...ids: string[]) => simulate({ ...base(job), steps: ids.map((actionId, i) => ({ id: `${i}`, actionId })), prepullMs: 0, focus: null });

it("times round without ever reading :60", () => {
  expect([formatTime(179_600), formatTime(59_996, 2), formatTime(179_400)]).toEqual(["3:00", "1:00.00", "2:59"]);
});

describe("limit breaks", () => {
  it("every job has levels 2 and 3, and no level 1", () => {
    for (const job of Object.values(JOBS)) {
      const own = job.actions.filter((a) => a.limitBreak);
      expect([job.job, own.map((a) => a.limitBreak!.level), own.map((a) => a.panel)]).toEqual([job.job, [2, 3], ["ogcd", "ogcd"]]);
    }
    const tank = JOBS.DRK!.actions.filter((a) => a.limitBreak).map((a) => [a.name, a.limitBreak!.mitigation, a.limitBreak!.durationMs]);
    expect(tank).toEqual([["Stronghold", 40, 12_000], ["Dark Force", 80, 8000]]);
    const names = Object.values(JOBS).map((j) => j.actions.find((a) => a.limitBreak?.level === 3)!.name);
    expect(new Set(names).size).toBe(names.length);
  });
  it("holds you for the cast and the lock, and isn't clipping", () => {
    // Dragonsong Dive: 4.5s cast, 3.7s lock. Logs show 8.2s between the start of its bar and the next action.
    const sim = play("DRG", "true_thrust", "limit_break_3", "spiral_blow"), lb = sim.steps[1]!;
    expect(sim.steps.map((s) => s.problem)).toEqual([null, null, null]);
    expect(lb.freeMs - lb.pressMs).toBe(8200 + FROM_ZERO.extraLockMs);
    expect(sim.steps[2]!.pressMs).toBe(lb.freeMs);
    expect(sim.steps[2]!.clipMs).toBe(0);
    expect(castText(lb)).toMatch(/^4\.50s cast until .*, then locked until/);
  });
  it("keeps the combo, and adds nothing to potency or drift", () => {
    const job = base("DRG").job, sim = play("DRG", "true_thrust", "limit_break_3"), without = play("DRG", "true_thrust");
    const end = fight.durationMs;
    expect(totals(sim, fight, end).potency).toBe(totals(without, fight, end).potency);
    expect(wasteOf(job, fight, sim).cooldowns.some((c) => c.action.limitBreak)).toBe(false);
  });
  it("needs combat, so it can't come before the pull", () => {
    const sim = simulate({ ...base("DRK"), steps: [{ id: "a", actionId: "limit_break_3", atMs: -6000 }], prepullMs: 10_000, focus: null });
    expect(sim.steps[0]!.problem?.text).toMatch(/only be used in combat/);
  });
  it("a log's limit break is a step at the start of its bar, with its damage", () => {
    const log = { casts: [{ t: 0, gameId: 75, name: "True Thrust" }, { t: 4800, gameId: 4242, name: "Dragonsong Dive" }], castStarts: [{ t: 800, name: "Dragonsong Dive" }], hits: [], buffs: [], limitBreaks: [{ t: 4800, gameId: 4242, amount: 1_234_567, landedMs: 7000 }] };
    const { steps, skipped } = logSteps(JOBS.DRG!, log);
    expect(skipped).toEqual({});
    expect(steps[1]).toMatchObject({ actionId: "limit_break_3", atMs: 800, dealt: { amount: 1_234_567, afterMs: 6200 } });
    expect(playLog(base("DRG"), log).sim.steps.every((s) => !s.problem && !s.disagrees)).toBe(true);
    // Logs imported before this still show it, without the damage.
    expect(logSteps(JOBS.DRG!, { ...log, limitBreaks: undefined }).steps[1]!.dealt).toBeUndefined();
  });
});
