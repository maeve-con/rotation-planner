// Turns an ordered list of steps into times, resources, hits and totals.
// Pure: same input, same output. No UI, storage or network code belongs here.
import { bothHastes, critRate as baseCritRate, damageModel, fl, levelOf, recastWithSpeed, type HitKind, type HitRules, type Roll } from "./damage";
import type { PartyWindow } from "./partyBuffs";
import { SHIELD_BREAK_MS, type ActionDef, type Fight, type GearSet, type InitialState, type JobData, type StatusDef, type Step } from "./types";

export interface Settings {
  /** Added to every animation lock, for ping and server delay. */
  extraLockMs: number;
  partyBonusPct: number;
  /** When the first hit of the fight lands. The first GCD goes off early enough for that. null: it's pressed at 0:00. Left out: the usual. */
  pullHitMs?: number | null;
  /** Shows the party's buffs and counts them. Off unless you turn it on. */
  partyBuffs?: boolean;
}
export const MAX_PULL_HIT_MS = 200;
export const DEFAULT_SETTINGS: Settings = { extraLockMs: 25, partyBonusPct: 5, pullHitMs: 100 };

export interface SimInput {
  job: JobData;
  fight: Fight;
  gear: GearSet;
  steps: Step[];
  prepullMs: number;
  /** null = the whole fight. */
  focus: { startMs: number; endMs: number; initialState: InitialState } | null;
  settings: Settings;
  /** The party's buffs, or nothing while they're turned off. */
  party?: PartyWindow[];
  /** How often each kind of proc happens, in percent, instead of the usual. */
  procs?: Record<string, number>;
  /**
   * These steps come from a log, so they really happened. Each goes at its own time, and one that
   * breaks a rule is still used. What PPDP thinks is wrong with it ends up in `disagrees`.
   */
  happened?: boolean;
}

/**
 * Double weaving one oGCD, such as two Edges of Shadow. If its cooldown is this
 * short and the player's GCD is slow enough, the second use waits the fraction
 * of a second it needs instead of being refused.
 */
/** A pet only follows hits that land this long after it's summoned. From The Balance. */
const PET_SEARCH_MS = 750;
/** Longer than any normal wait for a GCD, so it was left empty on purpose. */
const EMPTY_MS = 3000;
/** Each mudra, and the GCD after a ninjutsu. During Ten Chi Jin the first two are quicker. None of it changes with speed. */
const MUDRA_MS = 500, NINJUTSU_MS = 1500, CHAIN_MS = 1000;
/** A cast locks in, and its hit starts on its way, this long before the bar ends. From then on you can move. */
export const SLIDECAST_MS = 500;
/** Times in a log are when the server saw a press, so a cooldown can look this much too short. */
const LOG_SLACK_MS = 150;
const castLocks = (castMs: number) => Math.max(0, castMs - SLIDECAST_MS);
export const REPEAT_WEAVE = { maxRecastMs: 1500, minGcdMs: 2400 };

export type Problem =
  | { code: "cooldown"; text: string; readyAtMs: number }
  /** canBreak: works if the step is allowed to break the combo. */
  | { code: "combo"; text: string; canBreak?: boolean }
  | { code: "no-target" | "resource" | "requirement" | "after-end" | "unknown-action"; text: string };

export interface StateSnapshot {
  gauges: Record<string, number>;
  statuses: { id: string; remainingMs: number; stacks: number }[];
}

export interface StepResult {
  stepId: string;
  actionId: string;
  pressMs: number;
  /** When the next action can be pressed. */
  freeMs: number;
  /** GCDs only: length of this GCD. */
  recastMs: number;
  /** How long its cast bar is. 0 = instant. */
  castMs: number;
  /** The buff that made it instant. */
  instantFrom?: string;
  /** GCDs only: time the GCD sat ready because of weaving. */
  clipMs: number;
  /** GCDs only: time spent waiting for a target. */
  targetWaitMs: number;
  /** Unsnapped only: empty time it holds open before itself. */
  heldMs: number;
  problem: Problem | null;
  /** From a log only: rules it broke, though it really happened. */
  disagrees?: Problem[];
  /** From a log only: how long before PPDP thought it was possible. */
  earlyMs?: number | undefined;
  warnings: string[];
  inCombo: boolean;
  /** Most enemies this could hurt when it lands. For a DoT, the best of its ticks. */
  maxTargets: number;
  after: StateSnapshot;
  /** The skill has a chance to do something, and how likely that really is (0 to 1). */
  chance?: { id: string; p: number; /** What the plan counts on. */ got: number };
  /** A song's chances that came up so far, and how many it has in all. */
  rolls?: { count: number; p: number; ticks: { ms: number; got: boolean }[] };
}

export interface Hit {
  stepId: string | null;
  name: string;
  kind: HitKind;
  snapshotMs: number;
  impactMs: number;
  /** After combo, extra targets, buffs, potions, and anything that makes critical hits more likely or certain. */
  potency: number;
  damage: number;
  /** The damage without the party's buffs. */
  alone: number;
  /** What made it stronger: the job's own buffs by status, and the party's by buff. */
  boosts: { own: string[]; party: string[] };
  ghosted: boolean;
  /** What luck can change. `each`: every enemy hit, as a share of the plain damage. They crit separately. */
  roll: Roll & { each: number[] };
}

/** A chance the plan relies on. `p`: how likely it really is. `got`: how many the plan counts on. */
export interface Chance { id: string; p: number; tries: number; got: number }

export interface SimResult {
  steps: StepResult[];
  hits: Hit[];
  windowStartMs: number;
  windowEndMs: number;
  /** End of the last GCD or action, capped to the window. */
  lastActionEndMs: number;
  /** Each gauge's value from the moment it changed, for drawing. */
  gaugeLog: Record<string, { ms: number; value: number }[]>;
  /** Each use of a pet, with what it does when. */
  pets: PetWindow[];
  skillSpeed: number;
  /** The party's buffs that were counted. */
  party: PartyWindow[];
  chances: Chance[];
  /** Times when a skill took time off another cooldown. */
  cuts: { key: string; atMs: number; ms: number }[];
  /**
   * When each status with a colour was up. It ends early when it's used up. `away`: parts of
   * a debuff with no boss to hurt. `usedMs`: when the skill it unlocks was used, if that didn't end it.
   */
  /** Buffs without a bar that some skill needs, and when they were up. */
  windows: { id: string; startMs: number; endMs: number }[];
  buffs: { id: string; startMs: number; endMs: number; usedMs?: number; /** Stacks left when its time ran out. */ left?: number; /** The most it had. Only for buffs with stacks. */ stacks?: number; away?: { startMs: number; endMs: number }[] }[];
}

export interface PetAction {
  name: string;
  iconId: number;
  potency: number;
  aoe: boolean;
  /** null: the pet left before getting to it. */
  startMs: number | null;
  /** Hits nothing, or never happens. Always false for actions that do no damage. */
  lost: boolean;
  targets: number;
  maxTargets: number;
}
export interface PetWindow { stepId: string; startMs: number; endMs: number; away: { startMs: number; endMs: number }[]; actions: PetAction[] }

export interface Totals {
  potency: number;
  pps: number;
  dps: number;
  /** How much of that comes from the party's buffs. */
  partyDps: number;
  /** The same for potency. */
  partyPotency: number;
  /** Pet hits lost to downtime, or because the pet left first. */
  lostPetHits: number;
  /** Hits that found nothing, not counting DoT ticks and pets. */
  ghosted: number;
  /** DoT ticks lost to downtime or a phase change. */
  lostTicks: number;
  ghostedPotency: number;
  clipMs: number;
  gcdUptimePct: number;
  problems: number;
}

const COMBO_MAIN = "main";
/** Averages, such as chakra from critical hits, aren't whole numbers. */
const round1 = (n: number) => +n.toFixed(1);
const TINY = 1e-6;
const seconds = (ms: number) => `${(ms / 1000).toFixed(ms % 1000 ? 1 : 0)}s`;

export const cooldownKey = (a: ActionDef) => a.recastGroup ?? a.id;

export function formatTime(ms: number, decimals = 0): string {
  const sign = ms < 0 ? "-" : "";
  // Rounded before it's split, or 2:59.6 would read 2:60.
  const total = +(Math.abs(ms) / 1000).toFixed(decimals);
  const m = Math.floor(total / 60);
  const s = (total - m * 60).toFixed(decimals);
  return `${sign}${m}:${s.padStart(decimals ? 3 + decimals : 2, "0")}`;
}

/** Time left, rounded up so it never reads 0 while something is still on cooldown. */
export const secondsLeft = (ms: number) => (Math.ceil(ms / 100 - 1e-6) / 10).toFixed(1);

/** The skills a combo skill can come after. */
export const follows = (a: ActionDef): string[] => (a.combo ? [a.combo, ...(a.comboAlso ?? [])] : []);
/** What can follow a combo skill. Some combos branch, such as Storm's Path and Storm's Eye. */
export const comboNext = (job: JobData, id: string) => job.actions.filter((x) => follows(x).includes(id));
export const leadsOn = (job: JobData, a: ActionDef) => comboNext(job, a.id).length > 0;
/** GCDs usually have no cooldown of their own. */
export const hasCooldown = (a: ActionDef) => a.kind !== "gcd" || a.cooldownMs !== undefined;
export const cooldownMs = (a: ActionDef, skillSpeed: number, job: JobData) => {
  const ms = a.kind === "gcd" ? a.cooldownMs ?? 0 : a.recastMs;
  return a.kind === "gcd" && a.recastScalesWithSpeed && !a.fixedCooldown ? recastWithSpeed(ms, skillSpeed, 0, levelOf(job)) : ms;
};
/** Combo potency where there is one, because combos are always followed. */
export const fullPotency = (a: ActionDef) => a.potency?.combo ?? a.potency?.base ?? 0;

const targetsAt = (fight: Fight, t: number) =>
  fight.targets.filter((x) => x.targetable.some((w) => t >= w.startMs && t < w.endMs)).length;

/** How many enemies the player can hurt: those up, or one while a debuff ties them to a boss. */
export const enemiesAt = (fight: Fight, t: number) =>
  Math.min(targetsAt(fight, t), fight.locks?.some((l) => t >= l.startMs && t < l.endMs) ? 1 : Infinity);

/** Stretches where more than one enemy can be hurt, so cleaving works. */
export function cleaveWindows(fight: Fight, startMs: number, endMs: number): { startMs: number; endMs: number; enemies: number }[] {
  const edges = [startMs, endMs, ...[...fight.targets.flatMap((t) => t.targetable), ...(fight.locks ?? [])].flatMap((w) => [w.startMs, w.endMs])];
  const at = [...new Set(edges)].filter((t) => t >= startMs && t <= endMs).sort((a, b) => a - b);
  const out: { startMs: number; endMs: number; enemies: number }[] = [];
  at.slice(0, -1).forEach((t, i) => {
    const enemies = enemiesAt(fight, t), last = out.at(-1);
    if (enemies < 2) return;
    if (last?.endMs === t && last.enemies === enemies) last.endMs = at[i + 1]!;
    else out.push({ startMs: t, endMs: at[i + 1]!, enemies });
  });
  return out;
}

function nextTargetable(fight: Fight, t: number): number | null {
  if (targetsAt(fight, t)) return t;
  const starts = fight.targets.flatMap((x) => x.targetable.map((w) => w.startMs)).filter((s) => s >= t);
  return starts.length ? Math.min(...starts) : null;
}

/** Times with something to hit, split where the phase changes. */
function stretches(fight: Fight, startMs: number, endMs: number): { startMs: number; endMs: number }[] {
  const out: { startMs: number; endMs: number }[] = [];
  let from = startMs;
  for (const d of [...downtimes(fight, startMs, endMs), { startMs: endMs, endMs }]) {
    while (from < d.startMs) {
      const to = Math.min(d.startMs, nextPhaseChange(fight, from));
      out.push({ startMs: from, endMs: to });
      from = to;
    }
    from = Math.max(from, d.endMs);
  }
  return out;
}

/** Stretches of the window with nothing to hit. */
export function downtimes(fight: Fight, startMs: number, endMs: number): { startMs: number; endMs: number }[] {
  const up = fight.targets.flatMap((t) => t.targetable).sort((a, b) => a.startMs - b.startMs);
  const out: { startMs: number; endMs: number }[] = [];
  let at = startMs;
  for (const w of up) {
    if (w.startMs > at) out.push({ startMs: at, endMs: Math.min(w.startMs, endMs) });
    at = Math.max(at, w.endMs);
    if (at >= endMs) break;
  }
  if (at < endMs) out.push({ startMs: at, endMs });
  return out.filter((d) => d.endMs > d.startMs);
}

