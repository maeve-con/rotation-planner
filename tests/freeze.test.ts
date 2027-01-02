import { expect, test } from "vitest";
import { DEFAULT_GEAR, jobAt, PRESET_FIGHTS, withRealLevel } from "../src/data";
import { simulate } from "../src/engine/simulate";
import { withKillTimes } from "../src/engine/killTimes";
import { FROM_ZERO } from "./settings";

const tea = withKillTimes(PRESET_FIGHTS.find((f) => f.id === "tea")!), [freeze] = tea.freezes!;
const run = (code: string, steps: [string, number][], fight = tea) => simulate({
  job: jobAt(code, 80), fight, gear: DEFAULT_GEAR.find((g) => g.job === code)!, prepullMs: 0, settings: FROM_ZERO, focus: null,
  steps: steps.map(([actionId, atMs], i) => ({ id: `${i}`, actionId, atMs })),
});

test("TEA's Temporal Stasis is 17s into its phase and lasts 9s, whatever the kill times", () => {
  const phase = tea.phases.find((p) => p.name.includes("Stasis"))!;
  expect([freeze!.startMs - phase.startMs, freeze!.endMs - freeze!.startMs]).toEqual([17_100, 9000]);
  // A log of it gets the same one, from where the phase is there.
  const log = withRealLevel({ ...tea, id: "log-x-1", source: "log", name: "The Epic of Alexander (log, fight 1)", freezes: undefined, itemLevelSync: undefined, levelSync: 100 });
  expect(log.freezes).toEqual(tea.freezes);
});

test("a buff from before it lasts 9s longer, and one from after it doesn't", () => {
  const before = freeze!.startMs - 10_000, after = freeze!.endMs + 2000;
  const sam = (at: number, fight = tea) => { const b = run("SAM", [["meikyo_shisui", at]], fight).windows.concat(run("SAM", [["meikyo_shisui", at]], fight).buffs).find((x) => x.id === "meikyo_shisui")!; return b.endMs - b.startMs; };
  const usual = sam(before, { ...tea, freezes: undefined });
  expect(sam(before)).toBe(usual + 9000);
  expect(sam(after)).toBe(usual);
  // The time left that's shown is what's on the buff itself.
  expect(run("SAM", [["meikyo_shisui", before]]).steps[0]!.after.statuses.find((s) => s.id === "meikyo_shisui")!.remainingMs).toBe(20_000);
});

test("nobody can act during it", () => {
  const [step] = run("SAM", [["meikyo_shisui", freeze!.startMs + 1000]]).steps;
  expect(step!.pressMs).toBe(freeze!.endMs);
  expect(step!.warnings.join()).toMatch(/Temporal Stasis/);
});
