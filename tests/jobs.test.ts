// Checks that hold for every job, so a new one is covered as soon as it's added.
import { describe, expect, it } from "vitest";
import { DEFAULT_GEAR, defaultGear, JOBS, PRESET_FIGHTS } from "../src/data";
import { gearTotals } from "../src/engine/gear";
import { GEAR_LIBRARY } from "../src/data";
import { simulate, tryPlace, type SimInput } from "../src/engine/simulate";
import { DEFAULT_SETTINGS } from "./settings";
import type { ActionDef, JobData } from "../src/engine/types";
import { lines, stats } from "../src/ui/describe";

const dummy = PRESET_FIGHTS.find((f) => f.id === "striking-dummy")!;
/** Everything the skill asks for: full gauges, its buffs, and the combo before it. */
const ready = (job: JobData, a: ActionDef): SimInput => {
  const open = a.blitz ? job.forms!.chakra.map((g, i) => [g, a.blitz === "nadi" || a.blitz === 1 ? (i ? 0 : 3) : a.blitz === 3 ? 1 : [2, 1, 0][i]!] as const) : [];
  const set = Object.fromEntries([...open, ...(a.blitz && a.blitz !== "nadi" ? job.forms!.nadi.map((g) => [g, 0] as const) : []), ...(a.needsEmpty?.gauges ?? []).map((g) => [g, 0] as const), ...(a.onlyAt ? [[a.onlyAt.gauge, [a.onlyAt.amount].flat()[0]!] as const] : []), ...(job.emptiedBySpells && !a.costs.some((c) => c.gauge === job.emptiedBySpells) ? [[job.emptiedBySpells, 0] as const] : []), ...(a.becomes ? [[a.becomes.gauge, 0] as const] : []), ...(a.onlyBelow ? [[a.onlyBelow.gauge, 0] as const] : [])]);
  const spare = a.uses?.count === undefined ? [] : a.uses.gauges.slice(a.uses.count);
  return {
    job, fight: dummy, gear: DEFAULT_GEAR.find((g) => g.job === job.job)!, steps: [], prepullMs: 0, settings: DEFAULT_SETTINGS,
    focus: { startMs: 0, endMs: dummy.durationMs, initialState: { gauges: Object.fromEntries(job.gauges.map((g) => [g.id, spare.includes(g.id) ? 0 : set[g.id] ?? g.highest ?? g.max])), statuses: [...a.requires.map((r) => r.status), ...(a.requiresAny ?? []).slice(0, 1), ...(a.form ? [a.form.in] : [])].map((id) => ({ id, remainingMs: 20_000, stacks: 1 })).concat(a.needsAspect ? [{ id: a.needsAspect === "ice" ? "umbral_ice" : "astral_fire", remainingMs: 20_000, stacks: 3 }] : []), cooldowns: [], combos: a.combo ? [a.combo] : [] } },
  };
};
describe.each(Object.values(JOBS).map((j) => [j.job, j] as const))("%s", (code, job) => {
  it("every skill works when it has what it needs", () => {
    for (const a of job.actions) {
      const i = ready(job, a), step = { id: "x", actionId: a.id };
      expect(tryPlace(i, 0, step).problem, a.name).toBeNull();
      const r = simulate({ ...i, steps: [step] });
      if (a.potency) expect(r.hits.filter((h) => h.stepId === "x" && h.damage > 0).length, a.name).toBeGreaterThan(0);
    }
  });
  it("every skill has a tooltip with no blanks in it", () => {
    for (const a of job.actions) expect([...stats(a).flat(), ...lines(a, job)].join("\n"), a.name).not.toMatch(/undefined|NaN|null|Infinity/);
  });
  it("has the game's own job icon", () => { expect(job.iconId).toBeGreaterThan(62_118); expect(job.iconId).toBeLessThan(62_144); expect(Object.values(JOBS).filter((j) => j.iconId === job.iconId)).toHaveLength(1); });
  it("the default gear is complete", () => {
    const set = DEFAULT_GEAR.find((g) => g.id === defaultGear(code, "umad"))!;
    expect(gearTotals(GEAR_LIBRARY[code]!, job, set.build!).empty).toEqual([]);
  });
});