/**
 * The next phase change after `t`. The next phase is treated as a new boss, so
 * debuffs do not carry over, unless the fight says it is the same boss. The change happens when the old phase ends.
 */
export function nextPhaseChange(fight: Fight, t: number): number {
  const phases = [...fight.phases].sort((a, b) => a.startMs - b.startMs);
  return Math.min(Infinity, ...phases.slice(1).map((p, i) => (p.sameBoss ? Infinity : Math.min(phases[i]!.endMs, p.startMs))).filter((x) => x > t));
}

/** removedMs: when it goes before its timer ends: used up, replaced, or taken off by a phase change. The timer still reads from endMs. */
interface ActiveStatus { startMs: number; endMs: number; stacks: number; removedMs: number; /** Stacks it started with. */ given: number }
/** The game's server looks at auto-attacks about 22 times a second, so each one comes a little late. Measured in logs. */
export const SERVER_STEP_MS = 44.57;
/** 23 of those. Measured around Ten Chi Jin. */
const AUTO_RETRY_MS = 1025;
/** When something that lasts this long ends, if its time stands still while the party is frozen. */
export const endAfter = (fight: Fight, from: number, lasts: number) => (fight.freezes ?? []).reduce((end, f) => (from < f.endMs && end > f.startMs ? end + f.endMs - Math.max(from, f.startMs) : end), from + lasts);
const frozenFor = (fight: Fight, from: number, to: number) => (fight.freezes ?? []).reduce((n, f) => n + Math.max(0, Math.min(to, f.endMs) - Math.max(from, f.startMs)), 0);
const upUntil = (s: ActiveStatus) => Math.min(s.endMs, s.removedMs);
interface Cooldown { charges: number; max: number; recastMs: number; rechargeAt: number }

/** Tries some steps at one point of the row, then takes them back. */
export type Try = (steps: Step[]) => Pick<Placement, "problem" | "waitMs" | "atMs" | "charges">;

