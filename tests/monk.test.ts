import { describe, expect, it } from "vitest";
import { DEFAULT_GEAR, JOBS, PRESET_FIGHTS } from "../src/data";
import { bothHastes, critRate, usualGcdMs } from "../src/engine/damage";
import { simulate, tryPlace, type SimInput, SERVER_STEP_MS } from "../src/engine/simulate";
import type { InitialState } from "../src/engine/types";
import { FROM_ZERO } from "./settings";
/** An auto-attack comes at the first of the server's steps after its delay. */
const swing = (ms: number) => Math.round(Math.ceil(Math.floor(ms) / SERVER_STEP_MS) * SERVER_STEP_MS);

const job = JOBS.MNK!, gear = DEFAULT_GEAR.find((g) => g.job === "MNK")!, dummy = PRESET_FIGHTS.find((f) => f.id === "striking-dummy")!;
const input = (ids: string[], state?: Partial<InitialState>, more: Partial<SimInput> = {}): SimInput => ({
  job, fight: dummy, gear, prepullMs: 0, settings: { ...FROM_ZERO, partyBonusPct: 0 },
  steps: ids.map((x, i) => { const [actionId, at] = x.split("@"); return { id: `${i}`, actionId: actionId!, ...(at ? { atMs: +at * 1000 } : {}) }; }),
  focus: state ? { startMs: 0, endMs: dummy.durationMs, initialState: { gauges: {}, statuses: [], cooldowns: [], ...state } } : null, ...more,
});
const run = (...a: Parameters<typeof input>) => simulate(input(...a));
const problems = (r: ReturnType<typeof run>) => r.steps.flatMap((s) => (s.problem ? [`${s.actionId}: ${s.problem.text}`] : []));
const warnings = (r: ReturnType<typeof run>) => r.steps.flatMap((s) => s.warnings);
const ups = (r: ReturnType<typeof run>, i: number) => r.steps[i]!.after.statuses.map((s) => s.id).filter((s) => job.forms!.all.includes(s) || s === "formless_fist");
const potency = (r: ReturnType<typeof run>, i: number) => r.hits.find((h) => h.stepId === `${i}`)!;
const up = (...ids: string[]) => ({ statuses: ids.map((id) => ({ id, remainingMs: 30_000 })) });
const crit = critRate(gear.stats.crit);

