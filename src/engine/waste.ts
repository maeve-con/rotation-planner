// What a plan leaves on the table: cooldowns that sat ready, and buffs that ran out unused.
import { cooldownKey, cooldownMs, downtimes, hasCooldown, type SimResult, type StateSnapshot } from "./simulate";
import type { ActionDef, Fight, InitialState, JobData } from "./types";

/** Cooldowns shorter than this come back too often to plan around. */
const MIN_COOLDOWN_MS = 15_000;
/** Waiting for a free weave slot isn't drift. */
export const LATE_MS = 2500;

export interface Idle { startMs: number; endMs: number; /** Without downtime. */ lateMs: number; /** The use that ended it. null = not used again. */ stepId: string | null }
export interface CooldownUse { key: string; action: ActionDef; recastMs: number; uses: number; idle: Idle[]; /** All of it, added up. */ lateMs: number; /** About how many more uses would have fit. Always 0 for skills that also need something else, such as Shoha. */ room: number }
export interface UnusedBuff { id: string; startMs: number; endMs: number; /** Stacks left. null = never used at all. */ left: number | null }

/** Worth using whenever it's ready: no mitigation, movement or potions. */
const counts = (a: ActionDef, skillSpeed: number) => a.kind !== "item" && a.tone !== "utility" && a.id !== "swiftcast" && hasCooldown(a) && cooldownMs(a, skillSpeed) >= MIN_COOLDOWN_MS && !a.effects.some((e) => e.type === "grantStatus" && e.ifShieldBreaks);

/** Could it be used, apart from its cooldown? */
function payable(a: ActionDef, s: StateSnapshot, sinceMs: number): boolean {
  const up = (id: string) => s.statuses.some((x) => x.id === id && x.remainingMs > sinceMs), have = (g: string) => s.gauges[g] ?? 0;
  return a.requires.every((r) => up(r.status)) && (!a.requiresAny || a.requiresAny.some(up)) && !a.blockedBy?.some(up)
    && a.costs.every((c) => have(c.gauge) >= c.amount || (!!c.freeWith && up(c.freeWith)))
    && (!a.onlyAt || [a.onlyAt.amount].flat().includes(have(a.onlyAt.gauge))) && (!a.onlyBelow || have(a.onlyBelow.gauge) < a.onlyBelow.amount);
}

/** Every cooldown the row uses, and how long each one sat ready. Time before the first use doesn't count: openers often hold skills on purpose. */
export function cooldownUse(job: JobData, fight: Fight, sim: SimResult, initial?: InitialState): CooldownUse[] {
  const end = sim.lastActionEndMs, good = sim.steps.filter((s) => !s.problem), byId = new Map(job.actions.map((a) => [a.id, a]));
  const down = downtimes(fight, sim.windowStartMs, sim.windowEndMs);
  const fighting = (from: number, to: number) => Math.max(0, to - from) - down.reduce((n, d) => n + Math.max(0, Math.min(d.endMs, to) - Math.max(d.startMs, from)), 0);
  const groups = new Map<string, ActionDef[]>();
  for (const a of job.actions) if (counts(a, sim.skillSpeed)) groups.set(cooldownKey(a), [...(groups.get(cooldownKey(a)) ?? []), a]);
  return [...groups].flatMap(([key, actions]): CooldownUse[] => {
    const uses = good.filter((s) => { const a = byId.get(s.actionId); return !!a && cooldownKey(a) === key; });
    if (!uses.length) return [];
    const recastMs = cooldownMs(actions[0]!, sim.skillSpeed), max = actions[0]!.charges, cuts = sim.cuts.filter((c) => c.key === key);
    const held = initial?.cooldowns.find((c) => c.key === key);
    let charges = held ? held.charges ?? max - 1 : max, rechargeAt = held ? sim.windowStartMs + held.remainingMs : 0, cut = 0;
    const idle: Idle[] = [];
    /** Brings charges up to this moment. Returns when the last one came back, if they're all there. */
    const until = (t: number): number | null => {
      while (charges < max) {
        const next = cuts[cut];
        if (next && next.atMs <= t && next.atMs < rechargeAt) { rechargeAt = Math.max(next.atMs, rechargeAt - next.ms); cut++; continue; }
        if (rechargeAt > t) return null;
        charges++;
        if (charges < max) rechargeAt += recastMs;
      }
      while (cuts[cut] && cuts[cut]!.atMs <= t) cut++;
      return rechargeAt;
    };
    const note = (ready: number, to: number, stepId: string | null) => {
      // Only from when it could be paid for. Checked after each action, because that's when it changes.
      const at = good.filter((s) => s.pressMs <= to && s.stepId !== stepId), from = at.findLast((s) => s.pressMs <= ready);
      const since = [...(from ? [from] : []), ...at.filter((s) => s.pressMs > ready)];
      let start: number | null = null;
      for (const s of since) {
        const t = Math.max(ready, s.pressMs), ok = actions.some((a) => payable(a, s.after, t - s.pressMs));
        if (ok && start === null) start = t;
        else if (!ok) start = null;
      }
      if (start === null || to <= start) return;
      const lateMs = fighting(start, to);
      if (lateMs >= LATE_MS) idle.push({ startMs: start, endMs: to, lateMs, stepId });
    };
    uses.forEach((s, i) => {
      const ready = until(s.pressMs);
      if (i && ready !== null) note(ready, s.pressMs, s.stepId);
      if (charges === max) rechargeAt = s.pressMs + recastMs;
      // Logs can be a little off, so a skill can come just before PPDP thinks it's ready.
      if (charges > 0) charges--; else rechargeAt += recastMs;
    });
    const ready = until(end);
    if (ready !== null) note(ready, end, null);
    const lateMs = idle.reduce((n, x) => n + x.lateMs, 0), count = (a: ActionDef) => uses.filter((s) => s.actionId === a.id).length;
    return [{ key, action: actions.reduce((a, b) => (count(b) > count(a) ? b : a)), recastMs, uses: uses.length, idle, lateMs, room: actions.some((a) => a.costs.length || a.requires.length || a.requiresAny || a.onlyAt) ? 0 : Math.floor(lateMs / recastMs) }];
  });
}

/** Skills a buff unlocks, makes free or makes stronger. */
const usersOf = (job: JobData, id: string) => job.actions.filter((a) => a.tone !== "utility" && (a.requires.some((r) => r.status === id) || a.requiresAny?.includes(id) || a.costs.some((c) => c.freeWith === id) || a.litBy?.includes(id)));

/** Buffs that ended without being used, or with stacks left. One that's still up at the end of the row isn't counted. */
export function unusedBuffs(job: JobData, sim: SimResult): UnusedBuff[] {
  const good = sim.steps.filter((s) => !s.problem);
  return sim.buffs.flatMap((b): UnusedBuff[] => {
    const def = job.statuses.find((s) => s.id === b.id), users = new Set(usersOf(job, b.id).map((a) => a.id));
    if (!def || !users.size || def.damageMultiplier || def.ground || def.makesInstant || b.endMs >= sim.lastActionEndMs) return [];
    // Gained again before it ended, so it was never lost. Skills that waste one that way say so themselves.
    if (sim.buffs.some((x) => x !== b && x.id === b.id && Math.abs(x.startMs - b.endMs) < 50)) return [];
    const used = good.some((s) => users.has(s.actionId) && s.pressMs >= b.startMs && s.pressMs <= b.endMs);
    if (!used) return [{ id: b.id, startMs: b.startMs, endMs: b.endMs, left: null }];
    return b.left ? [{ id: b.id, startMs: b.startMs, endMs: b.endMs, left: b.left }] : [];
  });
}