/** `probes`: called when the row gets to that index. With any, it stops after the last one, so only they are worth reading. */
export function simulate(input: SimInput, probes?: Map<number, (attempt: Try) => void>): SimResult {
  const { job, fight, gear, settings, focus } = input;
  const chances: Chance[] = [];
  const windowStartMs = focus?.startMs ?? 0;
  const windowEndMs = Math.min(focus?.endMs ?? fight.durationMs, fight.durationMs);
  const actions = new Map(job.actions.map((a) => [a.id, a]));
  const gaugeDefs = new Map(job.gauges.map((g) => [g.id, g]));
  const statusDefs = new Map(job.statuses.map((s) => [s.id, s]));
  const model = damageModel(gear, job, settings.partyBonusPct);
  /** The same, with a potion up. */
  const boost = job.statuses.find((s) => s.mainStat), potted = boost && damageModel(gear, job, settings.partyBonusPct, boost.mainStat);
  const start = windowStartMs - (focus ? 0 : input.prepullMs);
  /** When the first hit lands, if what's planned starts with the pull. */
  const pullHit = windowStartMs === 0 && targetsAt(fight, 0) ? settings.pullHitMs === undefined ? DEFAULT_SETTINGS.pullHitMs! : settings.pullHitMs : null;
  /** When your first hit lands, which is when combat starts. */
  let combatMs: number | null = null;

  // ── State ──
  let now = start;
  let gcdReady = start;
  let seenGcd = false;
  const statuses = new Map<string, ActiveStatus>();
  /** Every period a damage buff was up, so later hits can look back. */
  const buffLog: { id: string; span: ActiveStatus }[] = [];
  /** The same for buffs without a bar that a skill needs, such as Summoner's trances. */
  const unseen: typeof buffLog = [], needed = new Set(job.actions.flatMap((a) => [...a.requires.map((r) => r.status), ...(a.requiresAny ?? [])]));
  const cooldowns = new Map<string, Cooldown>();
  const combos = new Map<string, { id: string; at: number }>();
  const gauges: Record<string, number> = {};
  for (const g of job.gauges) gauges[g.id] = Math.min(g.highest ?? g.max, focus?.initialState.gauges[g.id] ?? g.start);
  let pending: { at: number; gauge: string; amount: number; warnings: string[]; channel?: boolean; /** Only if this is still up. */ span?: ActiveStatus; run?: (at: number) => void }[] = [];
  /** When each one next goes up by itself. MP already does before the pull, on the same 3s beat. */
  const regenAt = new Map(
    job.gauges.filter((g) => g.passiveRegen && (!g.passiveRegen.starts || focus?.initialState.statuses.some((s) => s.id === job.aspects?.fire || s.id === job.aspects?.ice))).map((g) => {
      const { everyMs, starts } = g.passiveRegen!;
      let first = windowStartMs + everyMs;
      while (!starts && first - everyMs > start) first -= everyMs;
      return [g.id, first];
    }),
  );

  /** Speed that grows during a song, which one status can't show. */
  const tempo: { from: number; until: number; percent: number }[] = [];
  const grant = (id: string, at: number, durationMs: number, stacks: number, maxMs?: number) => {
    const old = statuses.get(id), def = statusDefs.get(id);
    // Only what's on you stands still. What's on the boss or the ground doesn't.
    const ends = (from: number, lasts: number) => (def?.debuff || def?.ground ? from + lasts : endAfter(fight, from, lasts));
    if (old && upUntil(old) > at && maxMs) {
      old.endMs = Math.min(ends(old.endMs, durationMs), ends(at, maxMs));
      return;
    }
    const s = { startMs: at, endMs: ends(at, durationMs), stacks, given: stacks, removedMs: def?.debuff && !def.ground ? nextPhaseChange(fight, Math.max(at, windowStartMs)) : Infinity };
    statuses.set(id, s);
    if (old) old.removedMs = Math.min(old.removedMs, at);
    if (def?.color) buffLog.push({ id, span: s });
    else if (needed.has(id)) unseen.push({ id, span: s });
  };
  const spend = (s: ActiveStatus, stacks: number, t: number) => {
    s.stacks -= stacks;
    if (s.stacks > 0) return;
    s.removedMs = Math.min(s.removedMs, t);
    for (const [id, x] of statuses) for (const def of job.statuses) if (x === s && def.endsWith === id) { const child = statuses.get(def.id); if (child) child.removedMs = Math.min(child.removedMs, t); }
  };
  /** From buffs that were up before this moment. */
  const hasteAt = (t: number, auto = false) => {
    const up = buffLog.filter((b) => t > b.span.startMs && t < upUntil(b.span)).map((b) => statusDefs.get(b.id));
    return bothHastes(Math.max(0, ...tempo.filter((x) => t > x.from && t < x.until).map((x) => x.percent), ...up.map((d) => Math.max(d?.haste ?? 0, (auto && d?.autoHaste) || 0))), job.haste ?? 0);
  };
  const quicker = (ms: number, t: number, extra = 0) => recastWithSpeed(ms, gear.stats.skillSpeed, bothHastes(hasteAt(t), extra), levelOf(job));
  const active = (id: string, t: number) => {
    const s = statuses.get(id);
    return s && s.stacks > 0 && t < upUntil(s) ? s : null;
  };
  for (const s of focus?.initialState.statuses ?? []) {
    // Starts one tick early so a buff held at the start counts for the first press.
    // At the pull that press comes before 0:00.
    const early = pullHit === null ? 1 : 10_000;
    if (s.remainingMs > 0) grant(s.id, windowStartMs - early, s.remainingMs + early, s.stacks ?? 1);
  }
  if (!focus) for (const def of job.statuses) if (def.startsUp) grant(def.id, start - 1, 7_200_000, 1);
  for (const c of focus?.initialState.cooldowns ?? []) {
    const a = job.actions.find((x) => cooldownKey(x) === c.key);
    if (!a || c.remainingMs <= 0) continue;
    cooldowns.set(c.key, {
      max: a.charges, recastMs: cooldownMs(a, gear.stats.skillSpeed, job),
      charges: Math.min(c.charges ?? a.charges - 1, a.charges - 1), rechargeAt: windowStartMs + c.remainingMs,
    });
  }

  for (const id of focus?.initialState.combos ?? []) {
    const a = actions.get(id);
    if (a && leadsOn(job, a)) combos.set(a.comboTrack ?? COMBO_MAIN, { id, at: windowStartMs });
  }

  const gaugeLog: SimResult["gaugeLog"] = {};
  for (const g of job.gauges) gaugeLog[g.id] = [{ ms: start, value: gauges[g.id]! }];
  const setGauge = (gauge: string, value: number, ms: number) => {
    if (gauges[gauge] !== value) gaugeLog[gauge]?.push({ ms, value });
    gauges[gauge] = value;
  };
  const limit = (gauge: string, t: number) => Math.max(gaugeDefs.get(gauge)?.max ?? Infinity, ...job.statuses.map((s) => (s.raisesMax?.[gauge] && active(s.id, t) ? s.raisesMax[gauge] : 0)));
  /** Loses what was over the normal limit once the buff that raised it ends. */
  const dropExtra = (t: number) => {
    for (const def of job.statuses) for (const g of Object.keys(def.raisesMax ?? {})) {
      const s = statuses.get(def.id);
      if (s && t >= upUntil(s) && gauges[g]! > limit(g, t)) setGauge(g, limit(g, t), upUntil(s));
    }
  };
  /** Which of two gauges is too far behind, such as White Mana. */
  let lag: { ms: number; gauge: string | null } | null = null;
  const gain = (gauge: string, amount: number, warnings: string[], ms: number) => {
    const max = limit(gauge, ms);
    const even = job.balance;
    if (even?.gauges.includes(gauge)) {
      // Worked out once for everything that arrives together.
      if (lag?.ms !== ms) { const [x, y] = even.gauges, gap = gauges[x]! - gauges[y]!; lag = { ms, gauge: gap > even.over ? y : -gap > even.over ? x : null }; }
      if (lag.gauge === gauge) { amount = Math.floor(amount / 2); warnings.push(`Only half the ${gaugeLabel(gauge)}, because it's more than ${even.over} behind`); }
    }
    const next = (gauges[gauge] ?? 0) + amount;
    if (next - max > 0.05) {
      // One skill can fill a gauge twice. Say it once.
      const end = ` ${gaugeLabel(gauge)} (already near the cap)`, i = warnings.findIndex((w) => w.startsWith("Wastes ") && w.endsWith(end));
      const text = `Wastes ${round1(next - max + (i < 0 ? 0 : parseFloat(warnings[i]!.slice(7))))}${end}`;
      if (i < 0) warnings.push(text); else warnings[i] = text;
    }
    setGauge(gauge, Math.min(max, next), ms);
  };
  /** Where a warning about something that happened by itself goes: the last action before it. */
  let latest: string[] = [];
  const advance = (t: number) => {
    const due = pending.filter((p) => p.at <= t).map((p) => ({ ...p, regen: false }));
    pending = pending.filter((p) => p.at > t);
    for (const [gauge, at] of regenAt) {
      const r = gaugeDefs.get(gauge)!.passiveRegen!;
      let next = at;
      for (; next <= t; next += r.everyMs) {
        const stop = r.notDuring && statuses.get(r.notDuring);
        if (stop && stop.stacks > 0 && next >= stop.startMs && next < upUntil(stop)) continue;
        const at = next;
        if (r.starts) due.push({ at, gauge, amount: 0, warnings: [], regen: false, run: () => { if (gauges[gauge]! >= limit(gauge, at)) latest.push(`${gaugeLabel(gauge)} was already full at ${formatTime(at, 1)}, so one is lost`); else gain(gauge, r.amount, [], at); } });
        else due.push({ at, gauge, amount: r.amount, warnings: [], regen: true });
        // A timer of your own, such as Polyglot's, stands still too. MP comes with the server's beat.
        if (r.starts) next = endAfter(fight, next, r.everyMs) - r.everyMs;
      }
      regenAt.set(gauge, next);
    }
    due.sort((a, b) => a.at - b.at);
    for (const d of due) { if (d.span && d.at >= upUntil(d.span)) continue; if (d.run) { d.run(d.at); continue; } dropExtra(d.at); gain(d.gauge, d.amount, d.regen ? [] : d.warnings, d.at); }
    dropExtra(t);
  };
  const charge = (a: ActionDef, t: number): Cooldown => {
    const key = cooldownKey(a);
    const c = cooldowns.get(key) ?? { charges: a.charges, max: a.charges, recastMs: cooldownMs(a, gear.stats.skillSpeed, job), rechargeAt: 0 };
    while (c.charges < c.max && c.rechargeAt <= t) {
      c.charges++;
      c.rechargeAt += c.recastMs;
    }
    cooldowns.set(key, c);
    return c;
  };
  /** The buff that will make a spell instant, if one is up. */
  const instantBuff = (a: ActionDef, t: number) => {
    if (!a.castMs || a.category !== "spell" || readyBefore(a, t)) return undefined;
    // A buff made for this skill goes before one that helps any spell.
    const own = a.variants?.find((v) => v.instant && active(v.status, t));
    return own ? statusDefs.get(own.status) : job.statuses.find((d) => d.makesInstant && (d.makesInstant === true || d.makesInstant.includes(a.id)) && active(d.id, t));
  };
  /** Before the fight starts, motifs need no cast. */
  const readyBefore = (a: ActionDef, t: number) => !!a.instantOutOfCombat && !focus && t < (combatMs ?? 0);
  /** What makes only some skills faster. */
  const speedUp = (a: ActionDef, t: number) => job.statuses.find((d) => d.speeds?.actions.includes(a.id) && active(d.id, t));
  const inFire = (t: number) => (job.aspects && active(job.aspects.fire, t)?.stacks) || 0, inIce = (t: number) => (job.aspects && active(job.aspects.ice, t)?.stacks) || 0;
  /** Fire spells in full Umbral Ice take half as long, and the other way round. */
  const barMs = (a: ActionDef, t: number) => ((a.aspect === "fire" && inIce(t) === 3) || (a.aspect === "ice" && inFire(t) === 3) ? a.castMs / 2 : a.castMs);
  /** What a Black Mage spell costs right now. `hearts`: how many it uses. `least`: what you need to have. */
  const mpFor = (a: ActionDef, t: number): { mp: number; least: number; hearts: number } | null => {
    const x = job.aspects;
    if (!x || a.mpCost === undefined) return null;
    const fire = inFire(t), ice = inIce(t), have = gauges[x.mp]!, hearts = gauges[x.hearts]!;
    if (a.variants?.some((v) => v.instant && active(v.status, t))) return { mp: 0, least: 0, hearts: 0 };
    if (a.mpCost === "all") return a.heartsSaveMp && hearts ? { mp: fl(have * 0.66), least: 800, hearts } : { mp: have, least: 800, hearts: 0 };
    if (!a.aspect) return fire ? { mp: a.mpCost, least: a.mpCost, hearts: 0 } : { mp: 0, least: 0, hearts: 0 };
    if (a.aspect === "ice" ? fire || ice : ice) return { mp: 0, least: 0, hearts: 0 };
    const mp = fire && !hearts ? 2 * a.mpCost : a.mpCost;
    return { mp, least: mp, hearts: fire && hearts ? 1 : 0 };
  };
  const castTime = (a: ActionDef, t: number) => (readyBefore(a, t) || instantBuff(a, t) || a.variants?.some((v) => v.instant && active(v.status, t)) ? 0 : a.castMs && a.recastScalesWithSpeed && !a.castFixed ? quicker(barMs(a, t), t, speedUp(a, t)?.speeds!.percent) : a.castMs);
  const snapshot = (t: number): StateSnapshot => ({
    gauges: { ...gauges },
    statuses: [...statuses].filter(([id]) => active(id, t)).map(([id, s]) => ({ id, remainingMs: s.endMs - Math.max(t, s.startMs) - (statusDefs.get(id)?.debuff || statusDefs.get(id)?.ground ? 0 : frozenFor(fight, t, s.endMs)), stacks: s.stacks })),
  });

  const hits: Hit[] = [];
  const cuts: SimResult["cuts"] = [];
  /** `on`: the main enemy, or the others. Some debuffs are only on one of them. */
  const buffsAt = (t: number, ignore: string[] = [], on: "main" | "others" = "main", physical = false) =>
    buffLog
      .filter((b) => (statusDefs.get(b.id)?.on ?? on) === on && !(physical && statusDefs.get(b.id)?.magicOnly) && !ignore.includes(b.id) && t > b.span.startMs && t < upUntil(b.span))
      .reduce((m, b) => m * (statusDefs.get(b.id)?.multiplierByStacks?.[b.span.stacks - 1] ?? statusDefs.get(b.id)?.damageMultiplier ?? 1), 1);
  const partyAt = (t: number, onOther = false) => (input.party ?? []).filter((w) => t > w.startMs && t < w.endMs && !(onOther && w.onBoss));
  const critRateAt = (t: number, ignore: string[] = [], rate: "critRate" | "directRate" = "critRate") =>
    buffLog.filter((b) => !ignore.includes(b.id) && t > b.span.startMs && t < upUntil(b.span)).reduce((n, b) => n + (statusDefs.get(b.id)?.[rate] ?? 0), 0);
  const boostedAt = (t: number) => potted && buffLog.some((b) => b.id === boost!.id && t > b.span.startMs && t < upUntil(b.span));
  /** Buff lookups wait until every step is known, because buffs can be extended later. */
  const late: (() => void)[] = [];
  const maxTargets = new Map<string, number>();
  /** When you attack something that can be hit. Pets wait for one. */
  const attacks: { press: number; land: number }[] = [];
  const addHit = (h: { stepId: string | null; name: string; kind: HitKind; snapshotMs: number; impactMs: number; ignore?: string[]; lostFrom?: number; rules?: HitRules; onOther?: boolean; physical?: boolean; /** Buffs of this press that are already in its potency or rules. */ used?: string[]; dot?: { replacedMs: number } }, potency: number, targets = 1, falloff = 0) => {
    const ghosted = !targetsAt(fight, h.impactMs) || h.impactMs >= (h.lostFrom ?? Infinity);
    const most = Math.max(1, enemiesAt(fight, h.impactMs));
    if (h.kind === "direct" && !ghosted) attacks.push({ press: h.snapshotMs, land: h.impactMs });
    if (h.stepId) maxTargets.set(h.stepId, Math.max(most, maxTargets.get(h.stepId) ?? 1));
    const others = Math.min(targets, most) - 1;
    late.push(() => {
      // Ticks a newer use of the same DoT took the place of never happen.
      if (h.dot && h.impactMs >= h.dot.replacedMs) return;
      // Every enemy hit, each with its own debuffs.
      const each = [buffsAt(h.snapshotMs, h.ignore, h.onOther ? "others" : "main", h.physical), ...(others ? Array<number>(others).fill((1 - falloff) * buffsAt(h.snapshotMs, h.ignore, "others", h.physical)) : [])];
      const own = { critRate: critRateAt(h.snapshotMs, h.ignore), directRate: critRateAt(h.snapshotMs, h.ignore, "directRate") };
      const plain = model.hit(potency, h.kind), now = boostedAt(h.snapshotMs) ? potted! : model;
      const hit = (r: { critRate: number; directRate: number }) => (r.critRate || r.directRate || h.rules || now !== model ? now.hit(potency, h.kind, { ...h.rules, ...r }) : plain);
      const alone = hit(own) * each.reduce((n, x) => n + x, 0);
      // The party's buffs go on top. A debuff on the boss doesn't help against the others.
      const withParty = (onOther: boolean) => partyAt(h.snapshotMs, onOther).reduce((r, w) => ({ times: r.times * (1 + w.damage), critRate: r.critRate + w.critRate, directRate: r.directRate + w.directRate }), { times: 1, ...own });
      const party = input.party?.length ? withParty(!!h.onOther) : null, { critRate, directRate } = party ?? own, damage = hit({ critRate, directRate });
      if (party) {
        const rest = withParty(true), less = (rest.times * hit(rest)) / damage;
        each.forEach((x, i) => { each[i] = x * (i ? less : party.times); });
      }
      const spread = each.reduce((n, x) => n + x, 0), lucky = !h.rules?.noLuck, on = h.onOther ? "others" : "main";
      const helps = buffLog.filter((b) => {
        const d = statusDefs.get(b.id);
        if (!d || h.ignore?.includes(b.id) || !(h.snapshotMs > b.span.startMs && h.snapshotMs < upUntil(b.span))) return false;
        return ((d.damageMultiplier || d.multiplierByStacks) && (d.on ?? on) === on && !(h.physical && d.magicOnly)) || (lucky && (d.critRate || d.directRate)) || (now !== model && b.id === boost!.id);
      }).map((b) => b.id);
      const boosts = { own: [...new Set([...(h.used ?? []), ...helps])], party: partyAt(h.snapshotMs, !!h.onOther).filter((w) => w.damage || (lucky && (w.critRate || w.directRate))).map((w) => w.buff.id) };
      hits.push({
        stepId: h.stepId, name: h.name, kind: h.kind, snapshotMs: h.snapshotMs, impactMs: h.impactMs,
        potency: potency * spread * (damage / plain), damage: damage * spread, alone, boosts, ghosted, roll: { ...now.roll(potency, h.kind, { ...h.rules, critRate, directRate }), each },
      });
    });
  };

  const pets: PetWindow[] = [];
  const summons: (() => void)[] = [];
  /** Time left empty before an unsnapped action. */
  const emptyTime: { startMs: number; endMs: number }[] = [];
  /**
   * The first moment from `from` that a pet can act. In each stretch with a boss up it
   * waits for a hit of yours, so downtime and phase changes both stop it. Past the end of
   * what's planned, and in time left empty before an unsnapped action, it's assumed that you keep attacking.
   */
  const petReady = (from: number, summonedMs: number): number | null => {
    for (const s of stretches(fight, windowStartMs, windowEndMs + 60_000)) {
      const at = Math.max(from, s.startMs);
      if (at >= s.endMs) continue;
      const since = Math.max(s.startMs, summonedMs + PET_SEARCH_MS);
      // It reacts to the press, but only to one that lands after the pet was ready for it.
      const hits = attacks.filter((x) => x.land >= since && x.land < s.endMs).map((x) => Math.max(x.press, s.startMs));
      for (const e of emptyTime) { const first = Math.max(since, e.startMs); if (first < Math.min(e.endMs, s.endMs)) hits.push(first); }
      if (hits.length) return Math.max(at, Math.min(...hits));
      if (s.endMs >= lastActionEndMs) return at;
    }
    return null;
  };
  /** When a pet was told to finish early, by the step that called it. */
  const finished = new Map<string, { at: number; firstMs: number }>();
  /** One with fixed times doesn't wait for anything. What it does depends on the gauge you spent. */
  const summonTimed = (step: Step, a: ActionDef, t: number, share: number) => {
    const s = a.summon!, early = finished.get(step.id), finish = s.finish ?? Infinity, atMs = s.atMs!;
    const list = s.actions.map((x, i): PetAction => {
      const startMs = early ? (i >= finish ? early.firstMs + atMs[i]! - atMs[finish]! : t + atMs[i]! < early.at ? t + atMs[i]! : null) : t + atMs[i]!;
      const potency = x.potency * share, base = { name: x.name, iconId: x.iconId, potency, aoe: false, startMs, targets: 1, maxTargets: 1 };
      if (startMs === null) return { ...base, lost: true };
      addHit({ stepId: step.id, name: `${a.name}: ${x.name}`, kind: "pet", snapshotMs: startMs, impactMs: startMs + (x.delayMs ?? 0), ignore: s.ignoresStatuses }, potency);
      return { ...base, lost: !targetsAt(fight, startMs + (x.delayMs ?? 0)) };
    });
    const endMs = early ? early.firstMs + s.durationMs - atMs[finish]! : t + s.durationMs;
    pets.push({ stepId: step.id, startMs: t, endMs, away: downtimes(fight, t, endMs), actions: list });
  };
  const summonPet = (step: Step, a: ActionDef, t: number, share: number) => {
    const s = a.summon!;
    if (s.atMs) return summonTimed(step, a, t, share);
    const endMs = t + s.durationMs;
    let next: number | null = t + s.firstActionMs;
    const list = s.actions.map((x, i): PetAction => {
      // Waiting pushes everything after it back too.
      const at: number | null = next === null ? null : petReady(next, t);
      const startMs = at !== null && at < endMs ? at : null;
      next = startMs === null ? null : startMs + s.intervalMs;
      const base = { name: x.name, iconId: x.iconId, potency: x.potency, aoe: !!x.aoe, startMs, targets: 1, maxTargets: 1 };
      if (startMs === null) return { ...base, lost: x.potency > 0 };
      if (!x.potency) return { ...base, lost: false };
      const impactMs = startMs + (x.delayMs ?? job.defaults.applicationDelayMs);
      const maxTargets = x.aoe ? Math.max(1, enemiesAt(fight, impactMs)) : 1;
      const targets = Math.min(step.petTargets?.[i] ?? 1, maxTargets);
      addHit({ stepId: step.id, name: `${a.name}: ${x.name}`, kind: "pet", snapshotMs: startMs, impactMs, ignore: s.ignoresStatuses }, x.potency, targets, x.falloff);
      return { ...base, targets, maxTargets, lost: !targetsAt(fight, impactMs) };
    });
    pets.push({ stepId: step.id, startMs: t, endMs, away: downtimes(fight, t, endMs), actions: list });
  };

  /**
   * Whether something that happens by chance does. On average, the chances are saved up: at 35% a time,
   * the third try has 105%, so that one works and 5% is left over.
   */
  const bank = new Map<string, number>();
  const draw = (id: string, decided?: boolean): { id: string; p: number; got: number } => {
    const p = job.chances!.find((c) => c.id === id)!.percent! / 100, rate = input.procs?.[id];
    let got = decided;
    if (got === undefined) { const saved = (bank.get(id) ?? 0) + (rate === undefined ? p : rate / 100); got = saved >= 1 - TINY; bank.set(id, got ? saved - 1 : saved); }
    chances.push({ id, p, tries: 1, got: Number(got) });
    return { id, p, got: Number(got) };
  };

  // ── Songs ──
  const songs = job.songs;
  let song: { id: string; span: ActiveStatus; warnings: string[] } | null = null, ethos: { stacks: number; until: number } | null = null;
  const ticked: { ms: number; got: boolean }[][] = [];
  const repertoire = (at: number) => {
    if (!song || at >= upUntil(song.span)) return;
    const { voice, gauge } = songs!, { max, haste, cuts: cut } = songs!.each[song.id]!, have = gauges[gauge]!;
    if (voice) gain(voice.gauge, voice.amount, song.warnings, at);
    if (cut) { const a = actions.get(cut.action)!, c = charge(a, at); if (c.charges < c.max) { c.rechargeAt -= cut.ms; cuts.push({ key: cooldownKey(a), atMs: at, ms: cut.ms }); } }
    if (max && have < max) {
      setGauge(gauge, have + 1, at);
      if (haste) { const last = tempo.at(-1); if (last && last.until > at) last.until = at; tempo.push({ from: at, until: song.span.endMs, percent: haste * (have + 1) }); }
    } else if (max && !haste) song.warnings.push(`Repertoire was already full at ${formatTime(at, 1)}, so one is wasted`);
  };
  /** `span`: how long it's up. `after`: chances before this have already been. */
  const sing = (id: string, startMs: number, span: ActiveStatus, warnings: string[], after: number, step?: Step): StepResult["rolls"] => {
    const s = songs!, own = { id, span, warnings }, p = job.chances!.find((c) => c.id === s.chance)!.percent! / 100, rolls = { count: s.count, p, ticks: [] as { ms: number; got: boolean }[] };
    ticked.push(rolls.ticks);
    song = own;
    for (let i = 1; i <= s.count; i++) {
      const at = endAfter(fight, startMs, i * s.everyMs), mark = step?.rolls?.[i - 1];
      if (at > after) pending.push({ at, gauge: s.gauge, amount: 0, warnings, span, run: (now) => { const got = !!draw(s.chance, mark === "1" ? true : mark === "0" ? false : undefined).got; rolls.ticks.push({ ms: now, got }); if (got) repertoire(now); } });
    }
    pending.push({ at: span.endMs, gauge: s.gauge, amount: 0, warnings, run: (now) => {
      if (song !== own) return;
      if (s.muse && s.each[id]!.haste && gauges[s.gauge]) ethos = { stacks: gauges[s.gauge]!, until: now + s.muse.keepsMs };
      setGauge(s.gauge, 0, now); song = null;
    } });
    return rolls;
  };
  /** What the rest of the party gives you while a buff is up. Counted as an average, a little every second. */
  const partyPays = (span: ActiveStatus | undefined, def: StatusDef | undefined, from: number, lasts: number) => {
    if (!span || !def?.partyGauge || settings.partyBonusPct <= 0) return;
    const { gauge, chance: id, triesPerSecond: tries, amount = 1 } = def.partyGauge, p = job.chances!.find((c) => c.id === id)!.percent! / 100, got = (tries * (input.procs?.[id] ?? p * 100)) / 100;
    for (let i = 1; i * 1000 <= lasts; i++) {
      const at = from + i * 1000;
      if (at >= 0 && at < windowEndMs && targetsAt(fight, at)) pending.push({ at, gauge, amount: 0, warnings: [], span, run: () => { chances.push({ id, p, tries, got }); dropExtra(at); gain(gauge, got * amount, [], at); } });
    }
  };
  const startSong = (id: string, t: number, warnings: string[], step: Step): StepResult["rolls"] => {
    const s = songs!, was = song, stacks = was && s.each[was.id]!.haste ? gauges[s.gauge]! : ethos && t < ethos.until ? ethos.stacks : 0;
    if (was) { was.span.removedMs = Math.min(was.span.removedMs, t); for (const x of tempo) x.until = Math.min(x.until, t); }
    ethos = null;
    setGauge(s.gauge, 0, t);
    if (s.muse && stacks && !s.each[id]!.haste) { grant(s.muse.status, t, s.muse.durationMs, 1); tempo.push({ from: t, until: t + s.muse.durationMs, percent: s.muse.haste[stacks - 1]! }); }
    grant(id, t, s.durationMs, 1);
    return sing(id, t, statuses.get(id)!, warnings, t, step);
  };
  // One that was already going when this section starts.
  if (songs) for (const s of focus?.initialState.statuses ?? []) if (songs.each[s.id] && statuses.get(s.id)) {
    const span = statuses.get(s.id)!, { haste } = songs.each[s.id]!;
    sing(s.id, span.endMs - songs.durationMs, span, [], windowStartMs);
    if (haste && gauges[songs.gauge]) tempo.push({ from: start - 10_000, until: span.endMs, percent: haste * gauges[songs.gauge]! });
  }

  /**
   * Remembers everything that changes by itself as time passes. A GCD that turns out to be refused is
   * looked at later than a weave after it can go, so time has to be taken back again.
   */
  const remember = () => {
    const spans = [...statuses].map(([id, s]) => [id, s, { ...s }] as const), cds = [...cooldowns].map(([key, c]) => [key, c, { ...c }] as const), paces = tempo.map((x) => ({ ...x }));
    const was = { gauges: { ...gauges }, logs: Object.entries(gaugeLog).map(([g, l]) => [g, l.length] as const), pending, regen: [...regenAt], bank: [...bank], song, ethos, lag, latest, buffs: buffLog.length, unseen: unseen.length, chances: chances.length, cuts: cuts.length };
    const texts = [...new Set([latest, ...(song ? [song.warnings] : []), ...pending.map((p) => p.warnings)])].map((w) => [w, [...w]] as const), ticks = ticked.map((x) => x.length);
    return () => {
      Object.assign(gauges, was.gauges);
      for (const [g, n] of was.logs) gaugeLog[g]!.length = n;
      statuses.clear(); for (const [id, s, old] of spans) statuses.set(id, Object.assign(s, old));
      cooldowns.clear(); for (const [key, c, old] of cds) cooldowns.set(key, Object.assign(c, old));
      tempo.splice(0, tempo.length, ...paces);
      for (const [g, at] of was.regen) regenAt.set(g, at);
      bank.clear(); for (const [id, n] of was.bank) bank.set(id, n);
      for (const [w, old] of texts) w.splice(0, w.length, ...old);
      ticks.forEach((n, i) => { ticked[i]!.length = n; });
      ({ pending, song, ethos, lag, latest } = was);
      buffLog.length = was.buffs; unseen.length = was.unseen; chances.length = was.chances; cuts.length = was.cuts;
    };
  };

  // ── Steps ──
  const results: StepResult[] = [];
  /** The DoT each skill has on the boss. A new one takes the place of the old one. */
  const dots = new Map<string, { dot: { replacedMs: number }; ticks: number[]; lostFrom: number }>();
  let lastActionEndMs = windowStartMs;
  /** The mudra the last ninjutsu of Ten Chi Jin ended on. Each can be used once. */
  let chainLast: string | undefined;
  /** When your weaponskills land, for Wildfire. */
  const weaponskills: number[] = [];
  /** The last use of each skill that counts them, and when it goes off. */
  const counting = new Map<string, { endMs: number }>();
  const lastPet = new Map<string, string>();
  /** The damage over time your next action ends. */
  let breath: { id: string; dot: { replacedMs: number }; ticks: number[]; warnings: string[] } | null = null;
  const play = (step: Step): void => {
    const a = actions.get(step.actionId);
    const base = { stepId: step.id, actionId: step.actionId, recastMs: 0, castMs: 0, clipMs: 0, targetWaitMs: 0, heldMs: 0, warnings: [] as string[], inCombo: false, maxTargets: 1, earlyMs: undefined as number | undefined };
    let goBack: (() => void) | null = null;
    const fail = (t: number, problem: Problem) => {
      results.push({ ...base, pressMs: t, freeMs: t, problem, after: snapshot(t) });
      goBack?.();
    };
    const disagrees: Problem[] = [];
    /** True if the step stops here. One from a log goes on, because it really happened. */
    const refuse = (t: number, problem: Problem) => {
      if (input.happened) { disagrees.push(problem); base.warnings.push(`PPDP wouldn't allow this: ${problem.text}`); } else fail(t, problem);
      return !input.happened;
    };
    if (!a) {
      fail(now, { code: "unknown-action", text: job.level ? `${statusLabel(step.actionId)} isn't available at level ${job.level}` : `"${step.actionId}" is not in this version of the job data` });
      return;
    }
    const isGcd = a.kind === "gcd";
    /** The earliest an attack can start at the pull: early enough to land when the first hit should. */
    const attacks = a.needsTarget || (isGcd && !!a.potency);
    const pullPress = (from: number) => pullHit! - (a.applicationDelayMs ?? job.defaults.applicationDelayMs) - (a.ninjutsu && !(job.ninjutsu && active(job.ninjutsu.chain, from)) ? a.ninjutsu.steps * MUDRA_MS : 0)
      - castLocks(castTime(a, from));
    // With nothing before it, the first GCD can start before the row does.
    /** The GCD that starts the fight. Put at 0:00 or before, it means "at the pull", so it's timed the same way. */
    const opens = pullHit !== null && isGcd && attacks && combatMs === null, atPull = opens && step.atMs !== undefined && step.atMs <= 0;
    if (opens && now === start && gcdReady === start && (step.atMs === undefined || atPull)) now = gcdReady = Math.min(start, Math.round(pullPress(start)));
    const ready = isGcd ? Math.max(now, gcdReady) : now;
    let t = step.atMs === undefined ? ready + (step.waitMs ?? 0) : Math.max(ready, atPull ? Math.round(pullPress(ready)) : step.atMs);
    if (step.atMs !== undefined) {
      base.heldMs = t - ready;
      if (base.heldMs > EMPTY_MS) emptyTime.push({ startMs: ready, endMs: t });
      if (!atPull && t > step.atMs && step.atMs >= windowStartMs) base.warnings.push(`Starts ${((t - step.atMs) / 1000).toFixed(2)}s later than you set, because the actions before it run into it`);
    }
    if (!isGcd && a.recastMs <= REPEAT_WEAVE.maxRecastMs && quicker(2500, t) >= REPEAT_WEAVE.minGcdMs) {
      const short = charge(a, t);
      if (short.charges < 1) t = short.rechargeAt;
    }
    if (pullHit !== null && attacks && t < pullHit) t = Math.max(t, Math.round(pullPress(t)));
    if (a.needsCombat && combatMs !== null && t < 0) t = Math.max(t, combatMs);
    const stuck = !input.happened && fight.freezes?.find((f) => t >= f.startMs && t < f.endMs);
    if (stuck) { base.warnings.push(`Waits until ${formatTime(stuck.endMs, 1)}, because nobody can act during ${stuck.name}`); t = stuck.endMs; }
    let targetWaitMs = 0;
    // Mudra need no target, only the ninjutsu at the end.
    const chain = job.ninjutsu && active(job.ninjutsu.chain, t), prepMs = a.ninjutsu && !chain ? a.ninjutsu.steps * MUDRA_MS : 0;
    if (input.happened && step.atMs !== undefined) { const due = isGcd ? Math.max(now, gcdReady) : now; if (due > step.atMs && results.length) base.earlyMs = due - step.atMs; t = step.atMs; base.heldMs = 0; base.warnings.length = 0; }
    else if (a.needsTarget && !targetsAt(fight, t + prepMs) && !(pullHit !== null && t < 0)) {
      const back = nextTargetable(fight, t + prepMs);
      if (back === null) { fail(t, { code: "no-target", text: "No target for the rest of the fight" }); return; }
      if (!isGcd && t >= windowStartMs) {
        fail(t, { code: "no-target", text: `${a.name} needs a target. The boss is back at ${formatTime(back, 1)}` });
        return;
      }
      // A cast can start before the pull, as long as it finishes after it.
      const first = prepMs ? Math.max(t, back - prepMs) : isGcd && a.castMs && t < windowStartMs && back === windowStartMs ? Math.max(t, back - castLocks(castTime(a, t))) : back;
      targetWaitMs = first - t;
      t = first;
    }
    if (t > now && !input.happened) goBack = remember();
    advance(t);
    if (t >= windowEndMs) { fail(t, { code: "after-end", text: "This is after the end of the timeline" }); return; }

    // Is it allowed?
    const mayBreak = !!step.breaksCombo || !!input.happened;
    if (chain) {
      const step = 4 - chain.stacks, name = statusLabel(job.ninjutsu!.chain), kind = ["a one-mudra ninjutsu", "a two-mudra ninjutsu", "a three-mudra ninjutsu"][step - 1];
      const wrong = !a.ninjutsu ? `Only ninjutsu work during ${name}. Next is ${kind}` : a.ninjutsu.steps !== step ? `${name} needs ${kind} next` : step === 3 && a.ninjutsu.last === chainLast ? `${a.name} ends on the same mudra as the last ninjutsu, and ${name} only has each one once` : null;
      if (wrong && refuse(t, { code: "requirement", text: wrong })) return;
    }
    const cd = hasCooldown(a) && !(a.ninjutsu && (chain || active(job.ninjutsu!.free, t))) ? charge(a, t) : null;
    if (cd && cd.charges < 1) {
      if (!(input.happened && cd.rechargeAt - t <= LOG_SLACK_MS) && refuse(t, { code: "cooldown", readyAtMs: cd.rechargeAt, text: `${a.name} is on cooldown for another ${secondsLeft(cd.rechargeAt - t)}s` })) return;
      cd.charges = 1;
    }
    const missing = a.requires.find((r) => !active(r.status, t));
    if (missing && refuse(t, { code: "requirement", text: `${a.name} needs ${statusLabel(missing.status)}` })) return;
    const oneOf = a.requiresAny?.map((s) => active(s, t)).find(Boolean);
    if (a.requiresAny && !oneOf && refuse(t, { code: "requirement", text: a.requiresAny.some((s) => !s.startsWith("after_")) ? `${a.name} needs ${a.requiresAny.map(statusLabel).join(" or ")}` : `${a.name} must come ${a.requiresAny.map((s) => statusLabel(s).replace(/^After/, "after")).join(" or ")}` })) return;
    const dancing = a.kind !== "item" && job.statuses.find((d) => d.onlyAllows && !d.onlyAllows.includes(a.id) && active(d.id, t));
    if (dancing && refuse(t, { code: "requirement", text: `Only ${dancing.onlyAllows!.map((id) => actions.get(id)!.name).join(" or ")} works while you're dancing` })) return;
    if (a.needsCombat && t < 0 && combatMs === null && refuse(t, { code: "requirement", text: `${a.name} can only be used in combat, so not before the pull` })) return;
    const blocker = a.blockedBy?.find((s) => active(s, t));
    if (blocker && refuse(t, { code: "requirement", text: !a.neverWorth && blocker === a.id ? `${a.name} is already up` : a.neverWorth ? blocker === a.id ? `${a.name} is already up, and using it again ${a.neverWorth}` : `${a.name} during ${statusLabel(blocker)} ${a.neverWorth}, so PPDP doesn't allow it` : job.actions.some((x) => x.replaces === a.id && x.requires.some((q) => q.status === blocker)) ? `${a.name} is replaced by another skill during ${statusLabel(blocker)}` : `${a.name} can't be used during ${statusLabel(blocker)}` })) return;

    if (a.onlyAt && ![a.onlyAt.amount].flat().includes(gauges[a.onlyAt.gauge]!) && refuse(t, { code: "requirement", text: `${a.name} comes after ${[a.onlyAt.after].flat().map((id) => actions.get(id)!.name).join(" or ")}` })) return;
    if (a.needsAspect && !(a.needsAspect !== "ice" && inFire(t)) && !(a.needsAspect !== "fire" && inIce(t)) && refuse(t, { code: "requirement", text: `${a.name} needs ${a.needsAspect === "fire" ? "Astral Fire" : a.needsAspect === "ice" ? "Umbral Ice" : "Astral Fire or Umbral Ice"}` })) return;
    if (a.becomes && gauges[a.becomes.gauge]! >= a.becomes.amount && refuse(t, { code: "requirement", text: `${a.name} is replaced by ${actions.get(a.becomes.action)!.name} while you have ${gaugeCount(a.becomes.amount, a.becomes.gauge)}` })) return;
    if ((a.needsEmpty?.gauges.some((g) => gauges[g])) && refuse(t, { code: "requirement", text: `${a.name} can't be used while you have ${a.needsEmpty.name}` })) return;
    if ((a.onlyBelow && (gauges[a.onlyBelow.gauge] ?? 0) >= a.onlyBelow.amount - TINY) && refuse(t, { code: "resource", text: `${a.name} needs less than ${a.onlyBelow.amount} ${gaugeLabel(a.onlyBelow.gauge)}` })) return;
    // Monk's forms.
    const forms = job.forms, form = a.form;
    const balance = form && active(forms!.balance, t), anyForm = form && active(forms!.any, t);
    const inForm = !!form && !!(balance || anyForm || active(form.in, t));
    const noForm = form && !inForm ? forms!.all.find((f) => active(f, t)) : undefined;
    if ((form?.must && !inForm) && refuse(t, { code: "requirement", text: `${a.name} needs ${statusLabel(form.in)}` })) return;
    if (noForm && !mayBreak && refuse(t, { code: "combo", canBreak: true, text: `${a.name} would break your ${statusLabel(noForm)}, and lose its own bonus` })) return;
    if (a.blitz) {
      const open = forms!.chakra.reduce((n, g) => n + gauges[g]!, 0), kinds = forms!.chakra.filter((g) => gauges[g]).length, nadi = forms!.nadi.every((g) => gauges[g]);
      const wrong = open !== 3 ? `${a.name} needs 3 Beast Chakra, you have ${open}`
        : a.blitz === "nadi" ? (nadi ? null : `${a.name} needs both Nadi`)
        : nadi ? `${a.name} is replaced by ${job.actions.find((x) => x.blitz === "nadi")!.name} while both Nadi are open`
        : kinds !== a.blitz ? `${a.name} needs ${a.blitz === 1 ? "3 of the same Beast Chakra" : `${a.blitz} kinds of Beast Chakra`}, you have ${kinds} kind${kinds > 1 ? "s" : ""}` : null;
      if (wrong && refuse(t, { code: "resource", text: wrong })) return;
    }

    const track = a.comboTrack ?? COMBO_MAIN;
    const last = combos.get(track);
    const lastId = last && t - last.at <= job.comboTimeoutMs ? last.id : null;
    const inCombo = !!lastId && follows(a).includes(lastId);
    // Combos can't be broken by accident: finish one before starting another, unless the step
    // is set to break it. Skills that don't touch the combo, such as Bloodspiller, fit anywhere.
    const next = lastId && !inCombo && (a.comboTrack || !a.preservesCombo) ? comboNext(job, lastId) : [];
    // Meikyo Shisui and the like: combo skills need nothing before them.
    const freed = a.category === "weaponskill" && !a.preservesCombo ? job.statuses.flatMap((d) => (d.freeCombos && active(d.id, t)) || []).at(0) : undefined;
    const alone = !a.combo || !!freed;
    const breaks = next.length > 0 && alone && mayBreak;
    if (next.length && !breaks && refuse(t, { code: "combo", canBreak: alone, text: `${a.name} would break the combo. ${next.map((x) => x.name).join(" or ")} ${next.length > 1 ? "come" : "comes"} next` })) return;
    if (a.combo && !inCombo && !freed && refuse(t, { code: "combo", text: `${a.name} must follow ${follows(a).map((id) => actions.get(id)?.name).join(" or ")}` })) return;
    // Mana Stacks are a combo too: any spell but the finishers loses them.
    const stacksOf = job.emptiedBySpells, lost = stacksOf && a.category === "spell" && !inCombo && !a.costs.some((c) => c.gauge === stacksOf) ? gauges[stacksOf]! : 0;
    if (lost && !mayBreak) {
      const uses = job.actions.filter((x) => x.costs.some((c) => c.gauge === stacksOf && c.amount <= lost)).map((x) => x.name).join(" or ");
      if (refuse(t, { code: "combo", canBreak: true, text: `${a.name} would lose your ${gaugeCount(lost, stacksOf!)}.${uses ? ` ${uses} comes next` : ""}` })) return;
    }
    const warnings = base.warnings;
    if (breaks) warnings.push(`Breaks the combo after ${actions.get(lastId!)!.name}`);
    let short: string | null = null;
    const paid: (() => void)[] = [], paidBy = new Set<ActiveStatus>();
    let share = 1, used = 0;
    for (const c of a.costs) {
      const free = c.freeWith && active(c.freeWith, t);
      // One stack pays for the whole skill, even if it costs two kinds of mana.
      if (free) { if (!paidBy.has(free)) paid.push(() => spend(free, 1, t)); paidBy.add(free); continue; }
      const have = gauges[c.gauge] ?? 0;
      if (have < c.amount - TINY) {
        const regen = gaugeDefs.get(c.gauge)?.passiveRegen;
        if (regen && !regen.starts && have + regen.amount >= c.amount) warnings.push(`${c.amount - have} ${gaugeLabel(c.gauge)} short. Only works if a regen tick lands first`);
        else { short = `${a.name} needs ${gaugeCount(c.amount, c.gauge)}, you have ${round1(have)}`; if (!input.happened) break; }
      }
      paid.push(() => { setGauge(c.gauge, c.all ? 0 : Math.max(0, have - c.amount), t); if (c.all) share = Math.max(1, have / c.amount); });
    }
    if (a.uses) {
      const { name, gauges: from, count, gives } = a.uses, full = from.filter((g) => gauges[g]);
      if (count === undefined ? !full.length : full.length !== count) short = `${a.name} needs ${count === undefined ? "at least 1" : `exactly ${count}`} ${name}, you have ${full.length}`;
      used = full.length;
      paid.push(() => { for (const g of full) setGauge(g, 0, t); if (gives) gain(gives.gauge, gives.each * full.length, warnings, t); });
    }
    const mp = mpFor(a, t), fire = inFire(t), ice = inIce(t);
    if (mp && gauges[job.aspects!.mp]! < mp.least) short = `${a.name} needs ${mp.least} MP, you have ${round1(gauges[job.aspects!.mp]!)}`;
    if (short && refuse(t, { code: "resource", text: short })) return;
    latest = warnings;
    if (form && !inForm) warnings.push(noForm ? `Breaks your ${statusLabel(noForm)}, and has no bonus` : `No bonus, because you're not in ${statusLabel(form.in)}`);

    // Press it.
    const warm = new Set(job.statuses.filter((d) => d.addsPotency && active(d.id, t)).map((d) => d.id));
    // Whatever you were channelling stops.
    const cutShort = pending.filter((p) => p.channel);
    if (cutShort.length) { cutShort[0]!.warnings.push(`Cut short: ${new Set(cutShort.map((p) => p.at)).size} ticks were left when you used ${a.name}`); pending = pending.filter((p) => !p.channel); }
    const before = { ...gauges };
    // Looked up first, so a buff's last stack still counts.
    const during = new Set(a.effects.flatMap((e) => ("during" in e && e.during && active(e.during, t) ? [e.during] : [])));
    if (freed) spend(freed, 1, t);
    const left = breath?.ticks.filter((x) => x >= t).length;
    if (left) { breath!.dot.replacedMs = t; breath!.warnings.push(`Cut short: ${left} ticks were left when you used ${a.name}`); const s = active(breath!.id, t); if (s) spend(s, s.stacks, t); }
    breath = null;
    const sureBuff = a.category === "weaponskill" && !a.skipsSure ? job.statuses.find((d) => d.nextWeaponskillSure && active(d.id, t)) : undefined;
    if (sureBuff) spend(active(sureBuff.id, t)!, 1, t);
    const surge = a.category === "weaponskill" ? job.statuses.find((d) => d.nextWeaponskillCrits && active(d.id, t)) : undefined;
    if (surge) spend(active(surge.id, t)!, 1, t);
    const sure = !!sureBuff || a.sureHit === true || (!!a.sureHit && !!active(a.sureHit.during, t));
    const stacked = a.potencyByStacks && a.potencyByStacks.potencies[(active(a.potencyByStacks.status, t)?.stacks ?? 1) - 1];
    const manyHits = a.hitsWith && !!active(a.hitsWith.status, t) ? a.hitsWith.hits : a.hits ?? 1;
    const quick = instantBuff(a, t), usual = castTime(a, t), castMs = step.instant ? 0 : usual, faster = speedUp(a, t);
    if (step.instant && usual) disagrees.push({ code: "requirement", text: `${a.name} was instant, and PPDP doesn't know why` });
    if (step.instant === false && !usual && a.castMs) disagrees.push({ code: "requirement", text: `${a.name} had a cast bar, and PPDP says it's instant` });
    const variant = a.variants?.find((v) => active(v.status, t));
    if (variant) spend(active(variant.status, t)!, 1, t);
    if (quick && !(variant?.instant && variant.status === quick.id)) spend(active(quick.id, t)!, 1, t);
    if (job.dualcast && a.kind !== "ogcd" && !a.keepsInstant && !quick) {
      const s = active(job.dualcast.status, t);
      if (s) { spend(s, s.stacks, t); warnings.push(`Loses ${statusLabel(job.dualcast.status)}`); }
    }
    if (lost) { warnings.push(`Loses ${gaugeCount(lost, stacksOf!)}`); setGauge(stacksOf!, 0, t); }
    if (oneOf) spend(oneOf, 1, t);
    if (chain && a.ninjutsu) { spend(chain, 1, t); chainLast = a.ninjutsu.last; }
    // Anything else ends it in game.
    else if (chain) spend(chain, chain.stacks, t);
    if (a.category === "weaponskill") for (const def of job.statuses) { const s = def.endsOnWeaponskill && !(def.maxStacks && a.requires.some((r) => r.status === def.id)) && (def.endsOnWeaponskill === true || a.rangeYalms < 20) && active(def.id, t); if (s) spend(s, s.stacks, t); }
    if (isGcd) for (const def of job.statuses) {
      const s = def.endsOnOtherGcds && !a.requires.some((r) => r.status === def.id) && active(def.id, t);
      if (s) { spend(s, s.stacks, t); warnings.push(`Loses ${statusLabel(def.id)}`); }
    }
    for (const def of job.statuses) { const s = def.endsOn?.includes(a.id) && active(def.id, t); if (s) { warnings.push(`Loses ${def.maxStacks ? `${s.stacks} ` : ""}${statusLabel(def.id)}`); spend(s, s.stacks, t); } }
    paid.forEach((f) => f());
    if (mp) { const x = job.aspects!; setGauge(x.mp, Math.max(0, gauges[x.mp]! - mp.mp), t); setGauge(x.hearts, gauges[x.hearts]! - mp.hearts, t); }
    /** What Astral Fire and Umbral Ice do to its damage. */
    const aspected = a.aspect === "fire" ? (fire ? job.aspects!.own[fire - 1]! : ice ? job.aspects!.other[ice - 1]! : 1) : a.aspect === "ice" && fire ? job.aspects!.other[fire - 1]! : 1;
    let extraPotency = 0;
    if (a.category === "weaponskill" && a.shape === "single") for (const d of job.statuses) if (d.addsPotency && warm.has(d.id)) extraPotency += d.addsPotency;
    if (form?.potency && inForm) extraPotency += form.potency;
    if (a.fury && gauges[a.fury.gauge]! >= 1) { extraPotency += a.fury.potency; setGauge(a.fury.gauge, gauges[a.fury.gauge]! - 1, t); }
    if (a.perGauge) { extraPotency += a.perGauge.potency * gauges[a.perGauge.gauge]!; setGauge(a.perGauge.gauge, 0, t); }
    if (a.blitz) {
      for (const g of [...forms!.chakra, ...(a.blitz === "nadi" ? forms!.nadi : [])]) setGauge(g, 0, t);
      const timer = active(forms!.timer, t);
      if (timer) spend(timer, timer.stacks, t);
    }
    if (form) {
      if (balance) {
        spend(balance, 1, t);
        grant(forms!.timer, t, forms!.timerMs, 1, forms!.timerMs);
        setGauge(form.chakra, gauges[form.chakra]! + 1, t);
        if (anyForm) warnings.push(`Loses ${statusLabel(forms!.any)}`);
      }
      for (const f of [...forms!.all, forms!.any]) { const s = active(f, t); if (s) spend(s, s.stacks, t); }
      grant(form.next, t, forms!.durationMs, 1);
    }
    if (cd) {
      if (cd.charges === cd.max) cd.rechargeAt = t + cd.recastMs;
      cd.charges--;
    }
    const recastMs = a.ninjutsu ? prepMs + (chain && a.ninjutsu.steps < 3 ? CHAIN_MS : NINJUTSU_MS) : isGcd ? (a.recastScalesWithSpeed ? quicker(variant?.recastMs ?? a.recastMs, t, faster?.speeds!.percent) : a.recastMs) : 0;
    const lock = prepMs + (castMs ? castMs + (a.limitBreak ? a.animationLockMs! : 100) : a.animationLockMs ?? job.defaults.animationLockMs) + settings.extraLockMs;
    // In a log, the last moment before the press counts, and a few hundredths are only the server's timing.
    const late = Math.max(0, (input.happened ? Math.min(now, t) : now) - gcdReady), clipMs = isGcd && seenGcd && !(input.happened && late < LOG_SLACK_MS) ? late : 0;
    const snapshotMs = t + castLocks(castMs) + prepMs;
    /** When buffs, debuffs and DoTs go on. */
    const done = snapshotMs;
    if (faster) {
      const s = active(faster.id, t)!, { then } = faster.speeds!;
      spend(s, 1, t);
      if (s.stacks <= 0 && then) grant(then.status, done, then.durationMs, 1);
    }
    const impactMs = snapshotMs + (a.applicationDelayMs ?? job.defaults.applicationDelayMs);
    if (a.shifts) {
      const x = job.aspects!, to = a.shifts.to === "other" ? (fire ? "ice" : "fire") : a.shifts.to, n = a.shifts.stacks === "more" ? Math.min(3, (to === "fire" ? fire : ice) + 1) : a.shifts.stacks;
      const was = active(to === "fire" ? x.ice : x.fire, t), same = active(x[to], t);
      if (x.paradox && (to === "fire" ? ice === 3 && gauges[x.hearts]! >= 3 : fire === 3)) { if (active(x.paradox, t)) warnings.push(`${statusLabel(x.paradox)} was already up, so one is wasted`); grant(x.paradox, done, 7_200_000, 1); }
      if (to === "ice" && x.soul && gauges[x.soul]) { warnings.push(`Loses ${gaugeCount(gauges[x.soul]!, x.soul)}`); setGauge(x.soul, 0, t); }
      if (!same) grant(x.thunder, done, 7_200_000, 1);
      // Ends just after the new one starts, so the damage bonus they share never has a gap.
      if (was) spend(was, was.stacks, done + 1);
      else if (!same) for (const g of job.gauges) if (g.passiveRegen?.starts) regenAt.set(g.id, endAfter(fight, done, g.passiveRegen.everyMs));
      if (same) same.stacks = n; else grant(x[to], done, 7_200_000, n);
    }
    const fought = combatMs !== null;
    /** Gauges fill when a skill goes off, even if its hit then finds nothing: at the press, or when a cast locks in. */
    const whenDone = (run: () => void) => (done > t ? pending.push({ at: done, gauge: "", amount: 0, warnings, run }) : run());
    if (attacks && combatMs === null) {
      combatMs = Math.max(0, impactMs);
      const late = pullHit !== null && isGcd && !focus && step.atMs === undefined && !step.waitMs && impactMs > pullHit + 1 && !results.some((r) => !r.problem && actions.get(r.actionId)!.needsCombat);
      if (late) warnings.push(`Lands at ${formatTime(impactMs, 2)}, not ${formatTime(pullHit, 2)}, because of what's before it. Give the row more prepull time`);
    }
    const lands = !a.needsTarget && !a.potency ? true : targetsAt(fight, impactMs) > 0;
    const onOther = !!step.otherEnemy && a.shape === "single" && enemiesAt(fight, impactMs) > 1;
    const enemiesHit = a.shape === "aoe" ? Math.min(step.targets ?? 1, enemiesAt(fight, impactMs)) : 1;

    const sureCrit = !!surge || !!a.sureCrit || (!!form?.sureCrit && inForm);
    // On average: the chance of a critical hit is how much of one you get.
    let chance: StepResult["chance"];
    if (job.critGauge && !a.noCritGauge && a.category === "weaponskill" && a.potency) {
      const { gauge, chance: id, percent = 100 } = job.critGauge, extra = critRateAt(snapshotMs) + partyAt(snapshotMs).reduce((n, w) => n + w.critRate, 0), always = sure || sureCrit;
      const p = ((always ? 1 : Math.min(1, baseCritRate(gear.stats.crit, levelOf(job)) + extra)) * percent) / 100, rate = always ? undefined : input.procs?.[id];
      const amount = p === 1 ? 1 : step.proc !== undefined ? Number(step.proc) : rate !== undefined ? Math.min(1, rate / 100 + extra) : p;
      if (p < 1) { chance = { id, p, got: amount }; chances.push({ id, p, tries: 1, got: amount }); }
      whenDone(() => gain(gauge, amount, warnings, done));
    }
    /** MP is the exception: an attack gives it when its hit lands, or would have landed. Real MP in logs shows both. */
    const giveMp = (run: (ms: number) => void) => { if (!a.potency) whenDone(() => run(done)); else pending.push({ at: impactMs, gauge: "", amount: 0, warnings, run }); };
    if (job.aspects && ice && (a.aspect === "ice" || a.restoresMp)) { const { mp: g, restores } = job.aspects; giveMp((ms) => setGauge(g, Math.min(limit(g, ms), gauges[g]! + restores[ice - 1]!), ms)); }
    if (a.potency) {
      const used = [sureBuff?.id, surge?.id, a.sureHit && a.sureHit !== true && active(a.sureHit.during, t) ? a.sureHit.during : null, variant?.potency ? variant.status : null, stacked ? a.potencyByStacks!.status : null, manyHits !== (a.hits ?? 1) ? a.hitsWith!.status : null, ...(a.category === "weaponskill" && a.shape === "single" ? warm : []), ...(form && inForm && (form.potency || form.sureCrit) ? [balance ? forms!.balance : anyForm ? forms!.any : form.in] : [])].filter((x) => !!x) as string[];
      for (let i = 0; i < manyHits; i++) addHit({ stepId: step.id, name: a.name, kind: a.petHit ? "pet" : "direct", snapshotMs: a.actsAfterMs !== undefined ? t + a.actsAfterMs : snapshotMs, impactMs, onOther, physical: a.physical, used, rules: sure ? { sureCrit: true, sureDirect: true } : sureCrit ? { sureCrit: true } : undefined }, aspected * (stacked ?? variant?.potency ?? (Array.isArray(a.growsWithCost) ? a.growsWithCost[Math.min(a.growsWithCost.length, Math.round(share)) - 1]! : fullPotency(a) * (a.growsWithCost ? share : 1))) + extraPotency, step.targets, a.falloff);
    }
    if (a.ticks) {
      // A DoT on the boss: ticks with no boss, or after a phase change, are lost.
      const k = a.ticks;
      // If the hit that puts it on finds nothing, there's no DoT either.
      // It goes on when the skill lands, with the buffs from the press. One you have to keep holding starts right away.
      const on = k.channel ? done : impactMs, removed = a.needsTarget && !lands ? on : statusDefs.get(a.id)?.ground ? Infinity : nextPhaseChange(fight, on);
      const at = k.immediate ? [on] : [];
      for (let i = 0; i < k.count; i++) at.push(on + k.intervalMs / 2 + i * k.intervalMs);
      const dot = { replacedMs: Infinity }, old = dots.get(k.family ?? a.id);
      if (lands || !a.needsTarget) {
        const left = old?.ticks.filter((x) => x >= on && x < old.lostFrom).length ?? 0;
        if (left) base.warnings.push(`Replaces the last one early, so ${left} tick${left > 1 ? "s" : ""} of it ${left > 1 ? "are" : "is"} lost`);
        if (old) old.dot.replacedMs = on;
        dots.set(k.family ?? a.id, { dot, ticks: at, lostFrom: removed });
      }
      for (const x of at) addHit({ dot, stepId: step.id, name: `${a.name} (tick)`, kind: "tick", snapshotMs: done, impactMs: x, lostFrom: removed }, variant?.tick ?? k.potency, step.targets);
    }
    if (a.refreshes) {
      let any = false;
      for (const id of a.refreshes) {
        const old = dots.get(id), k = actions.get(id)!.ticks!, end = old && old.ticks.at(-1)! + k.intervalMs / 2;
        if (!old || !lands || impactMs >= end! || impactMs >= old.lostFrom) continue;
        any = true;
        const left = old.ticks.filter((x) => x >= impactMs).length;
        if (left > 1) warnings.push(`Starts ${actions.get(id)!.name} again early, so ${left} ticks of it are lost`);
        old.dot.replacedMs = impactMs;
        const dot = { replacedMs: Infinity }, at = Array.from({ length: k.count }, (_, i) => impactMs + k.intervalMs / 2 + i * k.intervalMs), lostFrom = nextPhaseChange(fight, impactMs);
        dots.set(id, { dot, ticks: at, lostFrom });
        for (const x of at) addHit({ dot, stepId: step.id, name: `${actions.get(id)!.name} (tick)`, kind: "tick", snapshotMs: done, impactMs: x, lostFrom }, k.potency);
      }
      if (!any) warnings.push(`Neither ${a.refreshes.map((id) => actions.get(id)!.name).join(" nor ")} is on the target, so there's nothing to start again`);
    }
    if (a.ticks?.channel) breath = { id: a.id, dot: dots.get(a.id)!.dot, ticks: dots.get(a.id)!.ticks, warnings };
    if (a.alsoHits && active(a.alsoHits.during, t) && (!a.combo || inCombo)) addHit({ stepId: step.id, name: a.alsoHits.name, kind: "direct", snapshotMs, impactMs }, a.alsoHits.potency, step.targets);
    if (a.summon) { summons.push(() => summonPet(step, a, t, share)); lastPet.set(a.id, step.id); }
    if (a.finishesPet) { const id = lastPet.get(a.finishesPet.action); if (id) finished.set(id, { at: t, firstMs: t + a.finishesPet.delayMs }); }
    if (a.category === "weaponskill" && a.potency && lands) weaponskills.push(impactMs);
    if (a.setsOff && counting.get(a.setsOff)) counting.get(a.setsOff)!.endMs = impactMs;
    if (a.countsHits) {
      const { potency, max, durationMs } = a.countsHits, run = { endMs: impactMs + durationMs };
      counting.set(a.id, run);
      // Once everything is planned, it's known how many landed in time.
      if (lands) summons.push(() => {
        const n = Math.min(max, weaponskills.filter((x) => x > impactMs && x <= run.endMs).length);
        if (n) addHit({ stepId: step.id, name: a.name, kind: "tick", snapshotMs, impactMs: run.endMs, lostFrom: nextPhaseChange(fight, impactMs), rules: { noLuck: true } }, potency * n);
        if (n < max && run.endMs < lastActionEndMs) warnings.push(`Only ${n} of ${max} weaponskills landed in time`);
      });
    }

    // Buffs such as Blood Weapon that pay out with each GCD.
    for (const def of job.statuses) {
      const s = def.onHit && a.category && a.potency && def.onHit.categories.includes(a.category) && !def.onHit.except?.includes(a.id) ? active(def.id, t) : null;
      if (!s) continue;
      spend(s, def.onHit!.consumeStacks, t);
      const pet = def.onHit!.pet;
      if (pet) addHit({ stepId: step.id, name: pet.name, kind: "pet", snapshotMs, impactMs }, a.shape === "aoe" ? pet.aoe : pet.potency, a.shape === "aoe" ? step.targets : 1);
      for (const [g, n] of Object.entries(def.onHit!.gauges)) if (g === "mp") giveMp((ms) => gain(g, n, warnings, ms)); else whenDone(() => gain(g, n, warnings, done));
    }
    let rolls: StepResult["rolls"];
    for (const e of a.effects) {
      if (e.type === "repertoire") { whenDone(() => repertoire(done)); continue; }
      if (e.type === "changeGauge" && e.whileAny && !e.whileAny.some((s) => active(s, t))) continue;
      if ((e.type === "changeGauge" || e.type === "grantStatus") && e.chance) {
        if (a.combo && !inCombo && !freed) continue;
        const certain = e.type === "grantStatus" && ((!!e.sureWith && quick?.id === e.sureWith) || (!!e.sureIfLower && before[e.sureIfLower[0]]! < before[e.sureIfLower[1]]!));
        if (!certain) { chance = draw(e.chance, step.proc); if (!chance.got) continue; }
        if (e.type === "grantStatus" && active(e.status, t)) warnings.push(`${statusLabel(e.status)} was already up, so one is wasted`);
      }
      if (e.type === "changeGauge") {
        if (e.onCombo && !inCombo && !freed && !inForm) continue;
        if (e.ifHit && step.shieldBreaks === false) continue;
        const into = e.orElse && gauges[e.gauge]! >= limit(e.gauge, t) ? e.orElse : e.gauge;
        if (e.gauge === "mp") giveMp((ms) => gain(into, e.amount, warnings, ms));
        else whenDone(() => gain(into, t < 0 && !fought && e.prepull ? Math.min(e.prepull, limit(into, t) - gauges[into]!) : e.amount, warnings, done));
      } else if (e.type === "consumeStatus") {
        const s = active(e.status, t);
        if (s) spend(s, e.stacks, t);
      } else if (e.type === "reduceCooldown") {
        const other = actions.get(e.action)!, c = charge(other, t);
        if (c.charges < c.max && (!e.during || during.has(e.during))) { c.rechargeAt -= e.ms; cuts.push({ key: cooldownKey(other), atMs: t, ms: e.ms }); }
      } else {
        if (songs?.each[e.status]) { rolls = startSong(e.status, t, warnings, step); continue; }
        if (e.ifSpent && share * a.costs[0]!.amount < e.ifSpent) continue;
        if (e.during && !during.has(e.during)) continue;
        if (statusDefs.get(e.status)?.debuff && a.needsTarget && !lands) continue;
        if (e.onlyExtends && !active(e.status, t)) continue;
        if (e.addsStacks) {
          const stacks = (active(e.status, t)?.stacks ?? 0) + 1;
          if (stacks < e.addsStacks.max) grant(e.status, t, e.durationMs ?? 3_600_000, stacks);
          else { const s = active(e.status, t); if (s) spend(s, s.stacks, t); grant(e.addsStacks.becomes, t, e.addsStacks.durationMs, 1); }
          continue;
        }
        if (e.ifShieldBreaks && step.shieldBreaks === false) continue;
        if (e.ifShieldBreaks) {
          pending.push({ at: done + (step.shieldBreakMs ?? SHIELD_BREAK_MS), gauge: "", amount: 0, warnings, run: (ms) => {
            if (active(e.status, ms)) warnings.push(`${statusLabel(e.status)} was already up when the shield broke, so one is wasted`);
            grant(e.status, ms, e.durationMs ?? 3_600_000, e.stacks ?? 1);
          } });
          continue;
        }
        const cap = e.endsWith ? (active(e.endsWith, t)?.endMs ?? t) - t : Infinity;
        const def = statusDefs.get(e.status), lasts = Math.min(cap, (e.durationMs ?? 3_600_000) + (e.at === "impact" || e.durationMs === undefined || e.extendToMaxMs ? 0 : def?.debuff ? (e.fromLanding ? impactMs - done : 0) : e.fromPress ? 0 : a.applicationDelayMs ?? 0));
        if (lasts <= 0) continue;
        for (const other of [def?.excludes ?? []].flat()) {
          const clash = active(other, t);
          if (clash) { spend(clash, clash.stacks, t); warnings.push(`Loses ${statusLabel(other)}`); }
        }
        if (job.forms?.any === e.status) {
          if (active(e.status, t)) warnings.push(`${statusLabel(e.status)} was already up, so one is wasted`);
          for (const f of job.forms.all) { const s = active(f, t); if (s) spend(s, s.stacks, t); }
        }
        if ((def?.endsOnOtherGcds || def?.wasted) && active(e.status, t)) warnings.push(`${statusLabel(e.status)} was already up, so one is wasted`);
        // A debuff that starts when the hit lands, such as Kunai's Bane, lasts its full time from there.
        if (e.stacksTo && (active(e.status, t)?.stacks ?? 0) >= e.stacksTo) warnings.push(`${statusLabel(e.status)} was already full, so one is wasted`);
        const from = e.at === "impact" ? impactMs : def?.debuff || castMs ? done : t + prepMs;
        if (!def?.others || !onOther) grant(e.status, from, lasts, e.stacksTo ? Math.min(e.stacksTo, (active(e.status, t)?.stacks ?? 0) + 1) : e.perUsed ? used : e.stacks ?? 1, e.extendToMaxMs);
        partyPays(statuses.get(e.status), def, from, lasts);
        if (def?.others && (onOther || enemiesHit > 1)) grant(def.others, t, lasts, 1, e.extendToMaxMs);
      }
    }
    if (job.dualcast && castMs && a.category === "spell") grant(job.dualcast.status, done, job.dualcast.durationMs, 1);
    if (a.channel) for (let i = 1; i <= a.channel.count; i++) for (const [gauge, amount] of Object.entries(a.channel.gauges)) pending.push({ at: t + i * a.channel.everyMs, gauge, amount, warnings, channel: true });
    if (!lands) warnings.push(a.limitBreak ? "The target is gone when this lands, so it does nothing" : "Ghosted: the target is gone when this lands, so it does 0 damage. You still get its gauge and combo");

    if (a.comboTrack || !a.preservesCombo) {
      if (leadsOn(job, a)) combos.set(track, { id: a.id, at: t });
      else combos.delete(track);
    }

    // A cast longer than the GCD, such as Soulsow, holds the next one up. That isn't clipping.
    if (isGcd) { gcdReady = t + Math.max(recastMs, castMs ? lock : 0); seenGcd = true; }
    // An unsnapped weave in empty time starts afresh. The time before it was left empty on purpose, so it isn't clipping.
    // A limit break holds the next GCD up on purpose, so that isn't clipping either.
    else if (a.limitBreak || ((base.heldMs > 0 || input.happened) && t > gcdReady)) seenGcd = false;
    now = t + lock;
    lastActionEndMs = Math.max(lastActionEndMs, Math.min(windowEndMs, Math.max(now, isGcd ? gcdReady : 0)));
    // Nothing else can be pressed during a cast, so "after" it includes what it gives.
    if (done > t) advance(done);
    results.push({ ...base, pressMs: t, freeMs: now, recastMs, castMs, ...(!castMs && (quick || variant?.instant) ? { instantFrom: quick?.id ?? variant!.status } : {}), clipMs, targetWaitMs, problem: null, ...(disagrees.length ? { disagrees } : {}), inCombo: inCombo || (!!freed && !!a.combo), maxTargets: maxTargets.get(step.id) ?? 1, after: snapshot(t), ...(chance ? { chance } : {}), ...(rolls ? { rolls } : {}) });
  };
  /** Everything a step can change, apart from notes on earlier ones. */
  const fork = () => {
    const undo = remember(), was = { chainLast, breath, combatMs, now, gcdReady, seenGcd, lastActionEndMs }, lists = [results, late, attacks, summons, emptyTime, weaponskills].map((l) => [l as unknown[], l.length] as const);
    const maps = [combos, dots, finished, counting, lastPet].map((m) => [m as Map<string, unknown>, [...m]] as const), ends = [...dots.values()].map((d) => [d.dot, d.dot.replacedMs] as const), counts = [...counting.values()].map((c) => [c, c.endMs] as const);
    return () => {
      undo();
      ({ chainLast, breath, combatMs, now, gcdReady, seenGcd, lastActionEndMs } = was);
      for (const [l, n] of lists) l.length = n;
      for (const [m, old] of maps) { m.clear(); for (const [k, v] of old) m.set(k, v); }
      for (const [d, ms] of ends) d.replacedMs = ms;
      for (const [c, ms] of counts) c.endMs = ms;
    };
  };
  const attempt: Try = (steps) => {
    const back = fork(), from = results.length;
    steps.forEach(play);
    const bad = results.slice(from).find((r) => r.problem), atMs = results.at(-1)?.pressMs ?? 0;
    back();
    const last = actions.get(steps.at(-1)!.actionId), cd = last && cooldowns.get(cooldownKey(last));
    let charges = cd?.charges ?? last?.charges ?? 0;
    for (let at = cd?.rechargeAt ?? 0; cd && charges < cd.max && at <= atMs; at += cd.recastMs) charges++;
    return { problem: bad?.problem ?? null, atMs, charges, waitMs: bad?.problem?.code === "cooldown" ? bad.problem.readyAtMs - bad.pressMs : 0 };
  };
  const stop = probes && Math.max(...probes.keys());
  for (const [i, step] of input.steps.entries()) {
    probes?.get(i)?.(attempt);
    if (i === stop) break;
    play(step);
  }
  if (probes) {
    if (stop! >= input.steps.length) probes.get(stop!)!(attempt);
    return { steps: results, hits, windowStartMs, windowEndMs, lastActionEndMs, gaugeLog, buffs: [], windows: [], pets, cuts, chances, skillSpeed: gear.stats.skillSpeed, party: input.party ?? [] };
  }
  // Pets last, because they wait for your hits.
  summons.forEach((f) => f());
  // Let the last hits pay out, so waste warnings on them still show.
  advance(now + 5000);

  // ── Auto-attacks: swing whenever something can be hit, once the row has any action that works ──
  const fighting = job.autoAttack.potency > 0 && results.some((s) => !s.problem);
  // The timer stands still during cast bars, until the cast locks in.
  const still = results.filter((s) => !s.problem && s.castMs > 0).map((s) => ({ startMs: s.pressMs, endMs: s.pressMs + castLocks(s.castMs) + SERVER_STEP_MS })).sort((a, b) => a.startMs - b.startMs);
  /** When a timer that starts at `from` and runs for `ms` is done. */
  const waited = (from: number, ms: number) => {
    let end = from + ms, seen = from;
    for (const s of still) {
      if (s.startMs >= end) break;
      const start = Math.max(s.startMs, seen);
      if (s.endMs > start) { end += s.endMs - start; seen = s.endMs; }
    }
    return Math.round(end);
  };
  for (let t: number | null = fighting ? nextTargetable(fight, windowStartMs) : null; t !== null && t < windowEndMs; ) {
    const at: number = t;
    const busy = still.find((s) => at > s.startMs && at < s.endMs);
    // Some buffs don't stop the timer, only the swing. Once it's due, the game tries again about every second.
    const quiet = buffLog.find((b) => statusDefs.get(b.id)?.stopsAutos && at > b.span.startMs && at < upUntil(b.span));
    if (quiet) { t = nextTargetable(fight, at + AUTO_RETRY_MS); continue; }
    if (busy) { t = nextTargetable(fight, busy.endMs); continue; }
    addHit({ stepId: null, name: "Auto-attack", kind: "auto", snapshotMs: at, impactMs: at + 600, physical: true, ignore: job.aspects && [job.aspects.fire, job.aspects.ice] }, job.autoAttack.potency);
    t = nextTargetable(fight, waited(at, Math.ceil(fl((gear.weaponDelayMs * (100 - hasteAt(at, true))) / 100) / SERVER_STEP_MS) * SERVER_STEP_MS));
  }
  late.forEach((f) => f());
  hits.sort((x, y) => x.impactMs - y.impactMs);
  const buffs = buffLog.map(({ id, span }) => {
    const endMs = upUntil(span);
    const used = results.find((r) => !r.problem && r.pressMs >= span.startMs && r.pressMs < endMs && actions.get(r.actionId)!.requires.some((q) => q.status === id));
    const b = { id, startMs: span.startMs, endMs, ...(used && !job.songs?.each[id] && !statusDefs.get(id)?.damageMultiplier && !statusDefs.get(id)?.maxStacks ? { usedMs: used.pressMs } : {}), ...((statusDefs.get(id)?.maxStacks ?? 1) > 1 ? { stacks: span.given } : {}), ...((statusDefs.get(id)?.maxStacks ?? 1) > 1 && span.stacks > 0 && span.endMs <= span.removedMs ? { left: span.stacks } : {}) };
    return statusDefs.get(id)?.debuff ? { ...b, away: downtimes(fight, b.startMs, b.endMs) } : b;
  });
  const windows = unseen.map(({ id, span }) => ({ id, startMs: span.startMs, endMs: upUntil(span) }));
  return { steps: results, hits, windowStartMs, windowEndMs, lastActionEndMs, gaugeLog, buffs, windows, pets, cuts, chances, skillSpeed: gear.stats.skillSpeed, party: input.party ?? [] };
}

