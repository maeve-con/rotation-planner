// Turns an ordered list of steps into times, resources, hits and totals.
// Pure: same input, same output. No UI, storage or network code belongs here.
import { bothHastes, critRate as baseCritRate, damageModel, fl, recastWithSpeed, type HitKind, type HitRules, type Roll } from "./damage";
import type { ActionDef, Fight, GearSet, InitialState, JobData, Step } from "./types";

export interface Settings {
  /** Added to every animation lock, for ping and server delay. */
  extraLockMs: number;
  partyBonusPct: number;
  /** When the first hit of the fight lands. The first GCD goes off early enough for that. null: it's pressed at 0:00. Left out: the usual. */
  pullHitMs?: number | null;
}
export const MAX_PULL_HIT_MS = 200;
export const DEFAULT_SETTINGS: Settings = { extraLockMs: 100, partyBonusPct: 5, pullHitMs: 100 };

export interface SimInput {
  job: JobData;
  fight: Fight;
  gear: GearSet;
  steps: Step[];
  prepullMs: number;
  /** null = the whole fight. */
  focus: { startMs: number; endMs: number; initialState: InitialState } | null;
  settings: Settings;
  /** How often each kind of proc happens, in percent, instead of the usual. */
  procs?: Record<string, number>;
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
  /** GCDs only: time the GCD sat ready because of weaving. */
  clipMs: number;
  /** GCDs only: time spent waiting for a target. */
  targetWaitMs: number;
  /** Unsnapped only: empty time it holds open before itself. */
  heldMs: number;
  problem: Problem | null;
  warnings: string[];
  inCombo: boolean;
  /** Most enemies this could hurt when it lands. For a DoT, the best of its ticks. */
  maxTargets: number;
  after: StateSnapshot;
  /** The skill has a chance to do something, and how likely that really is (0 to 1). */
  chance?: { id: string; p: number };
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
  chances: Chance[];
  /** Times when a skill took time off another cooldown. */
  cuts: { key: string; atMs: number; ms: number }[];
  /**
   * When each status with a colour was up. It ends early when it's used up. `away`: parts of
   * a debuff with no boss to hurt. `usedMs`: when the skill it unlocks was used, if that didn't end it.
   */
  buffs: { id: string; startMs: number; endMs: number; usedMs?: number; away?: { startMs: number; endMs: number }[] }[];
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
  const total = Math.abs(ms) / 1000;
  const m = Math.floor(total / 60);
  const s = (total - m * 60).toFixed(decimals);
  return `${sign}${m}:${s.padStart(decimals ? 3 + decimals : 2, "0")}`;
}

/** Time left, rounded up so it never reads 0 while something is still on cooldown. */
export const secondsLeft = (ms: number) => (Math.ceil(ms / 100 - 1e-6) / 10).toFixed(1);

