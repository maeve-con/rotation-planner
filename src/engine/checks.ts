// Can an action go here? Looks both ways: at earlier uses that put it on cooldown,
// and at later uses it would put on cooldown.
import { cooldownKey, cooldownMs, hasCooldown, type SimResult, type StepResult } from "./simulate";
import type { ActionDef, InitialState, JobData, Step } from "./types";

export type Clash =
  | { why: "before"; readyMs: number }
  | { why: "after"; useMs: number };

export interface CooldownCheck {
  /** null = fine at this time. */
  at: (ms: number) => Clash | null;
  /** The closest time that works, or null if there's none. */
  nearest: (ms: number) => number | null;
  /** Every stretch where it can't go. */
  blocked: { startMs: number; endMs: number }[];
}

/** `ignore`: steps being moved, so they don't clash with themselves. */
export function cooldownCheck(job: JobData, sim: SimResult, action: ActionDef, ignore: Set<string>, initial?: InitialState): CooldownCheck {
  if (!hasCooldown(action)) return { at: () => null, nearest: (ms) => ms, blocked: [] };
  const key = cooldownKey(action), max = action.charges, recastMs = cooldownMs(action, sim.skillSpeed, job);
  const cuts = sim.cuts.filter((c) => c.key === key);
  const same = new Set(job.actions.filter((a) => cooldownKey(a) === key).map((a) => a.id));
  const uses = sim.steps.filter((s) => !s.problem && same.has(s.actionId) && !ignore.has(s.stepId)).map((s) => s.pressMs);
  const left = initial?.cooldowns.find((c) => c.key === key);
  const { windowStartMs: start, windowEndMs: end } = sim;

  const at = (ms: number): Clash | null => {
    let charges = left ? left.charges ?? max - 1 : max, rechargeAt = left ? start + left.remainingMs : 0;
    // The new one goes last among equals, so it's the one that has to give way.
    const all = [...cuts.map((c) => ({ t: c.atMs, mine: false, cut: c.ms })), ...uses.map((t) => ({ t, mine: false, cut: 0 })), { t: ms, mine: true, cut: 0 }].sort((a, b) => a.t - b.t || Number(a.mine) - Number(b.mine));
    for (const { t, mine, cut } of all) {
      while (charges < max && rechargeAt <= t) { charges++; rechargeAt += recastMs; }
      if (cut) { if (charges < max) rechargeAt -= cut; continue; }
      if (charges < 1) return mine ? { why: "before", readyMs: rechargeAt } : { why: "after", useMs: t };
      if (charges === max) rechargeAt = t + recastMs;
      charges--;
    }
    return null;
  };
  // Whether it fits can only change a whole number of recasts from another use.
  const edges = [start, end, ...(left ? [left.remainingMs + start] : [])];
  // Skills that shorten it add more: each one moves the moment it's ready.
  const shorter = cuts.length ? cuts[0]!.ms : 0, most = Math.min(cuts.length, 12);
  for (const u of uses) for (let k = -max; k <= max; k++) for (let j = 0; j <= most; j++) edges.push(u + k * recastMs - Math.sign(k) * j * shorter);
  for (const c of cuts) edges.push(c.atMs);
  const marks = [...new Set(edges)].filter((t) => t >= start && t <= end).sort((a, b) => a - b);
  const blocked: CooldownCheck["blocked"] = [];
  marks.slice(0, -1).forEach((from, i) => {
    const to = marks[i + 1]!, last = blocked.at(-1);
    if (!at((from + to) / 2)) return;
    if (last?.endMs === from) last.endMs = to;
    else blocked.push({ startMs: from, endMs: to });
  });
  const nearest = (ms: number) => (at(ms) ? marks.filter((t) => t < end && !at(t)).sort((a, b) => Math.abs(a - ms) - Math.abs(b - ms))[0] ?? null : ms);
  return { at, nearest, blocked };
}

export interface Effects {
  /** The first changed step that doesn't work where it is now. */
  own: StepResult | null;
  /** A later use of the same cooldown that this one leaves too little time for. */
  tooSoon: StepResult | null;
  /** Every other step that worked before and doesn't now. */
  broken: number;
}

/** What changing some steps does to them and to the rest of the row. */
export function effectsOf(job: JobData, before: SimResult, after: SimResult, changed: Set<string>): Effects {
  const wasBroken = new Set(before.steps.filter((s) => s.problem).map((s) => s.stepId));
  const keyOf = (s: StepResult) => { const a = job.actions.find((x) => x.id === s.actionId); return a && cooldownKey(a); };
  const keys = new Set(after.steps.filter((s) => changed.has(s.stepId)).map(keyOf));
  const others = after.steps.filter((s) => s.problem && !changed.has(s.stepId) && !wasBroken.has(s.stepId));
  return {
    own: after.steps.find((s) => s.problem && changed.has(s.stepId) && !wasBroken.has(s.stepId)) ?? null,
    tooSoon: others.find((s) => s.problem!.code === "cooldown" && keys.has(keyOf(s))) ?? null,
    broken: others.length,
  };
}

/**
 * Where something goes in the chain. A GCD goes after the weaves that are already there, so they stay with
 * the GCD they were used after. At the very start of a row, and for anything off the GCD, it's exactly `index`.
 * An unsnapped weave counts too, if it goes before the next GCD could. One that waits for later doesn't.
 */
export function slotFor(job: JobData, steps: Step[], sim: SimResult, index: number, actionId: string | undefined): number {
  const isGcd = (id: string | undefined) => job.actions.find((a) => a.id === id)?.kind === "gcd";
  if (!index || !isGcd(actionId)) return index;
  const nextGcd = Math.max(-Infinity, ...sim.steps.slice(0, index).filter((s) => !s.problem && s.recastMs).map((s) => s.pressMs + s.recastMs));
  let i = index;
  while (i < steps.length && !isGcd(steps[i]!.actionId) && (steps[i]!.atMs === undefined || sim.steps[i]!.pressMs < nextGcd)) i++;
  return i;
}

/** The same for steps being moved. Dropping them where they already are leaves them there. */
export function moveSlot(job: JobData, steps: Step[], sim: SimResult, ids: Set<string>, index: number): number {
  const mine = steps.flatMap((s, i) => (ids.has(s.id) ? [i] : []));
  return !mine.length || (index >= mine[0]! && index <= mine.at(-1)! + 1) ? index : slotFor(job, steps, sim, index, steps[mine[0]!]!.actionId);
}

/** Where a new step at this time goes in the row's order. */
export const indexAtTime = (steps: Step[], sim: SimResult, ms: number) => {
  const i = steps.findIndex((_, n) => (sim.steps[n]?.pressMs ?? 0) >= ms);
  return i < 0 ? steps.length : i;
};