const countedHits = (sim: SimResult, end: number) => sim.hits.filter((h) => h.impactMs <= (h.kind === "direct" ? sim.windowEndMs : end));
/** Everything that counts for DPS up to a moment. */
export const landedHits = (sim: SimResult, untilMs: number) => countedHits(sim, Math.min(untilMs, sim.windowEndMs)).filter((h) => !h.ghosted);

/**
 * Everything that found nothing to hit. When the timeline runs to the end of the fight, that includes what was still
 * on its way or ticking when the boss died. A section that ends earlier says nothing about what comes after it.
 */
export function lostHits(sim: SimResult, fight: Fight) {
  const over = (at: number) => sim.windowEndMs >= fight.durationMs && at > sim.windowEndMs;
  const lost = sim.hits.filter((h) => h.stepId && (over(h.impactMs) || (h.ghosted && h.impactMs <= sim.windowEndMs)));
  return {
    over,
    ghosts: lost.filter((h) => h.kind === "direct"),
    ticks: lost.filter((h) => h.kind === "tick"),
    pets: sim.pets.map((p) => ({ stepId: p.stepId, actions: p.actions.filter((x) => x.lost && (x.startMs === null || x.startMs < sim.windowEndMs || over(x.startMs))) })).filter((p) => p.actions.length),
  };
}