/** The skills a combo skill can come after. */
export const follows = (a: ActionDef): string[] => (a.combo ? [a.combo, ...(a.comboAlso ?? [])] : []);
/** What can follow a combo skill. Some combos branch, such as Storm's Path and Storm's Eye. */
const comboNext = (job: JobData, id: string) => job.actions.filter((x) => follows(x).includes(id));
export const leadsOn = (job: JobData, a: ActionDef) => comboNext(job, a.id).length > 0;
/** GCDs usually have no cooldown of their own. */
export const hasCooldown = (a: ActionDef) => a.kind !== "gcd" || a.cooldownMs !== undefined;
export const cooldownMs = (a: ActionDef, skillSpeed: number) => {
  const ms = a.kind === "gcd" ? a.cooldownMs ?? 0 : a.recastMs;
  return a.kind === "gcd" && a.recastScalesWithSpeed && !a.fixedCooldown ? recastWithSpeed(ms, skillSpeed) : ms;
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
interface ActiveStatus { startMs: number; endMs: number; stacks: number; removedMs: number }
const upUntil = (s: ActiveStatus) => Math.min(s.endMs, s.removedMs);
interface Cooldown { charges: number; max: number; recastMs: number; rechargeAt: number }

export function simulate(input: SimInput): SimResult {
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
  const cooldowns = new Map<string, Cooldown>();
  const combos = new Map<string, { id: string; at: number }>();
  const gauges: Record<string, number> = {};
  for (const g of job.gauges) gauges[g.id] = Math.min(g.highest ?? g.max, focus?.initialState.gauges[g.id] ?? g.start);
  let pending: { at: number; gauge: string; amount: number; warnings: string[]; channel?: boolean }[] = [];
  const regenAt = new Map(
    job.gauges.filter((g) => g.passiveRegen).map((g) => [g.id, windowStartMs + g.passiveRegen!.everyMs]),
  );

  const grant = (id: string, at: number, durationMs: number, stacks: number, maxMs?: number) => {
    const old = statuses.get(id);
    if (old && upUntil(old) > at && maxMs) {
      old.endMs = Math.min(old.endMs + durationMs, at + maxMs);
      return;
    }
    const def = statusDefs.get(id);
    const s = { startMs: at, endMs: at + durationMs, stacks, removedMs: def?.debuff ? nextPhaseChange(fight, Math.max(at, windowStartMs)) : Infinity };
    statuses.set(id, s);
    if (old) old.removedMs = Math.min(old.removedMs, at);
    if (def?.color) buffLog.push({ id, span: s });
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
    return bothHastes(Math.max(0, ...up.map((d) => Math.max(d?.haste ?? 0, (auto && d?.autoHaste) || 0))), job.haste ?? 0);
  };
  const quicker = (ms: number, t: number) => recastWithSpeed(ms, gear.stats.skillSpeed, hasteAt(t));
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
      max: a.charges, recastMs: cooldownMs(a, gear.stats.skillSpeed),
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
  const gain = (gauge: string, amount: number, warnings: string[], ms: number) => {
    const max = limit(gauge, ms);
    const next = (gauges[gauge] ?? 0) + amount;
    if (next - max > 0.05) {
      // One skill can fill a gauge twice. Say it once.
      const end = ` ${gaugeLabel(gauge)} (already near the cap)`, i = warnings.findIndex((w) => w.startsWith("Wastes ") && w.endsWith(end));
      const text = `Wastes ${round1(next - max + (i < 0 ? 0 : parseFloat(warnings[i]!.slice(7))))}${end}`;
      if (i < 0) warnings.push(text); else warnings[i] = text;
    }
    setGauge(gauge, Math.min(max, next), ms);
  };
  const advance = (t: number) => {
    const due = pending.filter((p) => p.at <= t).map((p) => ({ ...p, regen: false }));
    pending = pending.filter((p) => p.at > t);
    for (const [gauge, at] of regenAt) {
      const r = gaugeDefs.get(gauge)!.passiveRegen!;
      let next = at;
      for (; next <= t; next += r.everyMs) due.push({ at: next, gauge, amount: r.amount, warnings: [], regen: true });
      regenAt.set(gauge, next);
    }
    due.sort((a, b) => a.at - b.at);
    for (const d of due) { dropExtra(d.at); gain(d.gauge, d.amount, d.regen ? [] : d.warnings, d.at); }
    dropExtra(t);
  };
  const charge = (a: ActionDef, t: number): Cooldown => {
    const key = cooldownKey(a);
    const c = cooldowns.get(key) ?? { charges: a.charges, max: a.charges, recastMs: cooldownMs(a, gear.stats.skillSpeed), rechargeAt: 0 };
    while (c.charges < c.max && c.rechargeAt <= t) {
      c.charges++;
      c.rechargeAt += c.recastMs;
    }
    cooldowns.set(key, c);
    return c;
  };
  const snapshot = (t: number): StateSnapshot => ({
    gauges: { ...gauges },
    statuses: [...statuses].filter(([id]) => active(id, t)).map(([id, s]) => ({ id, remainingMs: s.endMs - t, stacks: s.stacks })),
  });

  const hits: Hit[] = [];
  /** `on`: the main enemy, or the others. Some debuffs are only on one of them. */
  const buffsAt = (t: number, ignore: string[] = [], on: "main" | "others" = "main") =>
    buffLog
      .filter((b) => (statusDefs.get(b.id)?.on ?? on) === on && !ignore.includes(b.id) && t > b.span.startMs && t < upUntil(b.span))
      .reduce((m, b) => m * (statusDefs.get(b.id)?.damageMultiplier ?? 1), 1);
  const critRateAt = (t: number, ignore: string[] = []) =>
    buffLog.filter((b) => !ignore.includes(b.id) && t > b.span.startMs && t < upUntil(b.span)).reduce((n, b) => n + (statusDefs.get(b.id)?.critRate ?? 0), 0);
  const boostedAt = (t: number) => potted && buffLog.some((b) => b.id === boost!.id && t > b.span.startMs && t < upUntil(b.span));
  /** Buff lookups wait until every step is known, because buffs can be extended later. */
  const late: (() => void)[] = [];
  const maxTargets = new Map<string, number>();
  /** When your own hits land on something. Pets wait for one. */
  const attacks: number[] = [];
  const addHit = (h: { stepId: string | null; name: string; kind: HitKind; snapshotMs: number; impactMs: number; ignore?: string[]; lostFrom?: number; rules?: HitRules; onOther?: boolean; dot?: { replacedMs: number } }, potency: number, targets = 1, falloff = 0) => {
    const ghosted = !targetsAt(fight, h.impactMs) || h.impactMs >= (h.lostFrom ?? Infinity);
    const most = Math.max(1, enemiesAt(fight, h.impactMs));
    if (h.kind === "direct" && !ghosted) attacks.push(h.impactMs);
    if (h.stepId) maxTargets.set(h.stepId, Math.max(most, maxTargets.get(h.stepId) ?? 1));
    const others = Math.min(targets, most) - 1;
    late.push(() => {
      // Ticks a newer use of the same DoT took the place of never happen.
      if (h.dot && h.impactMs >= h.dot.replacedMs) return;
      // Every enemy hit, each with its own debuffs.
      const each = [buffsAt(h.snapshotMs, h.ignore, h.onOther ? "others" : "main"), ...(others ? Array<number>(others).fill((1 - falloff) * buffsAt(h.snapshotMs, h.ignore, "others")) : [])];
      const spread = each.reduce((n, x) => n + x, 0), critRate = critRateAt(h.snapshotMs, h.ignore);
      const plain = model.hit(potency, h.kind), now = boostedAt(h.snapshotMs) ? potted! : model;
      const damage = critRate || h.rules || now !== model ? now.hit(potency, h.kind, { ...h.rules, critRate }) : plain;
      hits.push({
        stepId: h.stepId, name: h.name, kind: h.kind, snapshotMs: h.snapshotMs, impactMs: h.impactMs,
        potency: potency * spread * (damage / plain), damage: damage * spread, ghosted, roll: { ...now.roll(potency, h.kind, { ...h.rules, critRate }), each },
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
      const hits = attacks.filter((x) => x >= since && x < s.endMs);
      for (const e of emptyTime) { const first = Math.max(since, e.startMs); if (first < Math.min(e.endMs, s.endMs)) hits.push(first); }
      if (hits.length) return Math.max(at, Math.min(...hits));
      if (s.endMs >= lastActionEndMs) return at;
    }
    return null;
  };
  const summonPet = (step: Step, a: ActionDef, t: number) => {
    const s = a.summon!;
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
      const impactMs = startMs + job.defaults.applicationDelayMs;
      const maxTargets = x.aoe ? Math.max(1, enemiesAt(fight, impactMs)) : 1;
      const targets = Math.min(step.petTargets?.[i] ?? 1, maxTargets);
      addHit({ stepId: step.id, name: `${a.name}: ${x.name}`, kind: "pet", snapshotMs: startMs, impactMs, ignore: s.ignoresStatuses }, x.potency, targets, x.falloff);
      return { ...base, targets, maxTargets, lost: !targetsAt(fight, impactMs) };
    });
    pets.push({ stepId: step.id, startMs: t, endMs, away: downtimes(fight, t, endMs), actions: list });
  };

  // ── Steps ──
  const results: StepResult[] = [];
  const cuts: SimResult["cuts"] = [];
  /** The DoT each skill has on the boss. A new one takes the place of the old one. */
  const dots = new Map<string, { dot: { replacedMs: number }; ticks: number[]; lostFrom: number }>();
  let lastActionEndMs = windowStartMs;
  /** The mudra the last ninjutsu of Ten Chi Jin ended on. Each can be used once. */
  let chainLast: string | undefined;
  for (const step of input.steps) {
    const a = actions.get(step.actionId);
    const base = { stepId: step.id, actionId: step.actionId, recastMs: 0, clipMs: 0, targetWaitMs: 0, heldMs: 0, warnings: [] as string[], inCombo: false, maxTargets: 1 };
    const fail = (t: number, problem: Problem) =>
      results.push({ ...base, pressMs: t, freeMs: t, problem, after: snapshot(t) });
    if (!a) {
      fail(now, { code: "unknown-action", text: `"${step.actionId}" is not in this version of the job data` });
      continue;
    }
    const isGcd = a.kind === "gcd";
    /** The earliest an attack can start at the pull: early enough to land when the first hit should. */
    const attacks = a.needsTarget || (isGcd && !!a.potency);
    const pullPress = (from: number) => pullHit! - (a.applicationDelayMs ?? job.defaults.applicationDelayMs) - (a.ninjutsu && !(job.ninjutsu && active(job.ninjutsu.chain, from)) ? a.ninjutsu.steps * MUDRA_MS : 0)
      - (a.variants?.some((v) => v.instant && active(v.status, from)) ? 0 : a.castMs && a.recastScalesWithSpeed ? quicker(a.castMs, from) : a.castMs);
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
    let targetWaitMs = 0;
    // Mudra need no target, only the ninjutsu at the end.
    const chain = job.ninjutsu && active(job.ninjutsu.chain, t), prepMs = a.ninjutsu && !chain ? a.ninjutsu.steps * MUDRA_MS : 0;
    if (a.needsTarget && !targetsAt(fight, t + prepMs) && !(pullHit !== null && t < 0)) {
      const back = nextTargetable(fight, t + prepMs);
      if (back === null) { fail(t, { code: "no-target", text: "No target for the rest of the fight" }); continue; }
      if (!isGcd && t >= windowStartMs) {
        fail(t, { code: "no-target", text: `${a.name} needs a target. The boss is back at ${formatTime(back, 1)}` });
        continue;
      }
      // A cast can start before the pull, as long as it finishes after it.
      const first = prepMs ? Math.max(t, back - prepMs) : isGcd && a.castMs && t < windowStartMs && back === windowStartMs ? Math.max(t, back - (a.recastScalesWithSpeed ? quicker(a.castMs, t) : a.castMs)) : back;
      targetWaitMs = first - t;
      t = first;
    }
    advance(t);
    if (t >= windowEndMs) { fail(t, { code: "after-end", text: "This is after the end of the timeline" }); continue; }

    // Is it allowed?
    if (chain) {
      const step = 4 - chain.stacks, name = statusLabel(job.ninjutsu!.chain), kind = ["a one-mudra ninjutsu", "a two-mudra ninjutsu", "a three-mudra ninjutsu"][step - 1];
      const wrong = !a.ninjutsu ? `Only ninjutsu work during ${name}. Next is ${kind}` : a.ninjutsu.steps !== step ? `${name} needs ${kind} next` : step === 3 && a.ninjutsu.last === chainLast ? `${a.name} ends on the same mudra as the last ninjutsu, and ${name} only has each one once` : null;
      if (wrong) { fail(t, { code: "requirement", text: wrong }); continue; }
    }
    const cd = hasCooldown(a) && !(a.ninjutsu && (chain || active(job.ninjutsu!.free, t))) ? charge(a, t) : null;
    if (cd && cd.charges < 1) {
      fail(t, { code: "cooldown", readyAtMs: cd.rechargeAt, text: `${a.name} is on cooldown for another ${secondsLeft(cd.rechargeAt - t)}s` });
      continue;
    }
    const missing = a.requires.find((r) => !active(r.status, t));
    if (missing) { fail(t, { code: "requirement", text: `${a.name} needs ${statusLabel(missing.status)}` }); continue; }
    const oneOf = a.requiresAny?.map((s) => active(s, t)).find(Boolean);
    if (a.requiresAny && !oneOf) { fail(t, { code: "requirement", text: `${a.name} must come ${a.requiresAny.map((s) => statusLabel(s).replace(/^After/, "after")).join(" or ")}` }); continue; }
    if (a.needsCombat && t < 0 && combatMs === null) { fail(t, { code: "requirement", text: `${a.name} can only be used in combat, so not before the pull` }); continue; }
    const blocker = a.blockedBy?.find((s) => active(s, t));
    if (blocker) { fail(t, { code: "requirement", text: a.neverWorth ? blocker === a.id ? `${a.name} is already up, and using it again ${a.neverWorth}` : `${a.name} during ${statusLabel(blocker)} ${a.neverWorth}, so PPDP doesn't allow it` : job.actions.some((x) => x.replaces === a.id && x.requires.some((q) => q.status === blocker)) ? `${a.name} is replaced by another skill during ${statusLabel(blocker)}` : `${a.name} can't be used during ${statusLabel(blocker)}` }); continue; }

    if (a.needsEmpty?.gauges.some((g) => gauges[g])) { fail(t, { code: "requirement", text: `${a.name} can't be used while you have ${a.needsEmpty.name}` }); continue; }
    if (a.onlyBelow && (gauges[a.onlyBelow.gauge] ?? 0) >= a.onlyBelow.amount - TINY) { fail(t, { code: "resource", text: `${a.name} needs less than ${a.onlyBelow.amount} ${gaugeLabel(a.onlyBelow.gauge)}` }); continue; }
    // Monk's forms.
    const forms = job.forms, form = a.form;
    const balance = form && active(forms!.balance, t), anyForm = form && active(forms!.any, t);
    const inForm = !!form && !!(balance || anyForm || active(form.in, t));
    const noForm = form && !inForm ? forms!.all.find((f) => active(f, t)) : undefined;
    if (form?.must && !inForm) { fail(t, { code: "requirement", text: `${a.name} needs ${statusLabel(form.in)}` }); continue; }
    if (noForm && !step.breaksCombo) { fail(t, { code: "combo", canBreak: true, text: `${a.name} would break your ${statusLabel(noForm)}, and lose its own bonus` }); continue; }
    if (a.blitz) {
      const open = forms!.chakra.reduce((n, g) => n + gauges[g]!, 0), kinds = forms!.chakra.filter((g) => gauges[g]).length, nadi = forms!.nadi.every((g) => gauges[g]);
      const wrong = open !== 3 ? `${a.name} needs 3 Beast Chakra, you have ${open}`
        : a.blitz === "nadi" ? (nadi ? null : `${a.name} needs both Nadi`)
        : nadi ? `${a.name} is replaced by ${job.actions.find((x) => x.blitz === "nadi")!.name} while both Nadi are open`
        : kinds !== a.blitz ? `${a.name} needs ${a.blitz === 1 ? "3 of the same Beast Chakra" : `${a.blitz} kinds of Beast Chakra`}, you have ${kinds} kind${kinds > 1 ? "s" : ""}` : null;
      if (wrong) { fail(t, { code: "resource", text: wrong }); continue; }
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
    const breaks = next.length > 0 && alone && !!step.breaksCombo;
    if (next.length && !breaks) { fail(t, { code: "combo", canBreak: alone, text: `${a.name} would break the combo. ${next.map((x) => x.name).join(" or ")} ${next.length > 1 ? "come" : "comes"} next` }); continue; }
    if (a.combo && !inCombo && !freed) { fail(t, { code: "combo", text: `${a.name} must follow ${follows(a).map((id) => actions.get(id)?.name).join(" or ")}` }); continue; }
    const warnings = base.warnings;
    if (breaks) warnings.push(`Breaks the combo after ${actions.get(lastId!)!.name}`);
    let short: string | null = null;
    const paid: (() => void)[] = [];
    for (const c of a.costs) {
      const free = c.freeWith && active(c.freeWith, t);
      if (free) { paid.push(() => spend(free, 1, t)); continue; }
      const have = gauges[c.gauge] ?? 0;
      if (have < c.amount - TINY) {
        const regen = gaugeDefs.get(c.gauge)?.passiveRegen;
        if (regen && have + regen.amount >= c.amount) warnings.push(`${c.amount - have} ${gaugeLabel(c.gauge)} short. Only works if a regen tick lands first`);
        else { short = `${a.name} needs ${gaugeCount(c.amount, c.gauge)}, you have ${round1(have)}`; break; }
      }
      paid.push(() => { setGauge(c.gauge, Math.max(0, have - c.amount), t); });
    }
    if (a.uses) {
      const { name, gauges: from, count, gives } = a.uses, full = from.filter((g) => gauges[g]);
      if (count === undefined ? !full.length : full.length !== count) short = `${a.name} needs ${count === undefined ? "at least 1" : `exactly ${count}`} ${name}, you have ${full.length}`;
      paid.push(() => { for (const g of full) setGauge(g, 0, t); if (gives) gain(gives.gauge, gives.each * full.length, warnings, t); });
    }
    if (short) { fail(t, { code: "resource", text: short }); continue; }
    if (form && !inForm) warnings.push(noForm ? `Breaks your ${statusLabel(noForm)}, and has no bonus` : `No bonus, because you're not in ${statusLabel(form.in)}`);

    // Press it.
    // Whatever you were channelling stops.
    const cutShort = pending.filter((p) => p.channel);
    if (cutShort.length) { cutShort[0]!.warnings.push(`Cut short: ${new Set(cutShort.map((p) => p.at)).size} ticks were left when you used ${a.name}`); pending = pending.filter((p) => !p.channel); }
    if (freed) spend(freed, 1, t);
    const surge = a.category === "weaponskill" ? job.statuses.find((d) => d.nextWeaponskillCrits && active(d.id, t)) : undefined;
    if (surge) spend(active(surge.id, t)!, 1, t);
    const sure = a.sureHit === true || (!!a.sureHit && !!active(a.sureHit.during, t));
    const during = new Set(a.effects.flatMap((e) => ("during" in e && e.during && active(e.during, t) ? [e.during] : [])));
    const variant = a.variants?.find((v) => active(v.status, t));
    if (variant) spend(active(variant.status, t)!, 1, t);
    if (oneOf) spend(oneOf, 1, t);
    if (chain) { spend(chain, 1, t); chainLast = a.ninjutsu!.last; }
    if (a.category === "weaponskill") for (const def of job.statuses) { const s = def.endsOnWeaponskill && !(def.maxStacks && a.requires.some((r) => r.status === def.id)) && (def.endsOnWeaponskill === true || a.rangeYalms < 20) && active(def.id, t); if (s) spend(s, s.stacks, t); }
    if (isGcd) for (const def of job.statuses) {
      const s = def.endsOnOtherGcds && !a.requires.some((r) => r.status === def.id) && active(def.id, t);
      if (s) { spend(s, s.stacks, t); warnings.push(`Loses ${statusLabel(def.id)}`); }
    }
    paid.forEach((f) => f());
    let extraPotency = 0;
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
    const recastMs = a.ninjutsu ? prepMs + (chain && a.ninjutsu.steps < 3 ? CHAIN_MS : NINJUTSU_MS) : isGcd ? (a.recastScalesWithSpeed ? quicker(a.recastMs, t) : a.recastMs) : 0;
    const castMs = variant?.instant ? 0 : a.castMs && a.recastScalesWithSpeed ? quicker(a.castMs, t) : a.castMs;
    const lock = prepMs + (castMs ? castMs + 100 : a.animationLockMs ?? job.defaults.animationLockMs) + settings.extraLockMs;
    const clipMs = isGcd && seenGcd ? Math.max(0, now - gcdReady) : 0;
    const snapshotMs = t + castMs + prepMs;
    /** When a DoT goes on: the end of the cast. */
    const done = snapshotMs;
    const impactMs = snapshotMs + (a.applicationDelayMs ?? job.defaults.applicationDelayMs);
    const fought = combatMs !== null;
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
    if (job.critGauge && !a.noCritGauge && a.category === "weaponskill" && a.potency && lands) {
      const { gauge, chance: id } = job.critGauge, extra = critRateAt(snapshotMs);
      const p = sure || sureCrit ? 1 : Math.min(1, baseCritRate(gear.stats.crit) + extra), rate = input.procs?.[id];
      const amount = p === 1 ? 1 : step.proc !== undefined ? Number(step.proc) : rate !== undefined ? Math.min(1, rate / 100 + extra) : p;
      if (p < 1) { chance = { id, p }; chances.push({ id, p, tries: 1, got: amount }); }
      pending.push({ at: impactMs, gauge, amount, warnings });
    }
    if (a.potency) {
      for (let i = 0; i < (a.hits ?? 1); i++) addHit({ stepId: step.id, name: a.name, kind: a.petHit ? "pet" : "direct", snapshotMs, impactMs, onOther, rules: sure ? { sureCrit: true, sureDirect: true } : sureCrit ? { sureCrit: true } : undefined }, (variant?.potency ?? fullPotency(a)) + extraPotency, step.targets, a.falloff);
    }
    if (a.ticks) {
      // A DoT on the boss: ticks with no boss, or after a phase change, are lost.
      const k = a.ticks;
      // If the hit that puts it on finds nothing, there's no DoT either.
      const removed = a.needsTarget && !lands ? done : nextPhaseChange(fight, done);
      const at = k.immediate ? [done + (a.applicationDelayMs ?? job.defaults.applicationDelayMs)] : [];
      for (let i = 0; i < k.count; i++) at.push(done + k.intervalMs / 2 + i * k.intervalMs);
      const dot = { replacedMs: Infinity }, old = dots.get(a.id);
      if (lands || !a.needsTarget) {
        const left = old?.ticks.filter((x) => x >= done && x < old.lostFrom).length ?? 0;
        if (left) base.warnings.push(`Replaces the last one early, so ${left} tick${left > 1 ? "s" : ""} of it ${left > 1 ? "are" : "is"} lost`);
        if (old) old.dot.replacedMs = done;
        dots.set(a.id, { dot, ticks: at, lostFrom: removed });
      }
      for (const x of at) addHit({ dot, stepId: step.id, name: `${a.name} (tick)`, kind: "tick", snapshotMs: done, impactMs: x, lostFrom: removed }, variant?.tick ?? k.potency, step.targets);
    }
    if (a.alsoHits && active(a.alsoHits.during, t) && (!a.combo || inCombo)) addHit({ stepId: step.id, name: a.alsoHits.name, kind: "direct", snapshotMs, impactMs }, a.alsoHits.potency, step.targets);
    if (a.summon) summons.push(() => summonPet(step, a, t));

    // Buffs such as Blood Weapon that pay out when a GCD lands.
    for (const def of job.statuses) {
      const s = def.onHit && a.category && a.potency && def.onHit.categories.includes(a.category) && !def.onHit.except?.includes(a.id) ? active(def.id, t) : null;
      if (!s) continue;
      spend(s, def.onHit!.consumeStacks, t);
      const pet = def.onHit!.pet;
      if (pet) addHit({ stepId: step.id, name: pet.name, kind: "pet", snapshotMs, impactMs }, a.shape === "aoe" ? pet.aoe : pet.potency, a.shape === "aoe" ? step.targets : 1);
      if (lands) for (const [g, n] of Object.entries(def.onHit!.gauges)) pending.push({ at: impactMs, gauge: g, amount: n, warnings });
    }
    for (const e of a.effects) {
      if (e.type === "changeGauge") {
        if (e.onCombo && !inCombo && !freed && !inForm) continue;
        if (e.ifHit && step.shieldBreaks === false) continue;
        const into = e.orElse && gauges[e.gauge]! >= limit(e.gauge, t) ? e.orElse : e.gauge;
        if (e.at === "press") gain(into, t < 0 && !fought && e.prepull ? Math.min(e.prepull, limit(into, t) - gauges[into]!) : e.amount, warnings, t);
        else if (lands) pending.push({ at: impactMs, gauge: e.gauge, amount: e.amount, warnings });
      } else if (e.type === "consumeStatus") {
        const s = active(e.status, t);
        if (s) spend(s, e.stacks, t);
      } else if (e.type === "reduceCooldown") {
        const other = actions.get(e.action)!, c = charge(other, t);
        if (c.charges < c.max && (!e.during || during.has(e.during))) { c.rechargeAt -= e.ms; cuts.push({ key: cooldownKey(other), atMs: t, ms: e.ms }); }
      } else {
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
        if (e.ifShieldBreaks && active(e.status, t)) warnings.push(`${statusLabel(e.status)} was already up, so this one is wasted`);
        const cap = e.endsWith ? (active(e.endsWith, t)?.endMs ?? t) - t : Infinity;
        const def = statusDefs.get(e.status), lasts = Math.min(cap, e.durationMs ?? 3_600_000);
        if (lasts <= 0) continue;
        for (const other of [def?.excludes ?? []].flat()) {
          const clash = active(other, t);
          if (clash) { spend(clash, clash.stacks, t); warnings.push(`Loses ${statusLabel(other)}`); }
        }
        if (job.forms?.any === e.status) {
          if (active(e.status, t)) warnings.push(`${statusLabel(e.status)} was already up, so one is wasted`);
          for (const f of job.forms.all) { const s = active(f, t); if (s) spend(s, s.stacks, t); }
        }
        if (def?.partyGauge && settings.partyBonusPct > 0) for (let i = 1; i * 1000 <= lasts; i++) if (targetsAt(fight, t + i * 1000) && t + i * 1000 < windowEndMs) {
          const { gauge, chance: id, triesPerSecond: tries } = def.partyGauge, p = job.chances!.find((c) => c.id === id)!.percent! / 100, amount = (tries * (input.procs?.[id] ?? p * 100)) / 100;
          pending.push({ at: t + i * 1000, gauge, amount, warnings: [] });
          chances.push({ id, p, tries, got: amount });
        }
        if (def?.endsOnOtherGcds && active(e.status, t)) warnings.push(`${statusLabel(e.status)} was already up, so one is wasted`);
        // A debuff that starts when the hit lands, such as Kunai's Bane, lasts its full time from there.
        if (e.stacksTo && (active(e.status, t)?.stacks ?? 0) >= e.stacksTo) warnings.push(`${statusLabel(e.status)} was already full, so one is wasted`);
        const from = e.at === "impact" ? impactMs : def?.debuff ? done : t + prepMs;
        if (!def?.others || !onOther) grant(e.status, from, lasts, e.stacksTo ? Math.min(e.stacksTo, (active(e.status, t)?.stacks ?? 0) + 1) : e.stacks ?? 1, e.extendToMaxMs);
        if (def?.others && (onOther || enemiesHit > 1)) grant(def.others, t, lasts, 1, e.extendToMaxMs);
      }
    }
    if (a.channel) for (let i = 1; i <= a.channel.count; i++) for (const [gauge, amount] of Object.entries(a.channel.gauges)) pending.push({ at: t + i * a.channel.everyMs, gauge, amount, warnings, channel: true });
    if (!lands) warnings.push("Ghosted: the target is gone when this lands, so it does 0 damage");

    if (a.comboTrack || !a.preservesCombo) {
      if (leadsOn(job, a)) combos.set(track, { id: a.id, at: t });
      else combos.delete(track);
    }

    // A cast longer than the GCD, such as Soulsow, holds the next one up. That isn't clipping.
    if (isGcd) { gcdReady = t + Math.max(recastMs, castMs ? lock : 0); seenGcd = true; }
    // An unsnapped weave in empty time starts afresh. The time before it was left empty on purpose, so it isn't clipping.
    else if (base.heldMs > 0 && t > gcdReady) seenGcd = false;
    now = t + lock;
    lastActionEndMs = Math.max(lastActionEndMs, Math.min(windowEndMs, Math.max(now, isGcd ? gcdReady : 0)));
    results.push({ ...base, pressMs: t, freeMs: now, recastMs, clipMs, targetWaitMs, problem: null, inCombo: inCombo || (!!freed && !!a.combo), maxTargets: maxTargets.get(step.id) ?? 1, after: snapshot(t), ...(chance ? { chance } : {}) });
  }
  // Pets last, because they wait for your hits.
  summons.forEach((f) => f());
  // Let the last hits pay out, so waste warnings on them still show.
  advance(now + 5000);

  // ── Auto-attacks: swing whenever something can be hit, once the row has any action that works ──
  const fighting = results.some((s) => !s.problem);
  for (let t: number | null = fighting ? nextTargetable(fight, windowStartMs) : null; t !== null && t < windowEndMs; ) {
    const at: number = t;
    const quiet = buffLog.find((b) => statusDefs.get(b.id)?.stopsAutos && at > b.span.startMs && at < upUntil(b.span));
    if (quiet) { t = nextTargetable(fight, upUntil(quiet.span)); continue; }
    addHit({ stepId: null, name: "Auto-attack", kind: "auto", snapshotMs: at, impactMs: at + 600 }, job.autoAttack.potency);
    t = nextTargetable(fight, at + fl((gear.weaponDelayMs * (100 - hasteAt(at, true))) / 100));
  }
  late.forEach((f) => f());
  hits.sort((x, y) => x.impactMs - y.impactMs);
  const buffs = buffLog.map(({ id, span }) => {
    const endMs = upUntil(span);
    const used = results.find((r) => !r.problem && r.pressMs >= span.startMs && r.pressMs < endMs && actions.get(r.actionId)!.requires.some((q) => q.status === id));
    const b = { id, startMs: span.startMs, endMs, ...(used && !statusDefs.get(id)?.damageMultiplier && !statusDefs.get(id)?.maxStacks ? { usedMs: used.pressMs } : {}) };
    return statusDefs.get(id)?.debuff ? { ...b, away: downtimes(fight, b.startMs, b.endMs) } : b;
  });
  return { steps: results, hits, windowStartMs, windowEndMs, lastActionEndMs, gaugeLog, buffs, pets, cuts, chances, skillSpeed: gear.stats.skillSpeed };
}

const countedHits = (sim: SimResult, end: number) => sim.hits.filter((h) => h.impactMs <= (h.kind === "direct" ? sim.windowEndMs : end));
/** Everything that counts for DPS up to a moment. */
export const landedHits = (sim: SimResult, untilMs: number) => countedHits(sim, Math.min(untilMs, sim.windowEndMs)).filter((h) => !h.ghosted);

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
  const counted = countedHits(sim, end), landed = landedHits(sim, end);
  // Auto-attacks count for DPS but not potency, because the player doesn't plan them.
  const planned = landed.filter((h) => h.kind !== "auto");
  const ghosts = counted.filter((h) => h.ghosted && h.kind === "direct");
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
    ghosted: ghosts.length,
    lostTicks: sim.hits.filter((h) => h.ghosted && h.kind === "tick" && h.impactMs <= sim.windowEndMs).length,
    lostPetHits: sim.pets.reduce((n, p) => n + p.actions.filter((x) => x.lost && (x.startMs === null || x.startMs < sim.windowEndMs)).length, 0),
    ghostedPotency: sum(ghosts, (h) => h.potency),
    clipMs: sim.steps.reduce((n, s) => n + s.clipMs, 0),
    gcdUptimePct: Math.min(100, (rolling / Math.max(1, spanMs - down)) * 100),
    problems: sim.steps.filter((s) => s.problem).length,
  };
}

export interface Insertion { problem: Problem | null; waitMs: number; breaks: number }

/** What would happen if these steps were inserted at `index`? Pass `before` when trying several, to save work. */
export function tryInsert(input: SimInput, index: number, added: Step | Step[], before = simulate(input)): Insertion {
  const list = [added].flat();
  const after = simulate({ ...input, steps: [...input.steps.slice(0, index), ...list, ...input.steps.slice(index)] });
  const bad = after.steps.slice(index, index + list.length).find((s) => s.problem);
  const wasBroken = new Set(before.steps.filter((s) => s.problem).map((s) => s.stepId));
  return {
    problem: bad?.problem ?? null,
    waitMs: bad?.problem?.code === "cooldown" ? bad.problem.readyAtMs - bad.pressMs : 0,
    breaks: after.steps.filter((s, i) => i >= index + list.length && s.problem && !wasBroken.has(s.stepId)).length,
  };
}

/**
 * Like tryInsert, but a combo skill used too early brings the skills before it along.
 * It adds as few as it can: after Hard Slash, Souleater only adds Syphon Strike.
 * A combo already under way is only broken to do this with `breakCombo`. When two combos lead to the same
 * skill (Drakesbane), it takes the one used longest ago, or the first one listed.
 */
export function tryPlace(input: SimInput, index: number, step: Step, before = simulate(input), breakCombo = false): Insertion & { fill: ActionDef[] } {
  const byId = new Map(input.job.actions.map((a) => [a.id, a]));
  // Only the first one added can break anything. The rest follow on from it.
  const mayBreak = breakCombo ? { breaksCombo: true } : {};
  const first = tryInsert(input, index, { ...step, ...mayBreak }, before);
  let open: { fill: ActionDef[]; result: Insertion }[] = [{ fill: [], result: first }];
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
        return { fill: next, result: tryInsert(input, index, [...next.map((x, i) => ({ id: `fill-${i}`, actionId: x.id, ...(i ? {} : mayBreak) })), step], before) };
      });
    });
  }
  return { ...first, fill: [] };
}

