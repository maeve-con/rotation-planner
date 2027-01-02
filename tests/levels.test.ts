// Fights below level 100: what changes, and that plans survive it.
import { describe, expect, it } from "vitest";
import { DEFAULT_GEAR, defaultGear, fitToLevel, GEAR_LIBRARY, gearFor, jobAt, JOBS, PRESET_FIGHTS, withRealLevel } from "../src/data";
import { damageModel, LEVELS, recastWithSpeed } from "../src/engine/damage";
import { syncedSet } from "../src/engine/gear";
import { simulate } from "../src/engine/simulate";
import type { Fight, Plan } from "../src/engine/types";
import { newPlan } from "../src/state";
import { merge, evaluate } from "../tools/level-text.mjs";
import { DEFAULT_SETTINGS } from "./settings";

const dummy = PRESET_FIGHTS.find((f) => f.id === "striking-dummy")!;
const run = (code: string, level: number, ids: string[], { gauges = {}, statuses = [] as string[] } = {}) => {
  const job = jobAt(code, level), fight = PRESET_FIGHTS.find((f) => f.levelSync === level && f.itemLevelSync)!;
  const gear = syncedSet(GEAR_LIBRARY[code]!, job, DEFAULT_GEAR.find((g) => g.id === defaultGear(code, fight.id))!, fight.itemLevelSync);
  return simulate({ job, fight: dummy, gear, steps: ids.map((actionId, i) => ({ id: `${i}`, actionId })), prepullMs: 0, settings: DEFAULT_SETTINGS,
    focus: { startMs: 0, endMs: 240_000, initialState: { gauges, statuses: statuses.map((id) => ({ id, remainingMs: 30_000, stacks: 1 })), cooldowns: [], combos: [] } } });
};
const problems = (r: ReturnType<typeof run>) => r.steps.flatMap((s) => (s.problem ? [s.problem.text] : []));

describe("formulas", () => {
  it("use the values of the level", () => {
    const stats = { main: 1000, crit: 800, determination: 800, directHit: 364, skillSpeed: 800, tenacity: 364 }, gear = { ...DEFAULT_GEAR.find((g) => g.job === "DRG")!, stats, weaponDamage: 90, build: undefined };
    const at = (lv: number) => damageModel(gear, jobAt("DRG", lv), 0), drg = at(70);
    // By hand, level 70: attack 125 * (1000 - 292) / 292 -> 4.03, determination 79 -> 1.079, weapon 292 * 115 / 1000 + 90 -> 1.23.
    const attack = (Math.floor((125 * (1000 - 292)) / 292) + 100) / 100, det = (1000 + Math.floor((140 * (800 - 292)) / 900)) / 1000, weapon = Math.floor((292 * 115) / 1000 + 90) / 100;
    expect(drg.roll(1000, "direct").base).toBe(Math.floor(Math.floor(Math.floor(1000 * attack + 1e-7) * det + 1e-7) * weapon + 1e-7));
    expect(drg.roll(1000, "direct").crit[0]).toBe(Math.floor((200 * (800 - 364)) / 900 + 50) / 1000);
    expect(recastWithSpeed(2500, 800, 0, LEVELS[70])).toBe(2340);
    expect(jobAt("DRK", 70).stats.attackPowerModifier).toBe(105);
    expect([jobAt("DRK", 90).stats.pet!.attackPowerModifier, jobAt("SMN", 80).stats.attackPowerModifier]).toEqual([195, 165]);
  });
});

