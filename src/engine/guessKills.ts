// Works out likely kill times from your own group's pulls. Every pull that got past a phase says
// exactly when that boss died. If too few did, wipes say how much of the boss was gone by then.
import { killablePhases } from "./killTimes";
import type { Fight } from "./types";

/** One pull, as FF Logs saw it. Times are from the pull. No names. */
export interface Pull { key: string; kill: boolean; durationMs: number; /** HP the boss had left, in percent. */ bossPercent: number | null; phases: { name: string; startMs: number }[] }
/** Times are from the start of the phase. */
export interface Guess { fastMs: number; expectedMs: number; slowMs: number; /** Pulls it's based on. */ count: number; /** kills: measured. wipes: worked out from the boss's HP. */ from: "kills" | "wipes" }

/** With fewer kills than this, wipes help out. */
const ENOUGH = 3;
/** A wipe only counts once this much of the boss is gone, and after this long. Early damage says little about the rest. */
const MIN_GONE = 0.4, MIN_UP_MS = 60_000;

const plain = (s: string) => s.toLowerCase().replace(/\(ultimate\)/g, "").replace(/^the /, "").replace(/[^a-z0-9]/g, "");
/** FF Logs names these two after their last boss. */
const LOG_NAMES: Record<string, string> = { [plain("The Ultima Weapon")]: plain("The Weapon's Refrain"), [plain("Bahamut Prime")]: plain("The Unending Coil of Bahamut") };
const known = (name: string) => LOG_NAMES[plain(name)] ?? plain(name);
export const sameFight = (a: string, b: string) => known(a) === known(b);
/** Whether a name from FF Logs is this fight. Some reports have a list of enemies there instead, such as "living liquid / liquid hand / ...". */
export const isFight = (fight: Pick<Fight, "name" | "targets">, name: string) => {
  const enemies = name.includes(" / ") ? name.split(" / ").map(plain).filter(Boolean) : [];
  return sameFight(fight.name, name) || (enemies.length > 1 && enemies.every((e) => fight.targets.some((t) => plain(t.name) === e)));
};

/** Where each of PPDP's phases is in a pull. By name first, or by order if there are just as many. */
function match(fight: Fight, pulls: Pull[]): (pull: Pull, phase: number) => number {
  const longest = pulls.reduce<Pull["phases"]>((a, p) => (p.phases.length > a.length ? p.phases : a), []);
  const known = longest.filter((p) => fight.phases.some((f) => plain(f.name) === plain(p.name))).length;
  if (known) return (pull, i) => pull.phases.findIndex((p) => plain(p.name) === plain(fight.phases[i]!.name));
  const inOrder = longest.length === fight.phases.length;
  return (pull, i) => (inOrder && i < pull.phases.length ? i : -1);
}

/** The value this far through a sorted list, between 0 and 1. */
const at = (sorted: number[], share: number) => { const i = (sorted.length - 1) * share, lo = Math.floor(i); return sorted[lo]! + (sorted[Math.ceil(i)]! - sorted[lo]!) * (i - lo); };

/** Missing = no pull says anything about that phase. */
export function guessKills(fight: Fight, pulls: Pull[]): Record<string, Guess> {
  const find = match(fight, pulls), out: Record<string, Guess> = {};
  for (const { id, earliestMs } of killablePhases(fight)) {
    const i = fight.phases.findIndex((p) => p.id === id), phase = fight.phases[i]!, next = fight.phases[i + 1];
    /** From the kill to the next phase always takes the same time. */
    const after = phase.endMs - phase.latestKillMs!;
    const up = fight.targets.flatMap((t) => t.targetable).map((w) => ({ startMs: Math.max(0, w.startMs - phase.startMs), endMs: Math.min(phase.latestKillMs!, w.endMs) - phase.startMs })).filter((w) => w.endMs > w.startMs);
    // With two bosses, one percentage doesn't say enough.
    const alone = fight.targets.filter((t) => t.targetable.some((w) => w.startMs < phase.latestKillMs! && w.endMs > phase.startMs)).length === 1;
    const upBy = (ms: number) => up.reduce((n, w) => n + Math.max(0, Math.min(ms, w.endMs) - w.startMs), 0);
    const kills: number[] = [], wipes: number[] = [];
    for (const pull of pulls) {
      const here = find(pull, i);
      if (here < 0) continue;
      const start = pull.phases[here]!.startMs, then = pull.phases[here + 1];
      if (then) {
        // Only if it's really the phase PPDP has next. Otherwise the gap in between isn't known.
        if (next && find(pull, i + 1) === here + 1) kills.push(then.startMs - start - after);
      } else if (pull.kill && !next) kills.push(pull.durationMs - start);
      else if (!pull.kill && alone && pull.bossPercent !== null) {
        const gone = 1 - pull.bossPercent / 100, done = upBy(pull.durationMs - start);
        if (gone < MIN_GONE || gone >= 1 || done < MIN_UP_MS) continue;
        let left = done / gone;
        const last = up.find((w) => { const len = w.endMs - w.startMs; if (left <= len) return true; left -= len; return false; });
        // Slower than the latest kill there is: it counts as that.
        wipes.push(last ? last.startMs + left : phase.latestKillMs! - phase.startMs);
      }
    }
    const real = kills.length >= ENOUGH || (kills.length > 0 && !wipes.length), list = (real ? kills : [...kills, ...wipes]).map((v) => Math.max(earliestMs, Math.min(phase.latestKillMs! - phase.startMs, v))).sort((a, b) => a - b);
    if (!list.length) continue;
    const few = list.length < 5;
    out[id] = { fastMs: Math.round(at(list, few ? 0 : 0.2)), expectedMs: Math.round(at(list, 0.5)), slowMs: Math.round(at(list, few ? 1 : 0.8)), count: list.length, from: real ? "kills" : "wipes" };
  }
  return out;
}
