import { describe, expect, it } from "vitest";
import { PRESET_FIGHTS } from "../src/data";
import { killablePhases, moveWithPhase, setKillTime, withKillTimes } from "../src/engine/killTimes";
import { cleaveWindows, downtimes } from "../src/engine/simulate";
import { FightSchema, PlanSchema } from "../src/engine/types";
import { repairPlan } from "../src/repair";
import { newPlan } from "../src/state";
import { buildTemplate, clockOffset, parseTimeline } from "../tools/template.mjs";

const umad = PRESET_FIGHTS.find((f) => f.id === "umad")!;
/** As the app shows it before any kill time is set. */
const shown = withKillTimes(umad);
const phase = (f: typeof umad, id: string) => f.phases.find((p) => p.id === id)!;

const longest = (id: string) => killablePhases(umad).find((p) => p.id === id)!.longestMs;

describe("UMAD", () => {
  it("only P3 and P5 can end early, and the times match the sources", () => {
    expect(killablePhases(umad).map((p) => p.id)).toEqual(["p3", "p5"]);
    // P5 lasts until Kefka leaves, 4.4s after the enrage goes off. In P3 the first boss must
    // die by 5:01.5, which starts a 10s enrage on the second.
    expect(Math.abs(longest("p5") - 224_800)).toBeLessThan(300);
    expect(Math.abs(longest("p3") - 311_500)).toBeLessThan(300);
    expect(Math.abs(killablePhases(umad)[0]!.usualMs - 301_500)).toBeLessThan(300);
    const last = umad.bossCasts.at(-1)!;
    expect(last.name).toBe("Forsaken Null");
    expect(umad.durationMs - last.endMs).toBe(4400);
    // From Thaliak's page: P2 starts at 3:28, P2 Kefka leaves 2:52 later.
    expect(Math.round(phase(umad, "p2").startMs / 1000)).toBe(208);
    const p2 = umad.targets[0]!.targetable[1]!;
    expect(Math.abs(p2.endMs - p2.startMs - 172_500)).toBeLessThan(300);
  });
  it("after 5:01.5 in P3 only the second boss is left", () => {
    const end = (f: typeof umad, name: string) => f.targets.find((t) => t.name === name)!.targetable[0]!.endMs - phase(f, "p3").startMs;
    expect(end(shown, "Chaos")).toBe(end(shown, "Exdeath"));
    expect(end(umad, "Exdeath") - end(umad, "Chaos")).toBe(10_000);
    expect(umad.bossCasts.some((c) => c.name === "Meteor" && c.endMs === phase(umad, "p3").latestKillMs)).toBe(true);
    expect(phase(umad, "p4").startMs - phase(shown, "p4").startMs).toBe(10_000);
  });
  it("two bosses only in P3, in two stretches", () => {
    expect(cleaveWindows(umad, 0, umad.durationMs).map((c) => c.enemies)).toEqual([2, 2]);
  });
});