/**
 * Totals up to a moment. Give every row the same moment, or the comparison is unfair.
 * What the player presses counts in full as soon as it's placed. Things that run on
 * their own timer (pets, DoT ticks, auto-attacks) count hit by hit, as the timeline
 * reaches them.
 * Hits after the end of the fight or section never count.
 */
export function totals(sim: SimResult, fight: Fight, untilMs: number): Totals {
  const end = Math.min(untilMs, sim.windowEndMs);
  const spanMs = Math.max(1, end - sim.windowStartMs);
  const landed = landedHits(sim, end), { ghosts, ticks, pets } = lostHits(sim, fight);
  // Auto-attacks count for DPS but not potency, because the player doesn't plan them.
  const planned = landed.filter((h) => h.kind !== "auto");
  const down = downtimes(fight, sim.windowStartMs, end).reduce((n, d) => n + d.endMs - d.startMs, 0);
  const rolling = sim.steps
    .filter((s) => !s.problem && s.recastMs)
    .reduce((n, s) => n + Math.max(0, Math.min(s.pressMs + s.recastMs, end) - Math.max(s.pressMs, sim.windowStartMs)), 0);
  const sum = (list: Hit[], f: (h: Hit) => number) => list.reduce((n, h) => n + f(h), 0);
  const potency = sum(planned, (h) => h.potency);
  return {
    potency,
    pps: potency / (spanMs / 1000),
    dps: sum(landed, (h) => h.damage) / (spanMs / 1000),
    partyDps: sum(landed, (h) => h.damage - h.alone) / (spanMs / 1000),
    partyPotency: sum(planned, (h) => (h.damage ? h.potency * (1 - h.alone / h.damage) : 0)),
    ghosted: ghosts.length,
    lostTicks: ticks.length,
    lostPetHits: pets.reduce((n, p) => n + p.actions.length, 0),
    ghostedPotency: sum(ghosts, (h) => h.potency),
    clipMs: sim.steps.reduce((n, s) => n + s.clipMs, 0),
    gcdUptimePct: Math.min(100, (rolling / Math.max(1, spanMs - down)) * 100),
    problems: sim.steps.filter((s) => s.problem).length,
  };
}