describe("speed", () => {
  it("Greased Lightning is always on: the default sets are 1.94 and 1.93", () => {
    expect(DEFAULT_GEAR.filter((g) => g.job === "MNK" && !g.fight).map((g) => usualGcdMs(job, g.stats.skillSpeed))).toEqual([1940, 1930]);
    expect(run(["form_shift", "dragon_kick"]).steps.map((s) => s.recastMs)).toEqual([1940, 1940]);
  });
  it("Riddle of Wind halves auto-attacks on top of that, and nothing else", () => {
    expect([bothHastes(50, 20), bothHastes(0, 20), bothHastes(13, 0)]).toEqual([60, 20, 13]);
    const r = run(["dragon_kick", "riddle_of_wind", "winds_reply"]), autos = r.hits.filter((h) => h.kind === "auto").map((h) => h.snapshotMs);
    expect(autos[2]! - autos[1]!).toBe(swing(gear.weaponDelayMs * 0.4));
    expect(autos.at(-1)! - autos.at(-2)!).toBe(swing(gear.weaponDelayMs * 0.8));
    expect(r.steps[2]!.recastMs).toBe(1940);
  });
  it("Six-sided Star takes twice as long, Forbidden Meditation always 1s", () => {
    expect(run(["six_sided_star", "forbidden_meditation"], {}).steps.map((s) => s.recastMs)).toEqual([3900, 1000]);
  });
});
describe("forms", () => {
  it("each skill leads to the next form", () => {
    const r = run(["dragon_kick", "twin_snakes", "demolish", "leaping_opo", "rising_raptor", "pouncing_coeurl"]);
    expect(problems(r)).toEqual([]);
    expect([0, 1, 2].map((i) => ups(r, i))).toEqual([["raptor_form"], ["coeurl_form"], ["opo_opo_form"]]);
  });
  it("raptor and coeurl skills need their form", () => {
    expect(problems(run(["twin_snakes", "dragon_kick", "demolish"]))).toEqual(["twin_snakes: Twin Snakes needs Raptor Form", "demolish: Demolish needs Coeurl Form"]);
  });
  it("opo-opo skills in another form break it, only if you say so", () => {
    const i = input(["leaping_opo"], up("coeurl_form"));
    expect(simulate(i).steps[0]!.problem).toMatchObject({ code: "combo", canBreak: true });
    const r = simulate({ ...i, steps: [{ ...i.steps[0]!, breaksCombo: true }] });
    expect(r.steps[0]!.problem).toBeNull();
    expect(warnings(r)).toEqual(["Breaks your Coeurl Form, and has no bonus"]);
    expect(tryPlace(input([], up("coeurl_form")), 0, { id: "x", actionId: "dragon_kick" }).problem?.code).toBe("combo");
  });
  it("Dragon Kick only gives Opo-opo's Fury in opo-opo form", () => {
    expect(run(["dragon_kick"]).steps[0]!.after.gauges.opo_opo_fury).toBe(0);
    expect(run(["form_shift", "dragon_kick"]).steps[1]!.after.gauges.opo_opo_fury).toBe(1);
  });
  it("Formless Fist counts as any form and is used up by the next form skill, not by Wind's Reply", () => {
    const r = run(["winds_reply", "demolish"], up("formless_fist", "winds_rumination"));
    expect([ups(r, 0), ups(r, 1), problems(r)]).toEqual([["formless_fist"], ["opo_opo_form"], []]);
  });
  it("Fire's Reply gives Formless Fist, and wastes one that is already up", () => {
    const r = run(["fires_reply"], up("raptor_form", "fires_rumination"));
    expect([ups(r, 0), warnings(r)]).toEqual([["formless_fist"], []]);
    expect(warnings(run(["fires_reply"], up("formless_fist", "fires_rumination")))).toEqual(["Formless Fist was already up, so one is wasted"]);
  });
});
describe("Fury", () => {
  it("makes the next one stronger, and is used up", () => {
    const g = { opo_opo_fury: 1, raptor_fury: 1, coeurl_fury: 2 };
    const r = run(["leaping_opo", "rising_raptor", "pouncing_coeurl", "leaping_opo", "rising_raptor", "pouncing_coeurl"], { gauges: g, ...up("opo_opo_form") });
    const base = [260 + 200, 340 + 200, 370 + 150, 260, 340, 370 + 150];
    [1, 2, 4, 5].forEach((i) => expect(potency(r, i).potency).toBeCloseTo(base[i]!, 6));
    expect(r.steps[5]!.after.gauges).toMatchObject({ opo_opo_fury: 0, raptor_fury: 0, coeurl_fury: 0 });
  });
  it("Leaping Opo only crits for sure in form", () => {
    const hit = (s: Partial<InitialState>) => potency(run(["leaping_opo"], s), 0).damage;
    expect(hit(up("opo_opo_form"))).toBeGreaterThan(hit({}) * 1.3);
    expect(hit(up("formless_fist"))).toBe(hit(up("opo_opo_form")));
  });
  it("Demolish wastes one if you still have one", () => {
    expect(warnings(run(["demolish"], { gauges: { coeurl_fury: 1 }, ...up("coeurl_form") }))).toEqual(["Wastes 1 Coeurl's Fury (already near the cap)"]);
  });
});
describe("Perfect Balance and Masterful Blitz", () => {
  const blitz = (skills: string[], name: string, gauges = {}) => run(["perfect_balance", ...skills, name], { gauges, ...up("raptor_form") });
  it("the kinds of Beast Chakra decide which one you get", () => {
    const opo = ["dragon_kick", "leaping_opo", "dragon_kick"], all = ["dragon_kick", "twin_snakes", "demolish"], two = ["dragon_kick", "twin_snakes", "leaping_opo"];
    for (const [skills, right] of [[opo, "elixir_burst"], [all, "rising_phoenix"], [two, "celestial_revolution"]] as const) {
      for (const b of ["elixir_burst", "rising_phoenix", "celestial_revolution", "phantom_rush"]) expect(problems(blitz([...skills], b)).length, `${skills} ${b}`).toBe(b === right ? 0 : 1);
      expect(problems(blitz([...skills], "phantom_rush", { lunar_nadi: 1, solar_nadi: 1 }))).toEqual([]);
      expect(problems(blitz([...skills], right, { lunar_nadi: 1, solar_nadi: 1 }))[0]).toMatch(/replaced by Phantom Rush/);
    }
  });
  it("Nadi: Elixir Burst opens Lunar, Rising Phoenix Solar, Celestial Revolution whichever is missing, Phantom Rush uses both", () => {
    const nadi = (r: ReturnType<typeof run>) => { const g = r.steps.at(-1)!.after.gauges; return [g.lunar_nadi, g.solar_nadi]; };
    const two = ["dragon_kick", "twin_snakes", "leaping_opo"];
    expect(nadi(blitz(["dragon_kick", "leaping_opo", "dragon_kick"], "elixir_burst"))).toEqual([1, 0]);
    expect(nadi(blitz(["dragon_kick", "twin_snakes", "demolish"], "rising_phoenix"))).toEqual([0, 1]);
    expect(nadi(blitz(two, "celestial_revolution"))).toEqual([1, 0]);
    expect(nadi(blitz(two, "celestial_revolution", { lunar_nadi: 1 }))).toEqual([1, 1]);
    expect(nadi(blitz(two, "phantom_rush", { lunar_nadi: 1, solar_nadi: 1 }))).toEqual([0, 0]);
  });
  it("uses a stack per form skill, and gives Formless Fist after the blitz", () => {
    const r = blitz(["dragon_kick", "leaping_opo", "dragon_kick"], "elixir_burst");
    expect([0, 1, 2, 3].map((i) => r.steps[i]!.after.statuses.find((s) => s.id === "perfect_balance")?.stacks)).toEqual([3, 2, 1, undefined]);
    expect(ups(r, 4)).toEqual(["formless_fist"]);
    expect(r.steps[4]!.after.gauges.opo_opo_chakra).toBe(0);
  });
  it("needs combat, and no Beast Chakra or stacks left", () => {
    expect(problems(run(["perfect_balance"], undefined, { prepullMs: 3000 }))[0]).toMatch(/only be used in combat/);
    expect(problems(run(["perfect_balance", "dragon_kick", "leaping_opo", "dragon_kick", "perfect_balance"], {}))[0]).toMatch(/while you have Beast Chakra/);
    expect(problems(run(["perfect_balance", "perfect_balance"], {}))[0]).toMatch(/already up, and using it again wastes the stacks you have/);
  });
  it("Beast Chakra close 20s after the last one opened", () => {
    const at = (s: number) => problems(run(["perfect_balance", "dragon_kick", "leaping_opo", "dragon_kick", `elixir_burst@${s}`], {}));
    const last = run(["perfect_balance", "dragon_kick", "leaping_opo", "dragon_kick"], {}).steps[3]!.pressMs / 1000;
    expect(at(last + 19.9)).toEqual([]);
    // The next Perfect Balance starts a new timer.
    expect(problems(run(["perfect_balance", "dragon_kick", "leaping_opo", "dragon_kick", "elixir_burst", "perfect_balance", "dragon_kick", "leaping_opo", "dragon_kick", "elixir_burst"], {}))).toEqual([]);
    expect(at(last + 20.1)).toEqual(["elixir_burst: Elixir Burst needs 3 Beast Chakra, you have 0"]);
  });
  it("loses a Formless Fist that was up", () => {
    expect(warnings(run(["perfect_balance", "dragon_kick"], up("formless_fist")))).toEqual(["Loses Formless Fist"]);
  });
});
describe("chakra", () => {
  const chakra = (r: ReturnType<typeof run>) => r.gaugeLog.chakra!.at(-1)!.value;
  it("opens on critical hits, counted as an average", () => {
    expect(chakra(run(["dragon_kick"]))).toBeCloseTo(crit, 6);
    expect(chakra(run(["leaping_opo"], up("opo_opo_form")))).toBe(1);
    expect(chakra(run(["six_sided_star"], { gauges: { chakra: 0 } }))).toBe(0);
  });
  it("Brotherhood gives one more for each weaponskill, up to 10, and the party's share only with the party bonus", () => {
    const ids = ["brotherhood", "leaping_opo"], s = { gauges: { chakra: 5 }, ...up("opo_opo_form") };
    const alone = run(ids, s);
    expect(alone.gaugeLog.chakra!.map((x) => x.value)).toEqual([5, 6, 7]);
    const at = (r: ReturnType<typeof run>, ms: number) => r.gaugeLog.chakra!.filter((x) => x.ms <= ms).at(-1)!.value;
    expect(at(run(ids, s, { settings: FROM_ZERO }), 4_500) - at(alone, 4_500)).toBeCloseTo(4 * 0.56, 6);
  });
  it("above 5 is lost when Brotherhood ends", () => {
    const r = run(["dragon_kick@6"], { gauges: { chakra: 9 }, statuses: [{ id: "brotherhood", remainingMs: 5000 }] });
    expect(r.gaugeLog.chakra!.find((x) => x.ms === 5000)?.value).toBe(5);
  });
  it("Six-sided Star uses all of it, 80 potency each", () => {
    const r = run(["six_sided_star"], { gauges: { chakra: 3 } });
    expect(potency(r, 0).potency).toBeCloseTo(780 + 3 * 80, 6);
    expect(r.steps[0]!.after.gauges.chakra).toBe(0);
  });
  it("Forbidden Meditation gives 5 before the pull and 1 after, below 5 only", () => {
    const r = run(["forbidden_meditation", "form_shift", "dragon_kick"], undefined, { prepullMs: 5000 });
    expect([problems(r), warnings(r), r.steps[0]!.after.gauges.chakra]).toEqual([[], [`Wastes ${+crit.toFixed(1)} Chakra (already near the cap)`], 5]);
    expect(run(["forbidden_meditation"], {}).steps[0]!.after.gauges.chakra).toBe(1);
    expect(problems(run(["forbidden_meditation"], { gauges: { chakra: 5 } }))).toEqual(["forbidden_meditation: Forbidden Meditation needs less than 5 Chakra"]);
  });
  it("The Forbidden Chakra needs 5", () => {
    expect(problems(run(["dragon_kick", "forbidden_chakra"]))[0]).toMatch(/needs 5 Chakra, you have 0\.\d$/);
  });
});
it("both standard openers work from start to end", () => {
  const go = (pb: string[], first: string, second: string) => simulate(input(["forbidden_meditation", "form_shift", "dragon_kick@0", "perfect_balance", "potion", ...pb.slice(0, 2), "brotherhood", "riddle_of_fire", pb[2]!, "forbidden_chakra", "riddle_of_wind", first,
    "dragon_kick", "winds_reply", "fires_reply", "leaping_opo", "perfect_balance", "dragon_kick", "leaping_opo", "dragon_kick", second, "leaping_opo"], undefined, { prepullMs: 5000, settings: FROM_ZERO }));
  const lunar = go(["leaping_opo", "dragon_kick", "leaping_opo"], "elixir_burst", "elixir_burst"), solar = go(["twin_snakes", "demolish", "leaping_opo"], "rising_phoenix", "elixir_burst");
  expect([problems(lunar), problems(solar)]).toEqual([[], []]);
  expect(warnings(solar).filter((w) => !/Chakra/.test(w))).toEqual([]);
  expect(warnings(lunar).filter((w) => /Nadi/.test(w))).toEqual(["Wastes 1 Lunar Nadi (already near the cap)"]);
});
