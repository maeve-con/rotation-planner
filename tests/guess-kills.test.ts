import { describe, expect, it } from "vitest";
import { PRESET_FIGHTS } from "../src/data";
import { guessKills, sameFight, type Pull } from "../src/engine/guessKills";
import { killablePhases } from "../src/engine/killTimes";

const umad = PRESET_FIGHTS.find((f) => f.id === "umad")!;
const NAMES = umad.phases.map((p) => p.name);
/** From a real log: P1 takes 208.8s, P2 219.6s and P4 163.4s. P3 goes on for 4.454s after the kill. */
const pull = (key: string, p3: number, p5: number, more: Partial<Pull> = {}): Pull => {
  const starts = [0, 208_800, 428_400, 428_400 + p3 + 4454, 428_400 + p3 + 4454 + 163_400];
  return { key, kill: true, durationMs: starts[4]! + p5, bossPercent: 0, phases: starts.map((startMs, i) => ({ name: NAMES[i]!, startMs })), ...more };
};
const short = (p: Pull, phases: number, durationMs: number, bossPercent: number): Pull => ({ ...p, kill: false, phases: p.phases.slice(0, phases), durationMs, bossPercent });

describe("kill times from your own pulls", () => {
  it("one kill gives its own times back", () => {
    const g = guessKills(umad, [pull("a", 299_000, 216_000)]);
    expect(g.p3).toEqual({ fastMs: 299_000, expectedMs: 299_000, slowMs: 299_000, count: 1, from: "kills" });
    expect(g.p5!.expectedMs).toBe(216_000);
  });
  it("a wipe still counts for the phases it got past", () => {
    const g = guessKills(umad, [298, 300, 303].map((s, i) => { const p = pull(`${i}`, s * 1000, 0); return short(p, 4, p.phases[3]!.startMs + 50_000, 80); }));
    expect(g.p3).toMatchObject({ fastMs: 298_000, expectedMs: 300_000, slowMs: 303_000, count: 3, from: "kills" });
    expect(g.p5).toBeUndefined();
  });
  it("with enough pulls, the fastest and slowest fifth don't set fast and slow", () => {
    const g = guessKills(umad, [293, 298, 299, 300, 301, 311].map((s, i) => pull(`${i}`, s * 1000, 216_000)));
    expect(g.p3).toMatchObject({ fastMs: 298_000, expectedMs: 299_500, slowMs: 301_000, count: 6 });
  });
  it("without a kill, it goes by how much of the boss was gone", () => {
    const p = pull("a", 300_000, 0), last = p.phases[4]!.startMs;
    const g = guessKills(umad, [short(p, 5, last + 110_000, 50)]);
    expect(g.p5).toMatchObject({ count: 1, from: "wipes" });
    expect(Math.abs(g.p5!.expectedMs - 220_000)).toBeLessThan(3000);
    // Too early to say anything.
    expect(guessKills(umad, [short(p, 5, last + 70_000, 75)]).p5).toBeUndefined();
  });
  it("three kills are enough to stop going by wipes", () => {
    const p = pull("w", 300_000, 0), wipe = short(p, 5, p.phases[4]!.startMs + 110_000, 10);
    expect(guessKills(umad, [pull("a", 300_000, 210_000), pull("b", 300_000, 214_000), pull("c", 300_000, 218_000), wipe]).p5).toMatchObject({ expectedMs: 214_000, count: 3, from: "kills" });
  });
  it("stays within what the fight allows", () => {
    const g = guessKills(umad, [pull("a", 250_000, 400_000)]), [p3, p5] = killablePhases(umad);
    expect([g.p3!.expectedMs, g.p5!.expectedMs]).toEqual([p3!.earliestMs, p5!.longestMs]);
  });
  it("if FF Logs names phases another way, it goes by order, but only if there are just as many", () => {
    const rename = (p: Pull): Pull => ({ ...p, phases: p.phases.map((x, i) => ({ ...x, name: `Phase ${i + 1}` })) }), p = rename(pull("a", 299_000, 216_000));
    expect(guessKills(umad, [p]).p3!.expectedMs).toBe(299_000);
    expect(guessKills(umad, [{ ...p, phases: p.phases.slice(1) }])).toEqual({});
  });
  it("knows a fight by its name, with or without (Ultimate)", () => {
    expect(sameFight("The Omega Protocol (Ultimate)", "The Omega Protocol")).toBe(true);
    expect(sameFight("Futures Rewritten", "Dancing Mad")).toBe(false);
    // What FF Logs calls UWU and UCoB.
    expect([sameFight("The Ultima Weapon", "The Weapon's Refrain"), sameFight("The Unending Coil of Bahamut", "Bahamut Prime")]).toEqual([true, true]);
  });
});