export interface Insertion { problem: Problem | null; waitMs: number; breaks: number; /** When the last of them would be pressed. */ atMs: number }

/** What would happen if these steps were inserted at `index`? Pass `before` when trying several, to save work. */
export function tryInsert(input: SimInput, index: number, added: Step | Step[], before = simulate(input)): Insertion {
  const list = [added].flat();
  const after = simulate({ ...input, steps: [...input.steps.slice(0, index), ...list, ...input.steps.slice(index)] });
  const bad = after.steps.slice(index, index + list.length).find((s) => s.problem);
  const wasBroken = new Set(before.steps.filter((s) => s.problem).map((s) => s.stepId));
  return {
    problem: bad?.problem ?? null,
    atMs: after.steps[index + list.length - 1]?.pressMs ?? 0,
    waitMs: bad?.problem?.code === "cooldown" ? bad.problem.readyAtMs - bad.pressMs : 0,
    breaks: after.steps.filter((s, i) => i >= index + list.length && s.problem && !wasBroken.has(s.stepId)).length,
  };
}

/** Where a skill would go, and whether it works there. */
export interface Placement { problem: Problem | null; waitMs: number; atMs: number; /** Ready when it's pressed there, before it spends one. */ charges: number; /** Combo skills added before it. */ fill: ActionDef[] }

