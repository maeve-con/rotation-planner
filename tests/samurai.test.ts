import { describe, expect, it } from "vitest";
import { DEFAULT_GEAR, JOBS, PRESET_FIGHTS } from "../src/data";
import { critMultiplier, critRate, usualGcdMs } from "../src/engine/damage";
import { simulate, tryPlace, type SimInput, SERVER_STEP_MS } from "../src/engine/simulate";
import type { InitialState, Step } from "../src/engine/types";
import { FROM_ZERO } from "./settings";
/** An auto-attack comes at the first of the server's steps after its delay. */
const swing = (ms: number) => Math.round(Math.ceil(Math.floor(ms) / SERVER_STEP_MS) * SERVER_STEP_MS);

const job = JOBS.SAM!, gear = DEFAULT_GEAR.find((g) => g.job === "SAM")!, dummy = PRESET_FIGHTS.find((f) => f.id === "striking-dummy")!;
const input = (ids: string[], state?: Partial<InitialState>, patch: Record<number, Partial<Step>> = {}): SimInput => ({
  job, fight: dummy, gear, prepullMs: 0, settings: FROM_ZERO,
  steps: ids.map((x, i) => { const [actionId, at] = x.split("@"); return { id: `${i}`, actionId: actionId!, ...(at ? { atMs: +at * 1000 } : {}), ...patch[i] }; }),
  focus: state ? { startMs: 0, endMs: dummy.durationMs, initialState: { gauges: {}, statuses: [], cooldowns: [], ...state } } : null,
});
const run = (...a: Parameters<typeof input>) => simulate(input(...a));
const problems = (r: ReturnType<typeof run>) => r.steps.flatMap((s) => (s.problem ? [`${s.actionId}: ${s.problem.text}`] : []));
const has = (r: ReturnType<typeof run>, i: number, s: string) => r.steps[i]!.after.statuses.find((x) => x.id === s);
const all = { setsu: 1, getsu: 1, ka: 1 };

