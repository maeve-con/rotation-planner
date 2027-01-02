// What a plan leaves on the table: cooldowns that sat ready, uses that would have fit, and things a
// skill gave you that you never used.
import { cooldownKey, cooldownMs, downtimes, hasCooldown, type SimResult, type StateSnapshot } from "./simulate";
import type { ActionDef, Fight, InitialState, JobData } from "./types";

/** Cooldowns shorter than this come back too often to plan around. */
const MIN_COOLDOWN_MS = 15_000;
/** Skills that also cost a gauge are limited by that instead, if their cooldown is shorter than this. */
const GAUGE_COOLDOWN_MS = 60_000;
/** Waiting for a free weave slot isn't drift. */
export const LATE_MS = 2500;
/** A use that fits with less than this to spare doesn't count as missed. Every weave slot and GCD adds up. */
const SPARE_MS = 5000;

export interface Idle { startMs: number; endMs: number; /** Without downtime. */ lateMs: number; /** The use that ended it. null = not used again. */ stepId: string | null }
export interface CooldownUse {
  key: string; action: ActionDef; recastMs: number; uses: number;
  /** The most that fit in this time, used as soon as it's ready. null = it also needs something else, such as Shoha, so that says nothing. */
  most: number | null;
  idle: Idle[]; /** All of it, added up. */ lateMs: number;
}
/** What a buff let you use. `given` and `used` count stacks if it has them. */
export interface Grant { id: string; actions: ActionDef[]; given: number; used: number; missed: UnusedBuff[] }
export interface UnusedBuff { id: string; startMs: number; endMs: number; /** Stacks left. null = never used at all. */ left: number | null; /** The skill it was for, if there's only one. */ what: string | null }

/** Worth using whenever it's ready: no mitigation, movement or potions. */
const worth = (a: ActionDef) => a.kind !== "item" && a.tone !== "utility" && a.id !== "swiftcast" && !a.effects.some((e) => e.type === "grantStatus" && e.ifShieldBreaks);
const counts = (job: JobData, a: ActionDef, skillSpeed: number) => worth(a) && hasCooldown(a) && cooldownMs(a, skillSpeed, job) >= MIN_COOLDOWN_MS;

/**
 * A skill that only works in a window another skill opens, such as Stardiver in Life of the Dragon. What counts is
 * whether it was used in there, not when. Its own cooldown is shorter than the one that opens the window.
 */
function isGranted(job: JobData, a: ActionDef, skillSpeed: number): boolean {
  return [...a.requires.map((r) => r.status), ...(a.requiresAny ?? [])].some((id) => {
    const from = job.actions.filter((x) => x.effects.some((e) => e.type === "grantStatus" && (e.status === id || e.addsStacks?.becomes === id)));
    return from.length > 0 && from.every((x) => x.id !== a.id && hasCooldown(x) && cooldownMs(x, skillSpeed, job) > (hasCooldown(a) ? cooldownMs(a, skillSpeed, job) : 0) && cooldownMs(x, skillSpeed, job) >= MIN_COOLDOWN_MS);
  });
}

/** Could it be used, apart from its cooldown? */
function payable(a: ActionDef, s: StateSnapshot, sinceMs: number): boolean {
  const up = (id: string) => s.statuses.some((x) => x.id === id && x.remainingMs > sinceMs), have = (g: string) => s.gauges[g] ?? 0;
  return a.requires.every((r) => up(r.status)) && (!a.requiresAny || a.requiresAny.some(up)) && !a.blockedBy?.some(up)
    && a.costs.every((c) => have(c.gauge) >= c.amount || (!!c.freeWith && up(c.freeWith)))
    && (!a.onlyAt || [a.onlyAt.amount].flat().includes(have(a.onlyAt.gauge))) && (!a.onlyBelow || have(a.onlyBelow.gauge) < a.onlyBelow.amount);
}