/**
 * Tries many skills at once, each at its own place in the row. The row is only played once, up to there.
 *
 * A combo skill used too early brings the skills before it along. It adds as few as it can: after Hard Slash,
 * Souleater only adds Syphon Strike. A combo already under way is only broken to do this with `breakCombo`. When two
 * combos lead to the same skill (Drakesbane), it takes the one used longest ago, or the first one listed.
 */
export function tryPlaces(input: SimInput, wanted: { index: number; step: Step; breakCombo?: boolean }[]): Placement[] {
  const byId = new Map(input.job.actions.map((a) => [a.id, a])), out: Placement[] = [], probes = new Map<number, (attempt: Try) => void>();
  const place = (attempt: Try, index: number, step: Step, breakCombo: boolean): Placement => {
    // Only the first one added can break anything. The rest follow on from it.
    const mayBreak = breakCombo ? { breaksCombo: true } : {};
    const first = attempt([{ ...step, ...mayBreak }]);
    let open = [{ fill: [] as ActionDef[], result: first }];
    while (open.length) {
      const works = open.filter((o) => !o.result.problem);
      if (works.length) {
        const shared = (a: ActionDef) => works.every((o) => o.fill.includes(a));
        const lastUse = (fill: ActionDef[]) => Math.max(-1, ...fill.filter((a) => !shared(a)).map((a) => input.steps.slice(0, index).findLastIndex((s) => s.actionId === a.id)));
        const best = works.length === 1 ? works[0]! : works.reduce((a, b) => (lastUse(b.fill) < lastUse(a.fill) ? b : a));
        return { ...best.result, fill: best.fill };
      }
      open = open.filter((o) => o.result.problem?.code === "combo").flatMap(({ fill }) => {
        const at = fill[0] ?? byId.get(step.actionId);
        return (at ? follows(at) : []).map((id) => byId.get(id)!).filter((a) => a && !fill.includes(a)).map((a) => {
          const next = [a, ...fill];
          return { fill: next, result: attempt([...next.map((x, i) => ({ id: `fill-${i}`, actionId: x.id, ...(i ? {} : mayBreak) })), step]) };
        });
      });
    }
    return { ...first, fill: [] };
  };
  for (const index of new Set(wanted.map((w) => w.index))) probes.set(index, (attempt) => wanted.forEach((w, i) => { if (w.index === index) out[i] = place(attempt, index, w.step, !!w.breakCombo); }));
  if (wanted.length) simulate(input, probes);
  return out;
}
export const tryPlace = (input: SimInput, index: number, step: Step, breakCombo = false): Placement => tryPlaces(input, [{ index, step, breakCombo }])[0]!;

