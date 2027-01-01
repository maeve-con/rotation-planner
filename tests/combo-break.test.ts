import { describe, expect, it } from "vitest";
import { DEFAULT_GEAR, JOBS, PRESET_FIGHTS } from "../src/data";
import { simulate, tryPlace, type SimInput } from "../src/engine/simulate";
import { DEFAULT_SETTINGS } from "./settings";
import { StepSchema, type Step } from "../src/engine/types";

const fight = PRESET_FIGHTS.find((f) => f.id === "striking-dummy")!;
/** "!" at the end lets a step break the combo. */
const input = (job: string, ids: string[]): SimInput => ({
  job: JOBS[job]!, fight, gear: DEFAULT_GEAR.find((g) => g.job === job)!, prepullMs: 0, focus: null, settings: DEFAULT_SETTINGS,
  steps: ids.map((x, i): Step => ({ id: `${i}`, actionId: x.replace("!", ""), ...(x.endsWith("!") ? { breaksCombo: true } : {}) })),
});
const run = (job: string, ids: string[]) => simulate(input(job, ids)).steps;
const starter = { DRK: ["hard_slash", "syphon_strike"], WAR: ["heavy_swing", "maim"], PLD: ["fast_blade", "riot_blade"], GNB: ["keen_edge", "brutal_shell"], DRG: ["true_thrust", "spiral_blow"] };

describe("breaking a combo", () => {
  it("is refused unless the step allows it, on every job", () => {
    for (const [job, [first, second]] of Object.entries(starter)) {
      const refused = run(job, [first!, second!, first!])[2]!, allowed = run(job, [first!, second!, `${first}!`, second!]);
      expect(refused.problem, job).toMatchObject({ code: "combo", canBreak: true });
      expect(allowed.map((s) => s.problem), job).toEqual([null, null, null, null]);
      expect(allowed[2]!.warnings[0], job).toMatch(/^Breaks the combo after /);
    }
  });
  it("doesn't let a combo skill be used out of order", () => {
    const r = run("DRG", ["true_thrust", "spiral_blow", "heavens_thrust!"])[2]!;
    expect(r.problem?.code).toBe("combo");
    expect(r.problem).toMatchObject({ canBreak: false });
  });
  it("does nothing when there's no combo to break", () => {
    expect(run("DRG", ["true_thrust!"])[0]).toMatchObject({ problem: null, warnings: [] });
  });
  it("placing a later combo skill starts its combo from the beginning", () => {
    const at = input("DRG", ["true_thrust", "spiral_blow"]), step = { id: "new", actionId: "heavens_thrust" };
    expect(tryPlace(at, 2, step).problem?.code).toBe("combo");
    const r = tryPlace(at, 2, step, undefined, true);
    expect(r.problem).toBeNull();
    expect(r.fill.map((a) => a.id)).toEqual(["true_thrust", "lance_barrage"]);
  });
  it("is kept in saved plans", () => expect(StepSchema.parse({ id: "a", actionId: "b", breaksCombo: true }).breaksCombo).toBe(true));
});

describe("Draconian Fire", () => {
  const combo = ["true_thrust", "spiral_blow", "chaotic_spring", "wheeling_thrust", "drakesbane"];
  const fire = (ids: string[]) => run("DRG", ids).map((s) => ({ problem: s.problem, left: s.after.statuses.find((x) => x.id === "draconian_fire")?.remainingMs }));
  it("comes from Drakesbane, for 30s from when it lands", () => expect(fire(combo).at(-1)!.left).toBe(31_650));
  it("is spent on Raiden Thrust or Draconian Fury", () => {
    for (const id of ["raiden_thrust", "draconian_fury"]) expect(fire([...combo, id]).at(-1), id).toEqual({ problem: null, left: undefined });
  });
  it("Piercing Talon keeps both it and the combo", () => {
    expect(fire([...combo, "piercing_talon"]).at(-1)!.left).toBeGreaterThan(25_000);
    expect(fire(["true_thrust", "piercing_talon", "spiral_blow"]).map((s) => s.problem)).toEqual([null, null, null]);
  });
});
