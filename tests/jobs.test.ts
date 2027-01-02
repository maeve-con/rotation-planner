// Checks that hold for every job, so a new one is covered as soon as it's added.
import { describe, expect, it } from "vitest";
import { DEFAULT_GEAR, defaultGear, JOB_LEVELS, jobAt, JOBS, PRESET_FIGHTS } from "../src/data";
import { gearTotals } from "../src/engine/gear";
import { GEAR_LIBRARY } from "../src/data";
import { simulate, tryPlace, tryPlaces, type SimInput } from "../src/engine/simulate";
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
describe.each(Object.keys(JOBS).flatMap((j) => JOB_LEVELS.map((lv) => [j, lv, jobAt(j, lv)] as const)))("%s at level %i", (code, level, job) => {
  it("every skill works when it has what it needs", () => {
    for (const a of job.actions) {
      const i = ready(job, a), step = { id: "x", actionId: a.id };
      expect(tryPlace(i, 0, step).problem, a.name).toBeNull();
      const r = simulate({ ...i, steps: [step] });
      if (a.potency) expect(r.hits.filter((h) => h.stepId === "x" && h.damage > 0).length, a.name).toBeGreaterThan(0);
    }
  });
  it("trying skills in the middle of a row gives the same answer as really adding them", () => {
    const base = { ...ready(job, job.actions[0]!), focus: null }, steps: { id: string; actionId: string }[] = [];
    // A row with a bit of everything that works.
    for (let n = 0; n < 60; n++) { const a = job.actions[(n * 7) % job.actions.length]!, r = tryPlace({ ...base, steps }, steps.length, { id: "q", actionId: a.id }); if (!r.problem) for (const x of [...r.fill, a]) steps.push({ id: `${steps.length}`, actionId: x.id }); }
    const at = Math.floor(steps.length / 2), places = tryPlaces({ ...base, steps }, job.actions.map((a) => ({ index: at, step: { id: "x", actionId: a.id } })));
    job.actions.forEach((a, i) => {
      const added = [...places[i]!.fill.map((f, k) => ({ id: `f${k}`, actionId: f.id })), { id: "x", actionId: a.id }], real = simulate({ ...base, steps: [...steps.slice(0, at), ...added, ...steps.slice(at)] }).steps[at + added.length - 1]!;
      expect([places[i]!.problem, places[i]!.atMs], a.name).toEqual([real.problem, real.pressMs]);
    });
  });
  it("every skill has a tooltip with no blanks in it", () => {
    for (const a of job.actions) expect([...stats(a).flat(), ...lines(a, job)].join("\n"), a.name).not.toMatch(/undefined|NaN|null|Infinity/);
  });
  it("only has skills and references that exist at this level", () => {
    const actions = new Set(job.actions.map((a) => a.id)), statuses = new Set(job.statuses.map((s) => s.id)), gauges = new Set(job.gauges.map((g) => g.id)), chances = new Set(job.chances?.map((c) => c.id));
    expect(actions.size).toBe(job.actions.length); expect(statuses.size).toBe(job.statuses.length);
    for (const a of job.actions) {
      expect(a.learnedAt, a.name).toBeLessThanOrEqual(level);
      for (const id of [a.combo, ...(a.comboAlso ?? []), a.setsOff, a.finishesPet?.action, a.becomes?.action, ...(a.refreshes ?? []), ...[a.onlyAt?.after ?? []].flat()].filter((x) => x !== undefined)) expect(actions, `${a.name} -> ${id}`).toContain(id);
      for (const id of [...a.requires.map((r) => r.status), ...(a.requiresAny ?? []), ...(a.litBy ?? []), ...(a.blockedBy ?? []), ...(a.variants ?? []).map((v) => v.status), ...a.costs.flatMap((c) => c.freeWith ?? [])]) expect(statuses, `${a.name} -> ${id}`).toContain(id);
      for (const id of [...a.costs.map((c) => c.gauge), ...(a.uses?.gauges ?? []), ...(a.fury ? [a.fury.gauge] : []), ...(a.perGauge ? [a.perGauge.gauge] : []), ...(a.becomes ? [a.becomes.gauge] : []), ...(a.onlyAt ? [a.onlyAt.gauge] : [])]) expect(gauges, `${a.name} -> ${id}`).toContain(id);
      for (const e of a.effects) {
        if ("status" in e) expect(statuses, `${a.name} -> ${e.status}`).toContain(e.status);
        if ("gauge" in e) expect(gauges, `${a.name} -> ${e.gauge}`).toContain(e.gauge);
        if ("action" in e) expect(actions, `${a.name} -> ${e.action}`).toContain(e.action);
        if ("chance" in e && e.chance) expect(chances, `${a.name} -> ${e.chance}`).toContain(e.chance);
        if (e.type === "changeGauge") for (const id of e.whileAny ?? []) expect(statuses, `${a.name} -> ${id}`).toContain(id);
      }
    }
    for (const s of job.statuses) {
      for (const id of s.readyFor ?? []) expect(actions, `${s.id} -> ${id}`).toContain(id);
      for (const id of [...[s.excludes ?? []].flat(), ...(s.endsWith ? [s.endsWith] : []), ...(s.speeds?.then ? [s.speeds.then.status] : [])]) expect(statuses, `${s.id} -> ${id}`).toContain(id);
      for (const g of [...Object.keys(s.raisesMax ?? {}), ...Object.keys(s.onHit?.gauges ?? {}), ...(s.partyGauge ? [s.partyGauge.gauge] : [])]) expect(gauges, `${s.id} -> ${g}`).toContain(g);
      if (Array.isArray(s.makesInstant)) for (const id of s.makesInstant) expect(actions, `${s.id} -> ${id}`).toContain(id);
    }
  });
  it("has the game's own job icon", () => { expect(job.iconId).toBeGreaterThan(62_118); expect(job.iconId).toBeLessThan(62_144); expect(Object.values(JOBS).filter((j) => j.iconId === job.iconId)).toHaveLength(1); });
  it("the default gear is complete", () => {
    const set = DEFAULT_GEAR.find((g) => g.id === defaultGear(code, "umad"))!;
    expect(gearTotals(GEAR_LIBRARY[code]!, job, set.build!).empty).toEqual([]);
  });
});