const LABELS: Record<string, string> = { mp: "MP", blood: "Blood", beast: "Beast", cartridges: "Cartridges", focus: "Focus", soul: "Soul", shroud: "Shroud", void_shroud: "Void Shroud", opo_opo_fury: "Opo-opo's Fury", palette: "Palette", depictions: "Creatures", demi: "Demi-summons", umbral_hearts: "Umbral Hearts", raptor_fury: "Raptor's Fury", coeurl_fury: "Coeurl's Fury" };
/** The cast of one step, in words. */
/** Only limit breaks hold you for this long after their cast. */
const LONG_LOCK_MS = 1800;
export const castText = (s: StepResult) => {
  if (s.problem) return null;
  const held = s.freeMs - s.pressMs - s.castMs > LONG_LOCK_MS, bar = `${(s.castMs / 1000).toFixed(2)}s cast until ${formatTime(s.pressMs + s.castMs, 2)}`;
  if (held) return `${s.castMs ? `${bar}, then l` : "L"}ocked until ${formatTime(s.freeMs, 2)}`;
  return s.castMs ? `${bar}, move from ${formatTime(s.pressMs + castLocks(s.castMs), 2)}` : s.instantFrom ? `Instant, uses ${statusLabel(s.instantFrom)}` : null;
};
export const gaugeLabel = (id: string) => LABELS[id] ?? statusLabel(id);
/** "1 Coil", "2 Coils". */
export const gaugeCount = (n: number, id: string) => `${n.toLocaleString("en-US")} ${n === 1 ? gaugeLabel(id).replace(/([^su])s$/, "$1") : gaugeLabel(id)}`;
export const statusLabel = (id: string) => id === "deaths_design_others" ? "Death's Design (others)" : id.split("_").map((w, i) => (i && /^(of|or|the|to)$/.test(w) ? w : w[0]!.toUpperCase() + w.slice(1))).join(" ").replace("Dragons ", "Dragon's ").replace(/ Ii$/, " II").replace("Opo Opo", "Opo-opo").replace(/\b(Hunter|Swiftskin|Grimhunter|Grimskin|Fellhunter|Fellskin|Kunai|Wanderer|Mage|Army|Hawk|Ifrit|Titan|Garuda|Ruby)s\b/g, "$1's").replace(/^(Fires|Winds) /, (w) => `${w.slice(0, -2)}'s `).replace("Deaths ", "Death's ");
export { seconds };