describe("rules below level 100", () => {
  it("DRK: Delirium makes Bloodspiller free and gives its MP back", () => {
    for (const lv of [90, 80, 70]) {
      const r = run("DRK", lv, ["delirium", "bloodspiller", "bloodspiller", "bloodspiller", "bloodspiller"], { gauges: { mp: 0, blood: 0 } });
      expect(r.steps.map((s) => !!s.problem)).toEqual([false, false, false, false, true]);
      // Blood Weapon gives 10 Blood each. Only what's free leaves it there.
      expect(r.steps[3]!.after.gauges.blood).toBe(30);
    }
    expect(JOBS.DRK!.actions.find((a) => a.id === "bloodspiller")!.blockedBy).toEqual(["delirium"]);
  });
  it("DRK: Living Shadow has each level's own attacks", () => {
    const list = (lv: number) => jobAt("DRK", lv).actions.find((a) => a.id === "living_shadow")?.summon!.actions.map((a) => `${a.name} ${a.potency}`);
    expect(list(80)).toEqual(["Abyssal Drain 340", "Shadowstride 0", "Flood of Shadow 340", "Edge of Shadow 340", "Bloodspiller 340", "Carve and Spit 340"]);
    expect([list(90)![2], list(90)![5], list(70)]).toEqual(["Shadowbringer 570", "Carve and Spit 420", undefined]);
  });
  it("GNB: Bloodfest gives 2 cartridges at 80, and the gauge holds 2, or 4 with it", () => {
    const r = run("GNB", 80, ["bloodfest"], { gauges: { cartridges: 2 } });
    expect([problems(r), r.steps[0]!.after.gauges.cartridges]).toEqual([[], 4]);
  });
  it("RPR: Gluttony gives two Soul Reavers below 96, and there's no Enshroud at 70", () => {
    const r = run("RPR", 90, ["gluttony", "gibbet", "gallows", "gibbet"], { gauges: { soul: 50, shroud: 0 } });
    expect(r.steps.map((s) => !!s.problem)).toEqual([false, false, false, true]);
    expect([jobAt("RPR", 70).gauges.map((g) => g.id), jobAt("RPR", 70).actions.some((a) => a.id === "enshroud")]).toEqual([["soul"], false]);
  });
  it("VPR: Reawaken has four generations at 90 and then ends", () => {
    const r = run("VPR", 90, ["reawaken", "first_generation", "second_generation", "third_generation", "fourth_generation", "steel_fangs"], { gauges: { offerings: 50 } });
    expect(problems(r)).toEqual([]);
  });
  it("MNK: 80% of critical hits open a chakra at 70, and it's 15% faster instead of 20%", () => {
    const made = (lv: number) => run("MNK", lv, ["bootshine"], { statuses: ["opo_opo_form"] }).steps[0]!.after.gauges.chakra;
    expect([made(80), made(70)]).toEqual([1, 0.8]);
    expect([jobAt("MNK", 80).haste, jobAt("MNK", 70).haste]).toEqual([20, 15]);
  });
  it("NIN: Trick Attack does what Kunai's Bane does later", () => {
    const r = run("NIN", 70, ["suiton", "trick_attack", "spinning_edge"]), plain = run("NIN", 70, ["suiton", "spinning_edge"]);
    expect(problems(r)).toEqual([]);
    const hit = (x: typeof r) => x.hits.find((h) => h.name === "Spinning Edge")!.damage;
    expect(hit(r) / hit(plain)).toBeCloseTo(1.1, 6);
  });
  it("PCT: two creatures until 96, then Mog, and back to the pom", () => {
    const r = run("PCT", 80, ["pom_muse", "wing_motif", "winged_muse", "mog_of_the_ages", "pom_motif"], { statuses: ["pom_motif"] });
    expect(problems(r)).toEqual([]);
  });
  it("SMN: Bahamut and Phoenix take turns at 80, and only Bahamut is left at 70", () => {
    // Apart from the minute between them.
    const order = (lv: number, ids: string[]) => problems(run("SMN", lv, ids)).filter((p) => !/cooldown/.test(p));
    expect(order(80, ["summon_bahamut", "summon_phoenix"])).toEqual([]);
    expect(order(90, ["summon_phoenix"])).toHaveLength(1);
    expect(order(70, ["summon_bahamut", "summon_bahamut"])).toEqual([]);
  });
  it("BLM: two Polyglots at 80, one at 70, and no Paradox or Astral Soul", () => {
    expect([90, 80, 70].map((lv) => jobAt("BLM", lv).gauges.find((g) => g.id === "polyglot")!.max)).toEqual([2, 2, 1]);
    const r = run("BLM", 80, ["fire_iii", "fire_iv", "fire_iv", "fire_iv", "despair", "blizzard_iii", "blizzard_iv", "fire_iii"], { gauges: { mp: 10_000 } });
    expect(problems(r)).toEqual([]);
  });
  it("BRD: no Soul Voice and no Army's Muse at 70", () => {
    const r = run("BRD", 70, ["armys_paeon", "heavy_shot", "the_wanderers_minuet", "heavy_shot"]);
    expect([problems(r), r.buffs.some((b) => b.id === "armys_muse"), jobAt("BRD", 70).gauges.map((g) => g.id)]).toEqual([[], false, ["repertoire"]]);
  });
  it("MCH: the Rook grows with the Battery it got", () => {
    const at = (battery: number) => run("MCH", 70, ["rook_autoturret", "drill", "heated_split_shot", "heated_slug_shot", "heated_clean_shot", "heated_split_shot", "heated_slug_shot"], { gauges: { battery, heat: 0 } }).hits.filter((h) => /Volley|Overload/.test(h.name));
    expect(at(50).map((h) => h.potency)).toEqual([35, 35, 35, 35, 35, 160]);
    expect(at(100).map((h) => h.potency)).toEqual([70, 70, 70, 70, 70, 320]);
    // From a UCoB log: when each one lands after the press.
    const rook = run("MCH", 70, ["rook_autoturret", "drill", "heated_split_shot", "heated_slug_shot", "heated_clean_shot", "heated_split_shot", "heated_slug_shot"], { gauges: { battery: 50, heat: 0 } }), press = rook.steps[0]!.pressMs;
    rook.hits.filter((h) => /Volley|Overload/.test(h.name)).forEach((h, i) => expect(Math.abs(h.impactMs - press - [3270, 4870, 6480, 8090, 9700, 10_270][i]!)).toBeLessThan(40));
  });
});