describe("kill times", () => {
  it("an earlier P3 kill moves everything after it, and nothing before it", () => {
    const f = withKillTimes(umad, { p3: longest("p3") - 20_000 });
    expect(() => FightSchema.parse(f)).not.toThrow();
    expect(phase(f, "p3").startMs).toBe(phase(umad, "p3").startMs);
    for (const id of ["p4", "p5"]) expect(phase(f, id).startMs).toBe(phase(umad, id).startMs - 20_000);
    expect(f.durationMs).toBe(umad.durationMs - 20_000);
    // The gap after the kill keeps its length, and P5's own limit moves with it.
    const gap = (x: typeof umad) => downtimes(x, phase(x, "p3").startMs, phase(x, "p4").startMs + 1000).map((d) => d.endMs - d.startMs);
    expect(gap(f)).toEqual(gap(umad));
    expect(killablePhases(f)[1]!.longestMs).toBe(longest("p5"));
    expect(f.targets.flatMap((t) => t.targetable).filter((w) => w.startMs === phase(f, "p3").startMs).map((w) => w.endMs - w.startMs)).toEqual([longest("p3") - 20_000, longest("p3") - 20_000]);
  });
  it("both can be set, limits are kept, and other phases are ignored", () => {
    const f = withKillTimes(umad, { p3: longest("p3") - 20_000, p5: longest("p5") - 20_000, p4: 1000 });
    expect(f.durationMs).toBe(umad.durationMs - 40_000);
    expect(withKillTimes(umad, { p3: 999_999 })).toBe(umad);
    expect(shown.durationMs).toBe(umad.durationMs - 10_000);
    expect(killablePhases(withKillTimes(umad, { p3: 1 }))[0]!.longestMs).toBe(killablePhases(umad)[0]!.earliestMs);
    f.bossCasts.forEach((c) => expect(c.endMs > c.startMs && c.endMs <= f.durationMs).toBe(true));
  });
  it("a focused section stays with its phase", () => {
    const p4 = phase(shown, "p4"), focus = { startMs: p4.startMs + 5000, endMs: p4.endMs, initialState: { gauges: {}, statuses: [], cooldowns: [] } };
    const plan = setKillTime({ ...newPlan("umad", "x", "7.5"), focus }, umad, "p3", longest("p3") - 20_000);
    expect(plan.focus).toMatchObject({ startMs: focus.startMs - 10_000, endMs: focus.endMs - 10_000 });
    expect(() => PlanSchema.parse(plan)).not.toThrow();
    // Back to the usual time: nothing left in the plan, and the section is where it was.
    const back = setKillTime(plan, umad, "p3", null);
    const late = setKillTime(plan, umad, "p3", 999_999);
    expect(late.killTimes).toEqual({ p3: longest("p3") });
    expect(setKillTime(late, umad, "p3", 301_000).killTimes).toBeUndefined();
    expect(back.killTimes).toBeUndefined();
    expect(back.focus).toMatchObject({ startMs: focus.startMs, endMs: focus.endMs });
    expect(moveWithPhase(shown.durationMs, shown, withKillTimes(umad, { p5: 100_000 }))).toBe(shown.durationMs - (longest("p5") - 100_000));
  });
  it("plans on the old made-up timings open on the real ones", () => {
    expect(repairPlan({ ...newPlan("umad-placeholder", "x", "7.5") }).fightId).toBe("umad");
  });
});

describe("building a fight", () => {
  const text = ['0.0 "--sync--" InCombat {}', '10.0 "Slam" Ability { id: "A1" }', '20.0 "--untargetable--"', '25.0 "--targetable--"', '30.0 "--untargetable?--"', '# 31.0 "Hidden" Ability { id: "A9" }', '100.0 "--targetable--"', '110.0 "Slam 2" Ability { id: "A1" }', '150.0 "--sync--" StartsUsing { id: "B1" }', '160.0 "Doom (Enrage)" Ability { id: "B1" }'].join("\n");
  const recipe = { id: "x", name: "X", note: "", levelSync: 100, phases: [{ id: "p1", name: "One", from: 0, to: 40, enemies: ["Boss"] }, { id: "p2", name: "Two", from: 100, to: 160, endsOnKill: true, enemies: ["Boss"] }] };
  const log = {
    phases: [{ id: "p1", startMs: 0, endMs: 51_000 }, { id: "p2", startMs: 51_000, endMs: 96_000 }],
    targets: [{ targetable: [{ startMs: 0, endMs: 41_000 }, { startMs: 51_000, endMs: 96_000 }] }],
    bossCasts: [{ name: "Slam", startMs: 8000, endMs: 11_000 }, { name: "Slam", startMs: 58_000, endMs: 61_000 }],
  };
  it("lines the clocks up, keeps time away, and adds the casts after the kill", () => {
    const { fight, report } = buildTemplate(recipe, text, log);
    expect(() => FightSchema.parse(fight)).not.toThrow();
    // The log's clock starts 1s early in phase one.
    expect(report.map((r: { offsetMs: number }) => r.offsetMs)).toEqual([-1000, 0]);
    expect(fight.phases.map((p: { startMs: number; endMs: number }) => [p.startMs, p.endMs])).toEqual([[0, 50_000], [50_000, 110_000]]);
    expect(fight.targets[0].targetable.map((w: { startMs: number; endMs: number }) => [w.startMs, w.endMs])).toEqual([[0, 20_000], [25_000, 40_000], [50_000, 110_000]]);
    expect(fight.bossCasts.at(-1)).toEqual({ name: "Doom", startMs: 100_000, endMs: 110_000 });
  });
  it("skips lines that are commented out, and says when the log is too short", () => {
    expect(parseTimeline(text).some((l: { name: string }) => l.name === "Hidden")).toBe(false);
    expect(clockOffset([], [], 0)).toEqual({ offsetMs: 0, matched: 0 });
    expect(() => buildTemplate(recipe, text, { ...log, phases: log.phases.slice(0, 1) })).toThrow(/Use a kill log/);
  });
});
