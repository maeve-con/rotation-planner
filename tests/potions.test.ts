import { describe, expect, it } from "vitest";
import data from "../data/potions.json";
import { DEFAULT_GEAR, JOBS, PRESET_FIGHTS } from "../src/data";
import { damageModel } from "../src/engine/damage";
import { simulate } from "../src/engine/simulate";
import { DEFAULT_SETTINGS } from "./settings";
import { MAIN_STAT, withPotion } from "../src/potions";
import { newest } from "../tools/build-potions.mjs";
import { GEAR_CLASS } from "../tools/gear-class.mjs";

const dummy = PRESET_FIGHTS.find((f) => f.id === "striking-dummy")!;
const gearOf = (job: string) => DEFAULT_GEAR.find((g) => g.job === job)!;
const run = (job: string, ids: string[], prepullMs = 0, gear = gearOf(job)) => simulate({
  job: JOBS[job]!, fight: dummy, gear, prepullMs, focus: null, settings: DEFAULT_SETTINGS,
  steps: ids.map((x, i) => { const [actionId, at] = x.split("@"); return { id: `${i}`, actionId: actionId!, ...(at ? { atMs: +at * 1000 } : {}) }; }),
});
const hitOf = (r: ReturnType<typeof run>, id: number) => r.hits.filter((h) => h.stepId === `${id}`);

describe("potions", () => {
  it("every job gets one, for its own main stat", () => {
    const want: Record<string, string> = { fending: "Strength", maiming: "Strength", striking: "Strength", scouting: "Dexterity", aiming: "Dexterity", casting: "Intelligence", healing: "Mind" };
    expect(Object.keys(MAIN_STAT).sort()).toEqual(Object.keys(GEAR_CLASS).sort());
    for (const [gearClass, stat] of Object.entries(want)) {
      const job = withPotion({ ...JOBS.DRK!, gearClass, actions: [], statuses: [] });
      expect(job.actions.map((a) => a.name)).toEqual([expect.stringMatching(new RegExp(`of ${stat}$`))]);
    }
    for (const j of Object.values(JOBS)) expect(j.actions.filter((a) => a.kind === "item")).toHaveLength(1);
  });
  it("adds 10% of strength, up to the limit", () => {
    const g = gearOf("DRK"), job = JOBS.DRK!, { max } = data.potions.strength;
    const strength = damageModel(g, job, 5).main;
    expect(damageModel(g, job, 5, { percent: 10, max }).main).toBe(strength + max);
    const low = { ...g, stats: { ...g.stats, main: 4946 } }; // synced, as in FRU: 5% party bonus, then 10%
    expect(damageModel(low, job, 5, { percent: 10, max }).main).toBe(5193 + 519);
  });
  it("lasts 30s and comes back after 4:30", () => {
    const r = run("DRK", ["hard_slash", "potion", "syphon_strike", "potion@270", "potion@271.5"]);
    expect(r.buffs.filter((b) => b.id === "medicated").map((b) => b.endMs - b.startMs)).toEqual([30_625, 30_625]);
    expect(r.steps[3]!.problem?.text).toMatch(/cooldown for another/);
    expect(r.steps[4]!.problem).toBeNull();
    expect(hitOf(r, 2)[0]!.damage).toBeGreaterThan(hitOf(run("DRK", ["hard_slash", "syphon_strike"]), 1)[0]!.damage * 1.05);
    expect(hitOf(r, 0)[0]!.damage).toBe(hitOf(run("DRK", ["hard_slash"]), 0)[0]!.damage);
  });
  it("can be used before the pull, and doesn't break a combo", () => {
    const r = run("DRK", ["potion@-2", "hard_slash", "potion", "syphon_strike"], 5000);
    expect(r.steps.map((s) => s.problem?.code ?? null)).toEqual([null, null, "cooldown", null]);
    expect(r.steps[3]!.inCombo).toBe(true);
  });
  it("damage over time keeps it, and a pet gets it live", () => {
    const dot = (ids: string[]) => run("DRK", ids).hits.filter((h) => h.kind === "tick" && h.stepId !== null);
    const [plain, pot] = [dot(["hard_slash", "salted_earth"]), dot(["hard_slash", "potion", "salted_earth"])];
    expect(pot.every((h, i) => h.damage > plain[i]!.damage)).toBe(true);
    const pet = run("DRK", ["hard_slash", "living_shadow", "potion@10"]).hits.filter((h) => h.kind === "pet"), was = run("DRK", ["hard_slash", "living_shadow"]).hits.filter((h) => h.kind === "pet");
    expect(pet.length).toBe(was.length);
    pet.forEach((h, i) => (h.snapshotMs > 10_000 ? expect(h.damage).toBeGreaterThan(was[i]!.damage) : expect(h.damage).toBe(was[i]!.damage)));
  });
  it("picks the newest grade, and stops if one is missing", () => {
    const row = (o: Record<string, string>) => (k: string) => o[k] ?? "0";
    const item = (id: string, ilvl: string, act: string) => row({ "#": id, Name: `Pot ${id}`, LevelItem: ilvl, ItemAction: act, CanBeHq: "True", Icon: "1", Cooldowns: "300" });
    const acts = ["1", "2", "4", "5"].map((s) => row({ "#": s, "Data[0]": "49", "DataHQ[1]": s, "DataHQ[2]": "30" }));
    const foods = ["1", "2", "4", "5"].map((s) => row({ "#": s, "BaseParam[0]": s, "IsRelative[0]": "True", "ValueHQ[0]": "10", "MaxHQ[0]": "600" }));
    const status = [row({ "#": "49", Icon: "9" })], items = [item("10", "700", "1"), item("11", "800", "1"), item("12", "750", "1"), item("13", "800", "2"), item("14", "800", "4"), item("15", "800", "5")];
    expect(newest(items, acts, foods, status).potions.strength).toMatchObject({ gameId: 11, max: 600, recastMs: 270_000 });
    expect(() => newest(items.slice(0, 3), acts, foods, status)).toThrow(/dexterity, intelligence, mind/);
  });
});
