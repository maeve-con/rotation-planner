import { describe, expect, it } from "vitest";
import { DEFAULT_GEAR, JOBS, PRESET_FIGHTS } from "../src/data";
import { recastWithSpeed, usualGcdMs } from "../src/engine/damage";
import { simulate, type SimInput } from "../src/engine/simulate";
import type { InitialState, Step } from "../src/engine/types";
import { FROM_ZERO } from "./settings";

const job = JOBS.BLM!, gear = DEFAULT_GEAR.find((g) => g.id === "blm-bis-214")!, dummy = PRESET_FIGHTS.find((f) => f.id === "striking-dummy")!;
type Given = string | Partial<Step> & { actionId: string };
const input = (ids: Given[], state?: Partial<InitialState>, more: Partial<SimInput> = {}): SimInput => ({
  job, fight: dummy, gear, prepullMs: 0, settings: { ...FROM_ZERO, partyBonusPct: 0 },
  steps: ids.map((x, i) => (typeof x === "string" ? { id: `${i}`, actionId: x } : { id: `${i}`, ...x })),
  focus: state ? { startMs: 0, endMs: dummy.durationMs, initialState: { gauges: {}, statuses: [], cooldowns: [], ...state } } : null, ...more,
});
const run = (...a: Parameters<typeof input>) => simulate(input(...a));
type Run = ReturnType<typeof run>;
const problems = (r: Run) => r.steps.flatMap((s) => (s.problem ? [`${s.actionId}: ${s.problem.text}`] : []));
const up = (...ids: (string | [string, number])[]) => ({ statuses: ids.map((x) => (typeof x === "string" ? { id: x, remainingMs: 30_000 } : { id: x[0], remainingMs: 30_000, stacks: x[1] })) });
const has = (r: Run, i: number, id: string) => r.steps[i]!.after.statuses.some((s) => s.id === id);
const stacks = (r: Run, i: number, id: string) => r.steps[i]!.after.statuses.find((s) => s.id === id)?.stacks ?? 0;
const last = (r: Run, g: string) => r.gaugeLog[g]!.at(-1)!.value;
const mine = (r: Run, i: number) => r.hits.filter((h) => h.stepId === `${i}`);

const fire = ["astral_fire", 3] as [string, number], ice = ["umbral_ice", 3] as [string, number];
const mp = (r: Run, i: number) => r.steps[i]!.after.gauges.mp;
const at = (given: (string | [string, number])[], gauges: Record<string, number> = {}) => ({ ...up(...given), gauges });
const potency = (r: Run, i: number) => Math.round(mine(r, i).filter((h) => h.kind === "direct")[0]!.potency);

describe("Astral Fire and Umbral Ice", () => {
  it("change fire and ice damage, on top of 27% for everything", () => {
    expect(potency(run(["fire_iv"], at([fire])), 0)).toBe(Math.round(300 * 1.8 * 1.27));
    expect(potency(run(["fire_iii"], at([["astral_fire", 1]])), 0)).toBe(Math.round(290 * 1.4 * 1.27));
    expect(potency(run(["fire_iii"], at([ice])), 0)).toBe(Math.round(290 * 0.7 * 1.27));
    expect(potency(run(["blizzard_iii"], at([fire])), 0)).toBe(Math.round(290 * 0.7 * 1.27));
    expect(potency(run(["blizzard_iv"], at([ice])), 0)).toBe(Math.round(300 * 1.27));
    expect(potency(run(["xenoglossy"], at([fire], { polyglot: 1 })), 0)).toBe(Math.round(890 * 1.27));
    expect(potency(run(["fire_iii"]), 0)).toBe(290);
  });
  it("never leave a gap or count twice when you swap", () => {
    const r = run(["fire_iii", "blizzard_iii", "fire_iii", "transpose"], at([fire]));
    expect(mine(r, 1).concat(mine(r, 2)).every((h) => Math.abs(h.potency - 290 * 0.7 * 1.27) < 1)).toBe(true);
    expect([has(r, 3, "umbral_ice"), stacks(r, 3, "umbral_ice")]).toEqual([true, 1]);
  });
  it("halve the cast of the opposite spell at 3 stacks", () => {
    const cast = (id: string, s: [string, number]) => run([id], at([s])).steps[0]!.castMs;
    expect([cast("blizzard_iii", fire), cast("blizzard_iii", ice), cast("fire_iii", ice), cast("fire_iii", ["umbral_ice", 1])]).toEqual([1750, 3500, 1750, 3500].map((x) => recastWithSpeed(x, gear.stats.skillSpeed)));
  });
  it("decide what you can use", () => {
    expect(problems(run(["fire_iv", "blizzard_iv", "transpose", "manafont", "amplifier", "umbral_soul"]))).toEqual([
      "fire_iv: Fire IV needs Astral Fire", "blizzard_iv: Blizzard IV needs Umbral Ice", "transpose: Transpose needs Astral Fire or Umbral Ice", "manafont: Manafont needs Astral Fire", "amplifier: Amplifier needs Astral Fire or Umbral Ice", "umbral_soul: Umbral Soul needs Umbral Ice",
    ]);
  });
});