describe("Fuka", () => {
  it("comes back from Kasha on the last Meikyo Shisui stack too", () => {
    const r = run(["meikyo_shisui", "gekko", "gekko", "kasha"]);
    expect([!!has(r, 2, "fuka"), !!has(r, 3, "fuka"), has(r, 3, "meikyo_shisui")]).toEqual([false, true, undefined]);
    expect(has(run(["meikyo_shisui", "kasha", "kasha", "gekko"]), 3, "fugetsu")).toBeTruthy();
  });
  it("makes GCDs, casts and auto-attacks 13% shorter, from the next one on", () => {
    expect(usualGcdMs(job, gear.stats.skillSpeed)).toBe(2140);
    const r = run(["gyofu", "shifu", "kasha", "higanbana", "gyofu"]);
    expect(r.steps.map((s) => s.recastMs)).toEqual([2470, 2470, 2140, 2140, 2140]);
    expect(r.steps[4]!.pressMs - r.steps[3]!.pressMs).toBe(2140);
    const autos = r.hits.filter((h) => h.kind === "auto").map((h) => h.snapshotMs);
    expect(autos.at(5)! - autos.at(4)!).toBe(swing(gear.weaponDelayMs * 0.87));
    expect(autos[1]! - autos[0]!).toBe(swing(gear.weaponDelayMs));
  });
  it("a cast bar stops the auto-attack timer until it locks in", () => {
    const gaps = (r: ReturnType<typeof run>) => { const a = r.hits.filter((h) => h.kind === "auto").map((h) => h.snapshotMs); return a.slice(1).map((x, i) => x - a[i]!); };
    const r = run(["gyofu", "shifu", "kasha", "higanbana", "gyofu"]), cast = r.steps[3]!.castMs;
    expect(cast).toBeGreaterThan(1000);
    expect(Math.max(...gaps(r))).toBeCloseTo(swing(gear.weaponDelayMs * 0.87) + cast - 500 + SERVER_STEP_MS, -1);
  });
  it("a GCD this short has no room for two Shintens", () => {
    const s = { gauges: { kenki: 100 }, statuses: [{ id: "fuka", remainingMs: 40_000 }] };
    expect(run(["gyofu", "hissatsu_shinten", "hissatsu_shinten"], s).steps[2]!.problem?.code).toBe("cooldown");
  });
});
describe("Sen", () => {
  it("each iaijutsu needs its exact number, and uses all of them", () => {
    const r = run(["higanbana", "tenka_goken", "midare_setsugekka", "kaeshi_setsugekka", "kaeshi_setsugekka"], { gauges: all });
    expect(problems(r)).toEqual(["higanbana: Higanbana needs exactly 1 Sen, you have 3", "tenka_goken: Tenka Goken needs exactly 2 Sen, you have 3", "kaeshi_setsugekka: Kaeshi: Setsugekka needs Kaeshi Setsugekka Ready"]);
    expect(r.steps[2]!.after.gauges).toMatchObject({ setsu: 0, getsu: 0, ka: 0, meditation: 1 });
  });
  it("a second one of the same is wasted, with a warning", () => {
    expect(run(["gyofu", "yukikaze", "gyofu", "yukikaze"]).steps[3]!.warnings).toEqual(["Wastes 1 Setsu (already near the cap)"]);
  });
  it("Hagakure turns each into 10 Kenki", () => {
    const r = run(["hagakure", "hagakure"], { gauges: all });
    expect(r.steps[0]!.after.gauges).toMatchObject({ kenki: 30, setsu: 0 });
    expect(run(["hagakure"]).steps[0]!.problem?.text).toBe("Hagakure needs at least 1 Sen, you have 0");
  });
  it("a new iaijutsu takes the place of a Kaeshi you didn't use", () => {
    const r = run(["tenka_goken"], { gauges: { setsu: 1, ka: 1 }, statuses: [{ id: "kaeshi_setsugekka_ready", remainingMs: 20_000 }] });
    expect([has(r, 0, "kaeshi_setsugekka_ready"), !!has(r, 0, "kaeshi_goken_ready"), r.steps[0]!.warnings]).toEqual([undefined, true, ["Loses Kaeshi Setsugekka Ready"]]);
  });
});
describe("Meikyo Shisui", () => {
  it("frees three combo skills, grants Fugetsu and Fuka, and turns Midare into Tendo", () => {
    const r = run(["meikyo_shisui", "gekko", "kasha", "yukikaze", "tendo_setsugekka", "tendo_kaeshi_setsugekka", "gekko"]);
    expect(problems(r)).toEqual(["gekko: Gekko must follow Jinpu"]);
    expect([!!has(r, 1, "fugetsu"), !!has(r, 2, "fuka"), has(r, 3, "meikyo_shisui")]).toEqual([true, true, undefined]);
    expect(r.steps[3]!.after.gauges).toMatchObject({ setsu: 1, getsu: 1, ka: 1 });
    expect(run(["meikyo_shisui", "midare_setsugekka"], { gauges: all }).steps[1]!.problem?.text).toMatch(/replaced/);
  });
  it("doesn't bring the rest of the combo along when you click Gekko", () => {
    const i = input(["meikyo_shisui"]);
    expect(tryPlace(i, 1, { id: "x", actionId: "gekko" })).toMatchObject({ problem: null, fill: [] });
    expect(tryPlace(input([]), 0, { id: "x", actionId: "gekko" }).fill.map((a) => a.id)).toEqual(["gyofu", "jinpu"]);
  });
  it("in a normal combo Gekko grants no Fugetsu of its own", () => {
    const r = run(["gyofu", "jinpu", "gekko"]);
    expect(has(r, 2, "fugetsu")!.remainingMs).toBeLessThan(40_000);
  });
  it("iaijutsu, Enpi and Ogi Namikiri don't use a stack", () => {
    const r = run(["meikyo_shisui", "enpi", "tendo_setsugekka", "gekko"], { gauges: all });
    expect([1, 2, 3].map((i) => has(r, i, "meikyo_shisui")!.stacks)).toEqual([3, 3, 2]);
  });
  it("Gyofu and Fuko aren't allowed until the stacks are gone", () => {
    const r = run(["meikyo_shisui", "gyofu", "gekko", "kasha", "yukikaze", "gyofu"]);
    expect(problems(r)).toEqual(["gyofu: Gyofu during Meikyo Shisui wastes a stack, so PPDP doesn't allow it"]);
    expect(has(r, 2, "meikyo_shisui")!.stacks).toBe(2);
    expect(problems(run(["meikyo_shisui", "fuko", "mangetsu", "oka", "mangetsu", "fuko"]))).toEqual(["fuko: Fuko during Meikyo Shisui wastes a stack, so PPDP doesn't allow it"]);
  });
});
describe("Samurai's other rules", () => {
  it("Midare always crits, but isn't a sure direct hit", () => {
    const c = gear.stats.crit, r = run(["midare_setsugekka"], { gauges: all });
    expect(r.hits.find((h) => h.stepId === "0")!.potency).toBeCloseTo((680 * critMultiplier(c)) / (1 + critRate(c) * (critMultiplier(c) - 1)), 6);
  });
  it("Higanbana: 20 ticks that start half a second before the cast ends, with the buffs from then", () => {
    const r = run(["higanbana"], { gauges: { ka: 1 } }), ticks = r.hits.filter((h) => h.kind === "tick");
    expect([ticks.length, ticks[0]!.snapshotMs]).toEqual([20, 800]);
    expect(r.buffs.find((b) => b.id === "higanbana")!.startMs).toBe(800);
  });
  it("Ikishoten opens Ogi Namikiri, its Kaeshi, and Zanshin", () => {
    const r = run(["gyofu", "ikishoten", "ogi_namikiri", "zanshin", "kaeshi_namikiri", "ogi_namikiri"]);
    expect(problems(r)).toEqual(["ogi_namikiri: Ogi Namikiri needs Ogi Namikiri Ready"]);
    expect(r.steps[3]!.after.gauges.kenki).toBe(5);
  });
  it("Shoha needs three Meditation, and only iaijutsu and Ogi Namikiri give it", () => {
    const r = run(["ogi_namikiri", "kaeshi_namikiri", "shoha"], { gauges: { meditation: 1 }, statuses: [{ id: "ogi_namikiri_ready", remainingMs: 20_000 }] });
    expect(problems(r)).toEqual(["shoha: Shoha needs 3 Meditation, you have 2"]);
  });
  it("Meditate pays every 3s until your next action", () => {
    const rested = run(["gyofu", "meditate", "gyofu@30"]), cut = run(["gyofu", "meditate", "enpi@9"]);
    expect(rested.steps[2]!.after.gauges).toMatchObject({ kenki: 55, meditation: 3 });
    expect(cut.steps[2]!.after.gauges).toMatchObject({ kenki: 35, meditation: 2 });
    expect(cut.steps[1]!.warnings).toEqual(["Cut short: 3 ticks were left when you used Enpi"]);
  });
  it("Tengentsu gives Kenki only if you're hit", () => {
    const kenki = (shieldBreaks?: boolean) => run(["gyofu", "tengentsu", "gyofu"], undefined, { 1: { shieldBreaks } }).steps[2]!.after.gauges.kenki;
    expect([kenki(), kenki(false)]).toEqual([15, 5]);
  });
  it("an opener with every burst skill works", () => {
    expect(problems(run(["meikyo_shisui", "gekko", "potion", "kasha", "ikishoten", "yukikaze", "tendo_setsugekka", "hissatsu_senei", "tendo_kaeshi_setsugekka", "meikyo_shisui", "gekko", "zanshin", "higanbana", "ogi_namikiri", "shoha", "kaeshi_namikiri", "kasha", "hissatsu_shinten", "gekko", "gyofu", "yukikaze", "tendo_setsugekka", "tendo_kaeshi_setsugekka"]))).toEqual([]);
  });
});
