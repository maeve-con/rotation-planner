// Built-in fights are stored at their longest. This shortens the phases that end
// when the boss dies, and moves everything after them earlier.
import type { Fight, Plan } from "./types";

/** A kill can't be set earlier than this into a phase, or later if the boss can't die yet. */
export const MIN_KILL_MS = 30_000;
export type KillTimes = NonNullable<Plan["killTimes"]>;

export const killablePhases = (fight: Fight) => fight.phases.flatMap((p) => (p.latestKillMs === undefined ? [] : [{ id: p.id, name: p.name, longestMs: p.latestKillMs - p.startMs, usualMs: (p.usualKillMs ?? p.latestKillMs) - p.startMs, earliestMs: Math.min(p.latestKillMs - p.startMs, p.earliestKillMs === undefined ? MIN_KILL_MS : p.earliestKillMs - p.startMs) }]));

/** Kill times are measured from the start of their phase, so changing one never changes another. */
export function withKillTimes(fight: Fight, killTimes: KillTimes = {}): Fight {
  let out = fight;
  for (const { id, longestMs, usualMs, earliestMs } of killablePhases(fight)) {
    const wanted = killTimes[id] ?? usualMs;
    if (wanted >= longestMs) continue;
    const phase = out.phases.find((p) => p.id === id)!;
    const latest = phase.latestKillMs!, kill = phase.startMs + Math.max(earliestMs, wanted);
    const move = (t: number) => (t <= kill ? t : t < latest ? kill : t - (latest - kill));
    // Anything that would only have happened after the kill ends up with no length.
    const spans = <T extends { startMs: number; endMs: number }>(list: T[]) => list.map((s) => ({ ...s, startMs: move(s.startMs), endMs: move(s.endMs) })).filter((s) => s.endMs > s.startMs);
    out = {
      ...out,
      durationMs: move(out.durationMs),
      phases: spans(out.phases).map((p) => (p.latestKillMs === undefined ? p : { ...p, latestKillMs: move(p.latestKillMs), ...(p.usualKillMs === undefined ? {} : { usualKillMs: move(p.usualKillMs) }), ...(p.earliestKillMs === undefined ? {} : { earliestKillMs: move(p.earliestKillMs) }) })),
      targets: out.targets.map((t) => ({ ...t, targetable: spans(t.targetable) })),
      bossCasts: spans(out.bossCasts),
      ...(out.locks ? { locks: spans(out.locks) } : {}),
      ...(out.freezes ? { freezes: spans(out.freezes) } : {}),
    };
  }
  return out;
}

/** Keeps a moment at the same place in its phase when kill times change. */
export function moveWithPhase(t: number, from: Fight, to: Fight): number {
  if (t >= from.durationMs) return to.durationMs;
  const i = from.phases.findLastIndex((p) => p.startMs <= t);
  const a = from.phases[i], b = to.phases[i];
  return a && b ? Math.min(b.endMs, b.startMs + t - a.startMs) : t;
}

export function setKillTime(plan: Plan, fight: Fight, phaseId: string, killMs: number | null): Plan {
  const { [phaseId]: _, ...rest } = plan.killTimes ?? {};
  const phase = killablePhases(fight).find((p) => p.id === phaseId);
  if (!phase) return plan;
  // The same time to the second as the usual one means the usual one.
  const usual = killMs === null || Math.floor(killMs / 1000) === Math.floor(phase.usualMs / 1000);
  const killTimes = usual ? rest : { ...rest, [phaseId]: Math.max(phase.earliestMs, Math.min(phase.longestMs, Math.round(killMs))) };
  const before = withKillTimes(fight, plan.killTimes), after = withKillTimes(fight, killTimes);
  const { killTimes: _old, ...rest2 } = plan;
  // Unsnapped actions and party buffs stay at the same place in their phase.
  const base = { ...rest2, rows: plan.rows.map((r) => ({ ...r, steps: r.steps.map((s) => (s.atMs === undefined ? s : { ...s, atMs: moveWithPhase(s.atMs, before, after) })), ...(r.party ? { party: r.party.map((u) => ({ ...u, atMs: moveWithPhase(u.atMs, before, after) })) } : {}) })) };
  const next: Plan = Object.keys(killTimes).length ? { ...base, killTimes } : base;
  if (!plan.focus) return next;
  const startMs = moveWithPhase(plan.focus.startMs, before, after), endMs = moveWithPhase(plan.focus.endMs, before, after);
  // A section that would now be entirely after the kill goes back to the whole fight.
  return { ...next, focus: endMs > startMs ? { ...plan.focus, startMs, endMs } : null };
}
