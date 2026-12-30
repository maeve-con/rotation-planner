import { describe, expect, it } from "vitest";
import { PRESET_FIGHTS } from "../src/data";
import { cleaveWindows, nextPhaseChange } from "../src/engine/simulate";
import { killablePhases, MIN_KILL_MS, withKillTimes } from "../src/engine/killTimes";

const ultimates = PRESET_FIGHTS.filter((f) => f.category === "ultimate");
const get = (id: string) => ultimates.find((f) => f.id === id)!;

describe("built-in Ultimates", () => {
  it.each(ultimates.map((f) => [f.id, f] as const))("%s: phases and enemies line up", (_, f) => {
    f.phases.forEach((p, i) => expect(p.startMs).toBe(i ? f.phases[i - 1]!.endMs : 0));
    expect(f.phases.at(-1)!.endMs).toBe(f.durationMs);
    for (const t of f.targets) t.targetable.forEach((w, i) => {
      expect(w.endMs, `${t.name} ${w.startMs}`).toBeGreaterThan(w.startMs);
      if (i) expect(w.startMs, t.name).toBeGreaterThanOrEqual(t.targetable[i - 1]!.endMs);
      const p = f.phases.find((x) => w.startMs >= x.startMs && w.startMs < x.endMs)!;
      expect(w.endMs, `${t.name} stays inside ${p.name}`).toBeLessThanOrEqual(p.latestKillMs ?? p.endMs);
    });
    for (const k of killablePhases(f)) { expect(k.earliestMs).toBeGreaterThanOrEqual(MIN_KILL_MS); expect(k.usualMs).toBeGreaterThanOrEqual(k.earliestMs); expect(k.usualMs).toBeLessThanOrEqual(k.longestMs); }
  });
  // How long each log was. The template has to end at the same moment with that group's kill times.
  it.each([["fru", 1_115_591], ["top", 1_111_085], ["dsr", 1_048_269], ["tea", 981_397], ["uwu", 795_926]] as const)("%s ends when its log did", (id, ms) => {
    expect(Math.abs(withKillTimes(get(id)).durationMs - ms)).toBeLessThan(1500);
  });
  it("FRU P4 can only end after the second Morn Afah", () => {
    const f = get("fru"), p4 = f.phases.find((p) => p.id === "p4")!, afah = f.bossCasts.filter((c) => c.name === "Morn Afah").at(-1)!;
    const k = killablePhases(f).find((p) => p.id === "p4")!;
    expect(Math.abs(k.earliestMs - (afah.endMs - p4.startMs))).toBeLessThan(500);
    const early = withKillTimes(f, { p4: 60_000 }), left = Math.max(...early.targets.flatMap((t) => t.targetable).filter((w) => w.startMs < early.phases.find((p) => p.id === "p5")!.startMs).map((w) => w.endMs));
    expect(left - early.phases.find((p) => p.id === "p4")!.startMs).toBe(k.earliestMs);
  });
  it("TOP P2: both bosses can be hit until Packet Filter, then for two GCDs after Limitless Synergy", () => {
    const f = get("top"), p2 = f.phases[1]!, w = cleaveWindows(f, p2.startMs, p2.endMs);
    expect(w.map((x) => Math.round((x.endMs - x.startMs) / 100) / 10)).toEqual([expect.closeTo(4.7, 0), 5]);
    const synergy = f.bossCasts.find((c) => c.name === "Limitless Synergy")!;
    expect(Math.abs(w[1]!.startMs - synergy.endMs)).toBeLessThan(500);
  });
  it("debuffs stay on Ultima when she comes back after Suppression, but not on a new boss", () => {
    const f = get("uwu"), at = (id: string) => f.phases.find((p) => p.id === id)!.startMs;
    expect(nextPhaseChange(f, at("p5") + 1)).toBe(Infinity);
    expect(nextPhaseChange(f, at("p2") + 1)).toBe(at("p3"));
  });
});