describe("MP", () => {
  it("fire costs double in Astral Fire, unless an Umbral Heart pays", () => {
    const r = run(["fire_iv", "fire_iv", "fire_iv"], at([fire], { mp: 10_000, umbral_hearts: 2 }));
    expect([0, 1, 2].map((i) => mp(r, i))).toEqual([9200, 8400, 6800]);
  });
  it("doesn't come back in Astral Fire, but does outside it", () => {
    expect(mp(run(["fire_iv", { actionId: "xenoglossy", waitMs: 20_000 }], at([fire], { mp: 5000, polyglot: 1 })), 1)).toBe(3400);
    expect(mp(run([{ actionId: "high_thunder", waitMs: 9_500 }], at(["thunderhead"], { mp: 5000 })), 0)).toBe(5600);
  });
  it("Blizzard III only gives MP if you were in Umbral Ice already", () => {
    const r = run(["blizzard_iii", "blizzard_iv", { actionId: "fire_iii", waitMs: 1000 }], at([fire], { mp: 0 }));
    expect([mp(r, 0), mp(r, 2)]).toEqual([0, 10_000]);
    expect(mp(run(["blizzard_iii", { actionId: "swiftcast", waitMs: 1000 }], at([["umbral_ice", 1]], { mp: 0 })), 1)).toBeLessThan(5000);
  });
  it("Despair takes everything and needs 800", () => {
    expect(mp(run(["despair"], at([fire], { mp: 2600 })), 0)).toBe(0);
    expect(run(["despair"], at([fire], { mp: 700 })).steps[0]!.problem?.text).toBe("Despair needs 800 MP, you have 700");
  });
  it("Flare costs 66% with any Umbral Hearts, so you can use it twice", () => {
    const r = run(["flare", "flare", "flare_star"], at([fire], { mp: 9000, umbral_hearts: 3 }));
    expect([problems(r), mp(r, 0), mp(r, 1), r.steps[0]!.after.gauges.umbral_hearts]).toEqual([[], 3060, 0, 0]);
    // Seen in game, 31 December 2026: 4,488 MP with one heart and 6,800 MP.
    expect(6800 - mp(run(["flare"], at([fire], { mp: 6800, umbral_hearts: 1 })), 0)!).toBe(4488);
  });
  it("Paradox is free in Umbral Ice, and gives Firestarter in Astral Fire", () => {
    const a = run(["paradox"], at([ice, "paradox"], { mp: 500 })), b = run(["paradox", "fire_iii"], at([fire, "paradox"], { mp: 5000 }));
    expect([problems(a), has(a, 0, "firestarter")]).toEqual([[], false]);
    expect([mp(b, 0), has(b, 0, "firestarter"), b.steps[1]!.castMs, mp(b, 1), has(b, 1, "firestarter")]).toEqual([3400, true, 0, 3400, false]);
  });
});