const LABELS: Record<string, string> = { mp: "MP", blood: "Blood", beast: "Beast", cartridges: "Cartridges", focus: "Focus", soul: "Soul", shroud: "Shroud", void_shroud: "Void Shroud", opo_opo_fury: "Opo-opo's Fury", raptor_fury: "Raptor's Fury", coeurl_fury: "Coeurl's Fury" };
export const gaugeLabel = (id: string) => LABELS[id] ?? statusLabel(id);
/** "1 Coil", "2 Coils". */
export const gaugeCount = (n: number, id: string) => `${n.toLocaleString("en-US")} ${n === 1 ? gaugeLabel(id).replace(/([^su])s$/, "$1") : gaugeLabel(id)}`;
export const statusLabel = (id: string) => id === "deaths_design_others" ? "Death's Design (others)" : id.split("_").map((w, i) => (i && /^(of|or|the|to)$/.test(w) ? w : w[0]!.toUpperCase() + w.slice(1))).join(" ").replace("Dragons ", "Dragon's ").replace("Opo Opo", "Opo-opo").replace(/\b(Hunter|Swiftskin|Grimhunter|Grimskin|Fellhunter|Fellskin|Kunai)s\b/g, "$1's").replace(/^(Fires|Winds) /, (w) => `${w.slice(0, -2)}'s `).replace("Deaths ", "Death's ");
export { seconds };
