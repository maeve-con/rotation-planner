import { describe, expect, it } from "vitest";
import { DEFAULT_GEAR, JOBS, PRESET_FIGHTS } from "../src/data";
import { recastWithSpeed } from "../src/engine/damage";
import { simulate, type SimInput } from "../src/engine/simulate";
import type { InitialState, Step } from "../src/engine/types";
import { FROM_ZERO } from "./settings";

const job = JOBS.SMN!, gear = DEFAULT_GEAR.find((g) => g.job === "SMN")!, dummy = PRESET_FIGHTS.find((f) => f.id === "striking-dummy")!;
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
const last = (r: Run, g: string) => r.gaugeLog[g]!.at(-1)!.value;
const mine = (r: Run, i: number) => r.hits.filter((h) => h.stepId === `${i}`);

const demi = ["summon_solar_bahamut", "summon_bahamut", "summon_phoenix"];
describe("demi-summons", () => {
  it("come round as Solar Bahamut, Bahamut, Solar Bahamut, Phoenix", () => {
    const wait = { waitMs: 60_000 };
    const r = run([demi[0]!, ...[1, 0, 2, 0].map((i) => ({ actionId: demi[i]!, ...wait }))]);
    expect([problems(r), last(r, "demi")]).toEqual([[], 1]);
    expect(run([demi[1]!]).steps[0]!.problem?.text).toBe("Summon Bahamut comes after Summon Solar Bahamut");
    expect(run([demi[0]!, { actionId: demi[0]!, ...wait }]).steps[1]!.problem?.text).toBe("Summon Solar Bahamut comes after Summon Phoenix or Summon Bahamut");
  });
  it("share one cooldown, which Spell Speed shortens", () => {
    const r = run([demi[0]!, "umbral_impulse", demi[1]!]);
    expect(r.steps[2]!.problem).toMatchObject({ code: "cooldown", readyAtMs: recastWithSpeed(60_000, gear.stats.skillSpeed) });
  });
  it("change your spells while they're there", () => {
    expect(problems(run([demi[0]!, "ruin_iii", "ruin_iv", "summon_titan_ii", "umbral_impulse", "sunflare", "enkindle_solar_bahamut"]))).toEqual([
      "ruin_iii: Ruin III is replaced by another skill during Lightwyrm Trance", "ruin_iv: Ruin IV needs Further Ruin", "summon_titan_ii: Summon Titan II can't be used during Lightwyrm Trance",
    ]);
    expect(run(["astral_impulse"]).steps[0]!.problem?.text).toBe("Astral Impulse needs Dreadwyrm Trance");
  });
  it("don't stop you from using Ruin IV", () => expect(problems(run([demi[0]!, "ruin_iv"], up("further_ruin")))).toEqual([]));
  it("attack four times by themselves, with the buffs up at each hit", () => {
    const r = run([demi[0]!, { actionId: "searing_light", waitMs: 4_000 }]), waves = mine(r, 0);
    expect(waves.map((h) => [h.impactMs, h.kind, Math.round(h.potency)])).toEqual([[4965, "pet", 160], [7595, "pet", 168], [10235, "pet", 168], [13405, "pet", 168]]);
  });
  it("wait for the full 15s before primals", () => {
    const r = run([demi[0]!, ...Array<string>(6).fill("umbral_impulse"), "summon_titan_ii"]);
    expect([problems(r), r.steps[7]!.pressMs >= 15_000]).toEqual([[], true]);
  });
});