/** Every cooldown the row could use, and how long each one sat ready. Time before the first use doesn't count: openers often hold skills on purpose. */
export function cooldownUse(job: JobData, fight: Fight, sim: SimResult, initial?: InitialState): CooldownUse[] {
  const end = sim.lastActionEndMs, good = sim.steps.filter((s) => !s.problem), byId = new Map(job.actions.map((a) => [a.id, a]));
  const down = downtimes(fight, sim.windowStartMs, sim.windowEndMs);
  const fighting = (from: number, to: number) => Math.max(0, to - from) - down.reduce((n, d) => n + Math.max(0, Math.min(d.endMs, to) - Math.max(d.startMs, from)), 0);
  const groups = new Map<string, ActionDef[]>();
  for (const a of job.actions) if (counts(job, a, sim.skillSpeed) && !isGranted(job, a, sim.skillSpeed)) groups.set(cooldownKey(a), [...(groups.get(cooldownKey(a)) ?? []), a]);
  return [...groups].flatMap(([key, actions]): CooldownUse[] => {
    const recastMs = cooldownMs(actions[0]!, sim.skillSpeed, job), max = actions[0]!.charges, cuts = sim.cuts.filter((c) => c.key === key);
    const held = initial?.cooldowns.find((c) => c.key === key);
    /** As soon as it's ready and there's something to hit, from the first real use. If that came late, from the start. */
    const mostUses = (firstMs: number | null): number => {
      const from = held ? sim.windowStartMs + held.remainingMs : sim.windowStartMs;
      let t = firstMs !== null && firstMs - from < recastMs ? firstMs : Math.max(0, from), n = 0, left = held ? Math.max(1, held.charges ?? 0) : max, back = t, c = 0;
      for (;;) {
        const away = down.find((d) => t >= d.startMs && t < d.endMs);
        if (away) { t = away.endMs; continue; }
        // The time it's ready again, with anything that made it come back sooner.
        while (left < max && back <= t) { left++; back += recastMs; }
        if (left > 0) {
          if (t > end - (n ? SPARE_MS : 0)) return n;
          if (left === max) back = t + recastMs;
          left--; n++;
        }
        else {
          while (cuts[c] && cuts[c]!.atMs < back) { if (cuts[c]!.atMs >= t) back = Math.max(cuts[c]!.atMs, back - cuts[c]!.ms); c++; }
          t = back;
        }
        if (t > end) return n;
      }
    };
    const uses = good.filter((s) => { const a = byId.get(s.actionId); return !!a && cooldownKey(a) === key; });
    const limited = actions.every((a) => (a.costs.length > 0 && recastMs < GAUGE_COOLDOWN_MS) || a.onlyBelow || a.uses);
    const most = limited ? null : Math.max(uses.length, mostUses(uses[0]?.pressMs ?? null));
    if (!uses.length) return most && end - sim.windowStartMs > recastMs ? [{ key, action: actions[0]!, recastMs, uses: 0, most, idle: [], lateMs: 0 }] : [];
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
    return [{ key, action: actions.reduce((a, b) => (count(b) > count(a) ? b : a)), recastMs, uses: uses.length, most, idle, lateMs }];
  });
}

/** Skills a buff unlocks, makes free or makes stronger. */
const usersOf = (job: JobData, id: string) => job.actions.filter((a) => a.tone !== "utility" && (a.requires.some((r) => r.status === id) || a.requiresAny?.includes(id) || a.costs.some((c) => c.freeWith === id) || a.litBy?.includes(id)));

/** Everything a skill or a proc gave you to use, and what became of it. One that's still up at the end of the row isn't counted. */
export function grants(job: JobData, sim: SimResult): Grant[] {
  const good = sim.steps.filter((s) => !s.problem), out: Grant[] = [], spans = [...sim.buffs, ...sim.windows];
  for (const s of job.statuses) {
    if (s.makesInstant) continue;
    const needs = (a: ActionDef) => a.requires.some((r) => r.status === s.id) || !!a.requiresAny?.includes(s.id);
    // The ones that can't be used without it stand for the rest.
    const users = usersOf(job, s.id).sort((a, b) => Number(needs(b)) - Number(needs(a))), mine = spans.filter((b) => b.id === s.id);
    if (!users.length || !mine.length) continue;
    // A proc is for one of its skills. A window, such as Life of the Dragon or a trance, lets you use every skill made for it once.
    // What's nearly always usable, such as Shadowbringer, isn't made for it.
    const proc = (s.readyFor || ((s.maxStacks ?? 1) > 1 && !s.quiet)) && !s.damageMultiplier && !s.ground;
    const groups = proc ? [users] : [...users.filter((a) => a.costs.some((c) => c.freeWith === s.id)).length ? [users.filter((a) => a.costs.some((c) => c.freeWith === s.id))] : [], ...users.filter((a) => hasCooldown(a) && isGranted(job, a, sim.skillSpeed)).map((a) => [a])];
    for (const actions of groups) {
      const ids = new Set(actions.map((a) => a.id)), g: Grant = { id: s.id, actions, given: 0, used: 0, missed: [] };
      // One use takes every stack of some, such as Radiant Encore.
      const stacked = (s.maxStacks ?? 1) > 1 && !actions.some((a) => a.potencyByStacks);
      for (const b of mine) {
        if (b.endMs >= sim.lastActionEndMs) continue;
        // Gained again before it ended, so it was never lost. Skills that waste one that way say so themselves.
        if (mine.some((x) => x !== b && Math.abs(x.startMs - b.endMs) < 50)) continue;
        const used = good.some((x) => ids.has(x.actionId) && x.pressMs >= b.startMs && x.pressMs <= b.endMs);
        const bar = b as SimResult["buffs"][number], size = stacked ? bar.stacks ?? s.maxStacks! : 1, left = !used ? size : stacked ? bar.left ?? 0 : 0;
        g.given += size; g.used += size - left;
        if (left) g.missed.push({ id: s.id, startMs: b.startMs, endMs: b.endMs, left: used ? left : null, what: actions.length === 1 ? actions[0]!.name : null });
      }
      if (g.given) out.push(g);
    }
  }
  return out;
}

export interface Waste { cooldowns: CooldownUse[]; grants: Grant[]; /** Uses that would have fit, and ones that were given and not taken. */ missed: number; lateMs: number }
export function wasteOf(job: JobData, fight: Fight, sim: SimResult, initial?: InitialState): Waste {
  const cooldowns = cooldownUse(job, fight, sim, initial), given = grants(job, sim);
  return { cooldowns, grants: given, lateMs: cooldowns.reduce((n, c) => n + c.lateMs, 0),
    missed: cooldowns.reduce((n, c) => n + (c.uses && c.most !== null ? c.most - c.uses : 0), 0) + given.reduce((n, g) => n + g.given - g.used, 0) };
}