describe("gauge", () => {
  it("Paradox comes back from full Astral Fire, or from full Umbral Ice with 3 hearts", () => {
    expect(has(run(["blizzard_iii"], at([fire])), 0, "paradox")).toBe(true);
    expect(has(run(["fire_iii"], at([ice], { umbral_hearts: 3 })), 0, "paradox")).toBe(true);
    expect(has(run(["fire_iii"], at([ice], { umbral_hearts: 2 })), 0, "paradox")).toBe(false);
    expect(has(run(["transpose"], at([["astral_fire", 1]])), 0, "paradox")).toBe(false);
  });
  it("Astral Soul builds to Flare Star, and leaving Astral Fire loses it", () => {
    const r = run([...Array<string>(6).fill("fire_iv"), "flare_star"], at([fire], { mp: 10_000, umbral_hearts: 3 }));
    expect([problems(r), last(r, "astral_soul")]).toEqual([[], 0]);
    expect(run(["fire_iv", "transpose"], at([fire])).steps[1]!.warnings).toEqual(["Loses 1 Astral Soul"]);
  });
  it("Polyglot comes every 30s from your first Astral Fire or Umbral Ice", () => {
    const r = run(["fire_iii", { actionId: "xenoglossy", waitMs: 31_000 }]), from = run(["fire_iii"]).steps[0]!;
    expect([problems(r), from.castMs > 0]).toEqual([[], true]);
    expect(run(["fire_iii", { actionId: "xenoglossy", waitMs: 20_000 }]).steps[1]!.problem?.text).toBe("Xenoglossy needs 1 Polyglot, you have 0");
    expect(run(["fire_iii", "amplifier", { actionId: "high_thunder", waitMs: 95_000 }]).steps[1]!.warnings.join()).toMatch(/Polyglot was already full at 1:\d\d/);
  });
  it("Manafont gives everything back", () => {
    const r = run(["despair", "manafont"], at([fire], { mp: 800 }));
    expect([mp(r, 1), r.steps[1]!.after.gauges.umbral_hearts, has(r, 1, "paradox"), has(r, 1, "thunderhead"), r.steps[1]!.warnings]).toEqual([10_000, 3, true, true, []]);
  });
  it("Thunderhead comes from every swap, and a new Thunder takes the place of the old one", () => {
    const r = run(["fire_iii", "high_thunder", "transpose", "high_thunder_ii"]);
    expect(problems(r)).toEqual([]);
    expect(r.steps[3]!.warnings[0]).toMatch(/Replaces the last one early, so \d+ ticks of it are lost/);
    expect(run(["fire_iii", "high_thunder", "high_thunder"]).steps[2]!.problem?.text).toBe("High Thunder needs Thunderhead");
    expect(mine(run(["high_thunder"], at([fire, "thunderhead"])), 0).filter((h) => h.kind === "tick")).toHaveLength(10);
  });
});

describe("speed and instant casts", () => {
  it("Ley Lines make casts and recasts 15% shorter, but not the GCD shown with your gear", () => {
    const r = run(["ley_lines", "fire_iv", "ley_lines"], at([fire]));
    expect(r.steps[1]!.recastMs).toBe(recastWithSpeed(2500, gear.stats.skillSpeed, 15));
    expect(r.steps[2]!.problem?.text).toBe("Ley Lines is already up");
    expect(usualGcdMs(job, gear.stats.skillSpeed)).toBe(2140);
  });
  it("Triplecast covers three casts, and instant spells don't use it", () => {
    const r = run(["triplecast", "fire_iv", "despair", "manafont", "fire_iv", "fire_iv", "fire_iv"], at([fire], { mp: 9000 }));
    expect([problems(r), r.steps.map((s) => s.castMs > 0)]).toEqual([[], [false, false, false, false, false, false, true]]);
  });
  it("Swiftcast goes before Triplecast, and Firestarter before both", () => {
    const r = run(["triplecast", "swiftcast", "fire_iii", "fire_iv", "fire_iv"], at([fire, "firestarter"]));
    expect([2, 3, 4].map((i) => r.steps[i]!.instantFrom)).toEqual(["firestarter", "swiftcast", "triplecast"]);
  });
});

it("starts with the 2.50 critical hit set", () => expect(usualGcdMs(job, DEFAULT_GEAR.find((g) => g.job === "BLM")!.stats.skillSpeed)).toBe(2500));
it("the standard opener works", () => {
  const f4 = "fire_iv";
  const r = run(["fire_iii", "high_thunder", "swiftcast", "amplifier", f4, f4, "xenoglossy", "triplecast", "ley_lines", f4, f4, "despair", "manafont", "triplecast", f4, f4, "flare_star", f4, "high_thunder", "paradox", f4, f4, f4, "despair", "blizzard_iii", "blizzard_iv", "paradox", "fire_iii"]);
  expect(problems(r)).toEqual([]);
  // Two abilities don't fit in one GCD under Ley Lines.
  expect(r.steps.filter((s) => s.clipMs).map((s) => s.stepId)).toEqual(["14"]);
});