describe("primals", () => {
  const arcana = up("ruby_arcanum", "topaz_arcanum", "emerald_arcanum");
  it("each need their own arcanum, and use it up", () => {
    expect(run(["summon_ifrit_ii"]).steps[0]!.problem?.text).toBe("Summon Ifrit II needs Ruby Arcanum");
    expect(run(["summon_ifrit_ii", "summon_ifrit_ii"], arcana).steps[1]!.problem).toBeTruthy();
  });
  it("Titan: four Topaz Rites, each with a Mountain Buster", () => {
    const r = run(["summon_titan_ii", ...Array(4).fill(["topaz_rite", "mountain_buster"]).flat() as string[], "topaz_rite"], arcana);
    expect(problems(r)).toEqual(["topaz_rite: Topaz Rite needs Earth Attunement"]);
    expect(run(["summon_titan_ii", "topaz_rite", "topaz_rite"], arcana).steps[2]!.warnings).toEqual(["Titan's Favor was already up, so one is wasted"]);
  });
  it("Garuda: Emerald Rites come 1.5s apart whatever your speed, and Slipstream ticks six times", () => {
    const r = run(["summon_garuda_ii", "emerald_rite", "emerald_rite", "emerald_rite", "emerald_rite", "slipstream"], arcana);
    expect([problems(r), r.steps[1]!.recastMs, r.steps[0]!.recastMs]).toEqual([[], 1500, 2480]);
    expect(r.steps[5]).toMatchObject({ castMs: recastWithSpeed(3000, gear.stats.skillSpeed), recastMs: recastWithSpeed(3500, gear.stats.skillSpeed) });
    expect(mine(r, 5).filter((h) => h.kind === "tick")).toHaveLength(6);
  });
  it("Ifrit: two Ruby Rites, then Cyclone into Strike", () => {
    const r = run(["summon_ifrit_ii", "ruby_rite", "ruby_rite", "crimson_cyclone", "crimson_strike"], arcana);
    expect([problems(r), r.steps[1]!.castMs]).toEqual([[], recastWithSpeed(2800, gear.stats.skillSpeed)]);
    expect(run(["crimson_strike"], up("ifrits_favor")).steps[0]!.problem).toBeTruthy();
  });
  it("the next summon takes away what's left of the last one, and says so", () => {
    const r = run(["summon_ifrit_ii", "ruby_rite", "summon_garuda_ii"], arcana);
    expect(r.steps[2]!.warnings).toEqual(["Loses 1 Fire Attunement", "Loses Ifrit's Favor"]);
    expect([has(r, 2, "wind_attunement"), has(r, 2, "fire_attunement")]).toEqual([true, false]);
  });
  it("Swiftcast makes Ruby Rite and Slipstream instant", () => {
    const r = run(["swiftcast", "slipstream"], up("garudas_favor"));
    expect([r.steps[1]!.castMs, r.steps[1]!.instantFrom]).toEqual([0, "swiftcast"]);
  });
  it("hit with the pet formula: 88% of your main stat, and no party bonus", () => {
    const hit = (bonus: number, id: string) => { const i = input([id], arcana); return simulate({ ...i, settings: { ...i.settings, partyBonusPct: bonus } }).hits.find((h) => h.kind !== "auto")!; };
    expect(hit(0, "summon_titan_ii").damage).toBe(hit(5, "summon_titan_ii").damage);
    expect(hit(0, "ruin_iii").damage).toBeLessThan(hit(5, "ruin_iii").damage);
    const ratio = (hit(0, "summon_titan_ii").damage / 800) / (hit(0, "ruin_iii").damage / 400);
    expect(ratio).toBeGreaterThan(0.8); expect(ratio).toBeLessThan(0.88);
    expect(hit(0, "summon_titan_ii")).toMatchObject({ kind: "pet", impactMs: 4070, snapshotMs: 2100 });
  });
});

describe("aetherflow", () => {
  it("Energy Drain gives two for Necrotize, and Ruin IV", () => {
    const r = run(["energy_drain", "necrotize", "necrotize", "necrotize", "ruin_iv"]);
    expect([problems(r), last(r, "aetherflow"), has(r, 4, "further_ruin")]).toEqual([["necrotize: Necrotize needs 1 Aetherflow, you have 0"], 0, false]);
    expect(run(["energy_drain"], { gauges: { aetherflow: 1 } }).steps[0]!.warnings.join()).toMatch(/Wastes 1 Aetherflow/);
  });
});

it("the example opener works", () => {
  const r = run(["ruin_iii", "summon_solar_bahamut", "umbral_impulse", "searing_light", "umbral_impulse", "umbral_impulse", "energy_drain", "umbral_impulse", "enkindle_solar_bahamut", "necrotize", "umbral_impulse", "sunflare", "necrotize", "umbral_impulse", "searing_flash",
    "summon_titan_ii", ...Array(4).fill(["topaz_rite", "mountain_buster"]).flat() as string[], "summon_garuda_ii", "swiftcast", "slipstream", "emerald_rite", "emerald_rite", "emerald_rite", "emerald_rite", "summon_ifrit_ii", "crimson_cyclone", "crimson_strike", "ruby_rite", "ruby_rite", "ruin_iv", "ruin_iii", "summon_bahamut"]);
  expect([problems(r), r.steps.flatMap((s) => s.warnings)]).toEqual([[], []]);
});