describe("plans and logs", () => {
  it("knows UWU and UCoB by what FF Logs calls them", () => {
    const log = (name: string) => withRealLevel({ ...PRESET_FIGHTS[0]!, id: "log-x-1", source: "log", name: `${name} (log, fight 3)`, levelSync: 100, itemLevelSync: undefined });
    expect([log("The Ultima Weapon"), log("Bahamut Prime"), log("The Epic of Alexander"), log("living liquid / liquid hand / ... ")].map((f) => [f.name, f.levelSync, f.itemLevelSync])).toEqual([["The Weapon's Refrain (log, fight 3)", 70, 375], ["The Unending Coil of Bahamut (log, fight 3)", 70, 345], ["The Epic of Alexander (log, fight 3)", 80, 475], ["The Epic of Alexander (log, fight 3)", 80, 475]]);
    expect(log("living liquid / someone else").levelSync).toBe(100);
  });
  const plan = (code: string, fightId: string, ids: string[]): Plan => { const p = newPlan(fightId, defaultGear(code, fightId), "7.5", code); return { ...p, rows: [{ ...p.rows[0]!, steps: ids.map((actionId, i) => ({ id: `${i}`, actionId })) }] }; };
  const ids = (p: Plan) => p.rows[0]!.steps.map((s) => s.actionId);
  it("swaps skills for what they're called at that level, and back", () => {
    const top = plan("DRK", "umad", ["edge_of_shadow", "souleater", "disesteem"]), low = fitToLevel(top, 70);
    expect(ids(low)).toEqual(["edge_of_darkness", "souleater", "disesteem"]);
    expect(ids(fitToLevel(low, 100))).toEqual(ids(top));
    expect(fitToLevel(top, 100)).toBe(top);
    expect(ids(fitToLevel(plan("SMN", "umad", ["summon_ifrit_ii", "ruby_rite", "tri_disaster", "necrotize"]), 70))).toEqual(["summon_ifrit", "ruby_ruin_iii", "outburst", "fester"]);
    expect(ids(fitToLevel(plan("BLM", "umad", ["fire_iii", "high_thunder"]), 80))).toEqual(["fire_iii", "thunder_iii"]);
    expect(ids(fitToLevel(plan("BLM", "tea", ["fire"]), 100))).toEqual(["fire"]);
  });
  it("says so when a skill doesn't exist at that level", () => {
    expect(problems(run("DRK", 70, ["disesteem"]))).toEqual(["Disesteem isn't available at level 70"]);
  });
  it("knows which level a log of an old fight is", () => {
    const log = { ...dummy, id: "log-x-3", source: "log", name: "The Weapon's Refrain (Ultimate) (log, fight 3)", levelSync: 100, itemLevelSync: undefined } as Fight, real = withRealLevel(log);
    expect([real.levelSync, real.itemLevelSync, gearFor("DRK", log)]).toEqual([70, 375, "drk-uwu-best"]);
    const other = { ...log, name: "Some Savage Fight (log, fight 1)" };
    expect([withRealLevel(other), gearFor("DRK", other)]).toEqual([other, defaultGear("DRK", other.id)]);
  });
});

describe("the game's text at a level", () => {
  const text = "potency of <If(Equal(PlayerParameter(68),32))><If(GreaterThanOrEqualTo(PlayerParameter(72),94))>300<Else/><If(GreaterThanOrEqualTo(PlayerParameter(72),84))>180<Else/>150</If></If><Else/>150</If>.";
  it("is worked out for the job and level", () => {
    expect([100, 90, 80].map((lv) => evaluate(text, 32, lv))).toEqual(["potency of 300.", "potency of 180.", "potency of 150."]);
    expect(evaluate(text, 21, 100)).toBe("potency of 150.");
  });
  it("gets today's numbers from the other table, and says when it can't", () => {
    expect(merge("1", "potency of 500. Duration: 15s", "15초 540")).toBe("potency of 540. Duration: 15s");
    const off: string[] = [];
    merge("1", "potency of 500", "540, 90", off);
    expect(off).toHaveLength(1);
  });
});
