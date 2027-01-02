import { expect, it } from "vitest";
import { DEFAULT_GEAR, JOBS, PRESET_FIGHTS } from "../src/data";
import { tryPlace } from "../src/engine/simulate";
import { FROM_ZERO } from "./settings";

const left = (job: string, skill: string, steps: [id: string, waitMs?: number][], waitMs = 0) => tryPlace({
  job: JOBS[job]!, fight: PRESET_FIGHTS.find((f) => f.id === "striking-dummy")!, gear: DEFAULT_GEAR.find((g) => g.job === job)!, settings: FROM_ZERO, prepullMs: 0, focus: null,
  steps: steps.map(([actionId, waitMs], i) => ({ id: `${i}`, actionId, ...(waitMs ? { waitMs } : {}) })),
}, steps.length, { id: "probe", actionId: skill, ...(waitMs ? { waitMs } : {}) }).charges;

it("counts the charges left where the next skill would go", () => {
  expect(left("DRG", "life_surge", [["true_thrust"]])).toBe(2);
  expect(left("DRG", "life_surge", [["true_thrust"], ["life_surge"]])).toBe(1);
  // One comes back every 40s, and never more than two.
  expect(left("DRG", "life_surge", [["true_thrust"], ["life_surge"]], 41_000)).toBe(2);
  expect(left("DRG", "life_surge", [["true_thrust"], ["life_surge"]], 200_000)).toBe(2);
  expect(left("DRK", "shadowbringer", [["hard_slash"], ["edge_of_shadow"], ["shadowbringer"], ["shadowbringer"]])).toBe(0);
  expect(left("DRK", "shadowbringer", [["hard_slash"], ["edge_of_shadow"], ["shadowbringer"], ["shadowbringer"]], 61_000)).toBe(1);
});
it("skills that share a cooldown share the count", () => {
  expect(left("BRD", "rain_of_death", [["burst_shot"], ["heartbreak_shot"]])).toBe(2);
});
