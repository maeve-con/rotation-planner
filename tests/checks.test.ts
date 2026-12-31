import { describe, expect, it } from "vitest";
import { DEFAULT_GEAR, JOBS, PRESET_FIGHTS } from "../src/data";
import { cooldownCheck, effectsOf, indexAtTime } from "../src/engine/checks";
import { simulate, type SimInput } from "../src/engine/simulate";
import type { Step } from "../src/engine/types";

// No buffs or MP needed, so only cooldowns can get in the way.
const job = { ...JOBS.DRK!, actions: JOBS.DRK!.actions.map((a) => ({ ...a, requires: [], costs: [] })) }, fight = PRESET_FIGHTS.find((f) => f.id === "striking-dummy")!;
const input = (steps: Step[]): SimInput => ({ job, fight, gear: DEFAULT_GEAR[0]!, steps, prepullMs: 0, focus: null, settings: { extraLockMs: 100, partyBonusPct: 5, pullHitMs: null } });
const S = (id: string, actionId: string, atMs: number): Step => ({ id, actionId, atMs });
const act = (id: string) => job.actions.find((a) => a.id === id)!;
const check = (steps: Step[], id: string, ignore: string[] = []) => cooldownCheck(job, simulate(input(steps)), act(id), new Set(ignore));

describe("cooldown checks look both ways", () => {
  const two = [S("a", "living_shadow", 100_000), S("b", "living_shadow", 300_000)];
  it("too soon after an earlier use, or before a later one", () => {
    const c = check(two, "living_shadow");
    expect(c.at(150_000)).toEqual({ why: "before", readyMs: 220_000 });
    expect(c.at(50_000)).toEqual({ why: "after", useMs: 100_000 });
    // Free of the first use at 220s, but by then it's too close to the second.
    expect(c.at(230_000)).toEqual({ why: "after", useMs: 300_000 });
    expect(c.blocked).toEqual([{ startMs: 0, endMs: 420_000 }]);
    expect(c.nearest(230_000)).toBe(420_000);
  });
  it("leaves out the one being moved, and offers the closest edge", () => {
    const c = check(two, "living_shadow", ["a"]);
    expect(c.blocked).toEqual([{ startMs: 180_000, endMs: 420_000 }]);
    expect([c.nearest(200_000), c.nearest(400_000), c.nearest(10_000)]).toEqual([180_000, 420_000, 10_000]);
    expect([c.at(180_000), c.at(420_000)]).toEqual([null, null]);
  });
  it("counts charges", () => {
    const one = [S("a", "shadowbringer", 100_000)], both = [...one, S("b", "shadowbringer", 101_000)];
    expect(check(one, "shadowbringer").blocked).toEqual([]);
    const c = check(both, "shadowbringer");
    expect(c.at(110_000)).toEqual({ why: "before", readyMs: 160_000 });
    expect(c.at(160_000)).toBeNull();
    expect(c.at(90_000)).toMatchObject({ why: "after" });
    expect(c.at(40_000)).toBeNull();
  });
  it("covers skills that share a cooldown, and never blocks GCDs", () => {
    const shared = check([S("a", "carve_and_spit", 100_000)], "abyssal_drain");
    expect(shared.at(130_000)).toMatchObject({ why: "before" });
    expect(check(two, "hard_slash").blocked).toEqual([]);
  });
  it("agrees with the engine everywhere", () => {
    for (const id of ["living_shadow", "shadowbringer", "salted_earth"]) {
      const { recastMs } = act(id), used = [S("a", id, 60_000), S("b", id, 61_000 + recastMs), S("c", id, 70_000 + 2 * recastMs)].filter((s) => s.atMs! < 470_000);
      const before = simulate(input(used)), c = check(used, id);
      expect(before.steps.every((s) => !s.problem)).toBe(true);
      for (let ms = 1500; ms < 470_000; ms += 3700) {
        const i = indexAtTime(used, before, ms), after = simulate(input([...used.slice(0, i), S("new", id, ms), ...used.slice(i)]));
        const e = effectsOf(job, before, after, new Set(["new"]));
        expect([id, ms, c.at(ms) !== null]).toEqual([id, ms, !!(e.own ?? e.tooSoon)]);
      }
    }
  });
});
