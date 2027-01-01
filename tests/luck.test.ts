import { describe, expect, it } from "vitest";
import { DEFAULT_GEAR, JOBS, PRESET_FIGHTS } from "../src/data";
import { critRate, directHitRate } from "../src/engine/damage";
import { beats, dpsAt, dpsSpread, luckyAt, procOdds, shareBelow } from "../src/engine/luck";
import { landedHits, simulate, totals, type SimInput } from "../src/engine/simulate";
import { DEFAULT_SETTINGS } from "./settings";
import type { Step } from "../src/engine/types";
import { newPlan, rollProcs } from "../src/state";

const dummy = PRESET_FIGHTS.find((f) => f.id === "striking-dummy")!;
const input = (job: string, ids: string[], more: Partial<SimInput> = {}, patch: Partial<Step> = {}): SimInput => ({
  job: JOBS[job]!, gear: DEFAULT_GEAR.find((g) => g.job === job)!, fight: dummy, prepullMs: 0, focus: null, settings: { ...DEFAULT_SETTINGS, partyBonusPct: 0 },
  steps: ids.map((actionId, i) => ({ id: `${i}`, actionId, ...patch })), ...more,
});
/** The same numbers every time, so a test can't fail by bad luck. */
const dice = (seed: number) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const samurai = ["meikyo_shisui", "gekko", "kasha", "yukikaze", "tendo_setsugekka", "tendo_kaeshi_setsugekka", "gyofu", "jinpu", "gekko", "gyofu", "shifu", "kasha"];

describe("DPS spread", () => {
  const sim = simulate(input("SAM", samurai)), end = sim.lastActionEndMs, s = dpsSpread(sim, end)!;
  it("has the same average as the row", () => {
    expect(sim.steps.filter((x) => x.problem)).toEqual([]);
    expect(s.average).toBeCloseTo(totals(sim, dummy, end).dps, 6);
  });
  it("matches rolling every hit 60,000 times", () => {
    const roll = dice(1), hits = landedHits(sim, end), seconds = (end - sim.windowStartMs) / 1000;
    const pulls = Array.from({ length: 60_000 }, () => {
      let dps = 0, crits = 0, directs = 0;
      for (const { roll: r } of hits) for (const share of r.each) {
        const crit = roll() < r.crit[0], direct = roll() < r.direct[0];
        dps += (r.base * share * (crit ? r.crit[1] : 1) * (direct ? r.direct[1] : 1) * (0.95 + 0.1 * roll())) / seconds;
        if (r.crit[0] < 1) crits += Number(crit);
        directs += Number(direct);
      }
      return { dps, crits, directs };
    }).sort((a, b) => a.dps - b.dps);
    for (const q of [0.01, 0.1, 0.25, 0.5, 0.75, 0.9, 0.99]) expect(Math.abs(dpsAt(s, q) / pulls[Math.floor(q * pulls.length)]!.dps - 1), `${q}`).toBeLessThan(0.004);
    // How many critical and direct hits a pull with that DPS had.
    for (const q of [0.1, 0.5, 0.9]) {
      const near = pulls.slice(Math.floor((q - 0.01) * pulls.length), Math.floor((q + 0.01) * pulls.length)), mean = (k: "crits" | "directs") => near.reduce((n, p) => n + p[k], 0) / near.length;
      expect(Math.abs(luckyAt(s, "crits", dpsAt(s, q)) - mean("crits")), `crits ${q}`).toBeLessThan(0.15);
      expect(Math.abs(luckyAt(s, "directs", dpsAt(s, q)) - mean("directs")), `directs ${q}`).toBeLessThan(0.15);
    }
  });
  it("guaranteed critical hits aren't counted as luck", () => {
    const all = landedHits(sim, end);
    expect(all.length - s.crits.of).toBe(2);
    expect(s.directs.of).toBe(all.length);
    expect(s.crits.usual / s.crits.of).toBeCloseTo(critRate(sim ? DEFAULT_GEAR.find((g) => g.job === "SAM")!.stats.crit : 0), 6);
    expect(s.directs.usual / s.directs.of).toBeCloseTo(directHitRate(DEFAULT_GEAR.find((g) => g.job === "SAM")!.stats.directHit), 6);
  });
  it("every enemy hit rolls on its own, so hitting three varies less", () => {
    const f = structuredClone(dummy); f.targets = [0, 1, 2].map((i) => ({ ...f.targets[0]!, id: `t${i}`, name: `Enemy ${i}` }));
    const one = simulate(input("SAM", ["fuko"], { fight: f })), three = simulate(input("SAM", ["fuko"], { fight: f }, { targets: 3 }));
    expect(landedHits(three, 5000).find((h) => h.stepId)!.roll.each).toEqual([1, 1, 1]);
    const v = (x: typeof one) => { const d = dpsSpread(x, x.lastActionEndMs)!; return d.sd / d.average; };
    expect(v(three)).toBeLessThan(v(one));
  });
  it("one row beats itself half the time, and a much better one nearly never", () => {
    expect(beats(s, s)).toBeCloseTo(0.5, 2);
    const weak = simulate(input("SAM", ["gyofu"])), w = dpsSpread(weak, end)!;
    expect(beats(w, s)).toBeLessThan(0.001);
    expect(shareBelow(s, s.dps[0]!)).toBe(0);
  });
  it("is empty without any hits", () => { expect(dpsSpread(simulate(input("SAM", [])), 1000)).toBeNull(); });
});
describe("procs", () => {
  const ids = ["dragon_kick", "twin_snakes", "demolish"], p = critRate(DEFAULT_GEAR.find((g) => g.job === "MNK")!.stats.crit);
  const chakra = (more?: Partial<SimInput>, patch?: Partial<Step>) => simulate(input("MNK", ids, more, patch)).gaugeLog.chakra!.at(-1)!.value;
  it("average, a rate of your own, or decided skill by skill", () => {
    expect(chakra()).toBeCloseTo(3 * p, 6);
    expect(chakra({ procs: { crit_chakra: 50 } })).toBeCloseTo(1.5, 6);
    expect([chakra({}, { proc: true }), chakra({}, { proc: false })]).toEqual([3, 0]);
    expect(chakra({ procs: { crit_chakra: 50 } }, { proc: false })).toBe(0);
  });
  it("says how lucky that is", () => {
    const odds = (patch?: Partial<Step>) => procOdds(simulate(input("MNK", ids, {}, patch)).chances)!;
    expect(odds({ proc: true })).toMatchObject({ got: 3, more: true });
    expect(odds({ proc: true }).share).toBeCloseTo(p ** 3, 9);
    expect(odds({ proc: false }).share).toBeCloseTo((1 - p) ** 3, 9);
    expect(procOdds([])).toBeNull();
  });
  it("rolling decides every chance once and keeps it, and can be undone", () => {
    const plan = newPlan(dummy.id, "x", "7.5", "MNK"), row = { ...plan.rows[0]!, steps: input("MNK", ["form_shift", "leaping_opo", "twin_snakes", "demolish"]).steps }, start = { ...plan, rows: [row] };
    const sim = simulate(input("MNK", row.steps.map((x) => x.actionId))), rolls = [0, 0.99], rolled = rollProcs(row.id, sim, () => rolls.shift()!)(start);
    // Form Shift has none, and Leaping Opo in form is certain.
    expect(rolled.rows[0]!.steps.map((x) => x.proc)).toEqual([undefined, undefined, true, false]);
    expect(rollProcs(row.id, sim, null)(rolled).rows[0]!.steps.map((x) => x.proc)).toEqual([undefined, undefined, undefined, undefined]);
  });
});
