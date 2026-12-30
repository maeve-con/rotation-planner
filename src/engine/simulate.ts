// Turns an ordered list of steps into times, resources, hits and totals.
// Pure: same input, same output. No UI, storage or network code belongs here.
import { damageModel, recastWithSpeed, type HitKind } from "./damage";
import type { ActionDef, Fight, GearSet, InitialState, JobData, Step } from "./types";

export interface Settings {
  /** Added to every animation lock, for ping and server delay. */
  extraLockMs: number;
  partyBonusPct: number;
}
export const DEFAULT_SETTINGS: Settings = { extraLockMs: 100, partyBonusPct: 5 };

export interface SimInput {
  job: JobData;
  fight: Fight;
  gear: GearSet;
  steps: Step[];
  prepullMs: number;
  /** null = the whole fight. */
  focus: { startMs: number; endMs: number; initialState: InitialState } | null;
  settings: Settings;
}

/**
 * Double weaving one oGCD, such as two Edges of Shadow. If its cooldown is this
 * short and the player's GCD is slow enough, the second use waits the fraction
 * of a second it needs instead of being refused.
 */
/** A pet only follows hits that land this long after it's summoned. From The Balance. */
const PET_SEARCH_MS = 750;
export const REPEAT_WEAVE = { maxRecastMs: 1500, minGcdMs: 2400 };

export type Problem =
  | { code: "cooldown"; text: string; readyAtMs: number }
  | { code: "no-target" | "resource" | "requirement" | "combo" | "after-end" | "unknown-action"; text: string };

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
  problem: Problem | null;
  warnings: string[];
  inCombo: boolean;
  /** Most enemies this could hurt when it lands. For a DoT, the best of its ticks. */
  maxTargets: number;
  after: StateSnapshot;
}

export interface Hit {
  stepId: string | null;
  name: string;
  kind: HitKind;
  snapshotMs: number;
  impactMs: number;
  /** After combo, extra targets and buffs. */
  potency: number;
  damage: number;
  ghosted: boolean;
}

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

const comboNext = (job: JobData, id: string) => job.actions.find((x) => x.combo === id) ?? null;
export const leadsOn = (job: JobData, a: ActionDef) => !!comboNext(job, a.id);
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
 * debuffs do not carry over. The change happens when the old phase ends.
 */
export function nextPhaseChange(fight: Fight, t: number): number {
  const phases = [...fight.phases].sort((a, b) => a.startMs - b.startMs);
  return Math.min(Infinity, ...phases.slice(1).map((p, i) => Math.min(phases[i]!.endMs, p.startMs)).filter((x) => x > t));
}

/** removedMs: when it goes before its timer ends: used up, replaced, or taken off by a phase change. The timer still reads from endMs. */
interface ActiveStatus { startMs: number; endMs: number; stacks: number; removedMs: number }
const upUntil = (s: ActiveStatus) => Math.min(s.endMs, s.removedMs);
interface Cooldown { charges: number; max: number; recastMs: number; rechargeAt: number }

export function simulate(input: SimInput): SimResult {
  const { job, fight, gear, settings, focus } = input;
  const windowStartMs = focus?.startMs ?? 0;
  const windowEndMs = Math.min(focus?.endMs ?? fight.durationMs, fight.durationMs);
  const actions = new Map(job.actions.map((a) => [a.id, a]));
  const gaugeDefs = new Map(job.gauges.map((g) => [g.id, g]));
  const statusDefs = new Map(job.statuses.map((s) => [s.id, s]));
  const model = damageModel(gear, job, settings.partyBonusPct);
  const canRepeatWeave = recastWithSpeed(2500, gear.stats.skillSpeed) >= REPEAT_WEAVE.minGcdMs;
  const start = windowStartMs - (focus ? 0 : input.prepullMs);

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
  for (const g of job.gauges) gauges[g.id] = Math.min(g.max, focus?.initialState.gauges[g.id] ?? g.start);
  let pending: { at: number; gauge: string; amount: number; warnings: string[] }[] = [];
  const regenAt = new Map(
    job.gauges.filter((g) => g.passiveRegen).map((g) => [g.id, windowStartMs + g.passiveRegen!.everyMs]),
  );

  const grant = (id: string, at: number, durationMs: number, stacks: number, maxMs?: number) => {
    const old = statuses.get(id);
    if (old && old.endMs > at && maxMs) {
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
    if (s.stacks <= 0) s.removedMs = Math.min(s.removedMs, t);
  };
  const active = (id: string, t: number) => {
    const s = statuses.get(id);
    return s && s.stacks > 0 && t < upUntil(s) ? s : null;
  };
  for (const s of focus?.initialState.statuses ?? []) {
    // Starts one tick early so a buff held at the start counts for the first press.
    if (s.remainingMs > 0) grant(s.id, windowStartMs - 1, s.remainingMs + 1, s.stacks ?? 1);
  }
  for (const c of focus?.initialState.cooldowns ?? []) {
    const a = job.actions.find((x) => cooldownKey(x) === c.key);
    if (!a || c.remainingMs <= 0) continue;
    cooldowns.set(c.key, {
      max: a.charges, recastMs: a.recastMs,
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
  const gain = (gauge: string, amount: number, warnings: string[], ms: number) => {
    const max = gaugeDefs.get(gauge)?.max ?? Infinity;
    const next = (gauges[gauge] ?? 0) + amount;
    if (next > max) warnings.push(`Wastes ${next - max} ${gaugeLabel(gauge)} (already near the cap)`);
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
    for (const d of due) gain(d.gauge, d.amount, d.regen ? [] : d.warnings, d.at);
  };
  const charge = (a: ActionDef, t: number): Cooldown => {
    const key = cooldownKey(a);
    const c = cooldowns.get(key) ?? { charges: a.charges, max: a.charges, recastMs: a.recastMs, rechargeAt: 0 };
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
  const buffsAt = (t: number, ignore: string[] = []) =>
    buffLog
      .filter((b) => !ignore.includes(b.id) && t > b.span.startMs && t < upUntil(b.span))
      .reduce((m, b) => m * (statusDefs.get(b.id)?.damageMultiplier ?? 1), 1);
  /** Buff lookups wait until every step is known, because buffs can be extended later. */
  const late: (() => void)[] = [];
  const maxTargets = new Map<string, number>();
  /** When your own hits land on something. Pets wait for one. */
  const attacks: number[] = [];
  const addHit = (h: { stepId: string | null; name: string; kind: HitKind; snapshotMs: number; impactMs: number; ignore?: string[]; lostFrom?: number }, potency: number, targets = 1, falloff = 0) => {
    const ghosted = !targetsAt(fight, h.impactMs) || h.impactMs >= (h.lostFrom ?? Infinity);
    const most = Math.max(1, enemiesAt(fight, h.impactMs));
    if (h.kind === "direct" && !ghosted) attacks.push(h.impactMs);
    if (h.stepId) maxTargets.set(h.stepId, Math.max(most, maxTargets.get(h.stepId) ?? 1));
    const spread = 1 + (Math.min(targets, most) - 1) * (1 - falloff);
    late.push(() => {
      const buff = buffsAt(h.snapshotMs, h.ignore);
      hits.push({
        stepId: h.stepId, name: h.name, kind: h.kind, snapshotMs: h.snapshotMs, impactMs: h.impactMs,
        potency: potency * spread * buff, damage: model.hit(potency, h.kind) * spread * buff, ghosted,
      });
    });
  };

  const pets: PetWindow[] = [];
  const summons: (() => void)[] = [];
  /**
   * The first moment from `from` that a pet can act. In each stretch with a boss up it
   * waits for a hit of yours, so downtime and phase changes both stop it. Past the end
   * of what's planned, it's assumed that you keep attacking.
   */
  const petReady = (from: number, summonedMs: number): number | null => {
    for (const s of stretches(fight, windowStartMs, windowEndMs + 60_000)) {
      const at = Math.max(from, s.startMs);
      if (at >= s.endMs) continue;
      const since = Math.max(s.startMs, summonedMs + PET_SEARCH_MS);
      const hits = attacks.filter((x) => x >= since && x < s.endMs);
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
  let lastActionEndMs = windowStartMs;
  for (const step of input.steps) {
    const a = actions.get(step.actionId);
    const base = { stepId: step.id, actionId: step.actionId, recastMs: 0, clipMs: 0, targetWaitMs: 0, warnings: [] as string[], inCombo: false, maxTargets: 1 };
    const fail = (t: number, problem: Problem) =>
      results.push({ ...base, pressMs: t, freeMs: t, problem, after: snapshot(t) });
    if (!a) {
      fail(now, { code: "unknown-action", text: `"${step.actionId}" is not in this version of the job data` });
      continue;
    }
    const isGcd = a.kind === "gcd";
    const ready = isGcd ? Math.max(now, gcdReady) : now;
    let t = ready + (step.waitMs ?? 0);
    if (!isGcd && canRepeatWeave && a.recastMs <= REPEAT_WEAVE.maxRecastMs) {
      const short = charge(a, t);
      if (short.charges < 1) t = short.rechargeAt;
    }
    let targetWaitMs = 0;
    if (a.needsTarget && !targetsAt(fight, t)) {
      const back = nextTargetable(fight, t);
      if (back === null) { fail(t, { code: "no-target", text: "No target for the rest of the fight" }); continue; }
      if (!isGcd && t >= windowStartMs) {
        fail(t, { code: "no-target", text: `${a.name} needs a target. The boss is back at ${formatTime(back, 1)}` });
        continue;
      }
      targetWaitMs = back - t;
      t = back;
    }
    advance(t);
    if (t >= windowEndMs) { fail(t, { code: "after-end", text: "This is after the end of the timeline" }); continue; }

    // Is it allowed?
    const cd = isGcd ? null : charge(a, t);
    if (cd && cd.charges < 1) {
      fail(t, { code: "cooldown", readyAtMs: cd.rechargeAt, text: `${a.name} is on cooldown for another ${secondsLeft(cd.rechargeAt - t)}s` });
      continue;
    }
    const missing = a.requires.find((r) => !active(r.status, t));
    if (missing) { fail(t, { code: "requirement", text: `${a.name} needs ${statusLabel(missing.status)}` }); continue; }
    const blocker = a.blockedBy?.find((s) => active(s, t));
    if (blocker) { fail(t, { code: "requirement", text: `${a.name} is replaced by another skill during ${statusLabel(blocker)}` }); continue; }

    const track = a.comboTrack ?? COMBO_MAIN;
    const last = combos.get(track);
    const lastId = last && t - last.at <= job.comboTimeoutMs ? last.id : null;
    const inCombo = !!a.combo && lastId === a.combo;
    // Combos can't be broken: finish one before starting another. Skills that
    // don't touch the combo, such as Bloodspiller, fit anywhere.
    const next = lastId && !inCombo && (a.comboTrack || !a.preservesCombo) ? comboNext(job, lastId) : null;
    if (next) { fail(t, { code: "combo", text: `${a.name} would break the combo. ${next.name} comes next` }); continue; }
    if (a.combo && !inCombo) { fail(t, { code: "combo", text: `${a.name} must follow ${actions.get(a.combo)?.name}` }); continue; }
    const warnings = base.warnings;
    let short: string | null = null;
    const paid: (() => void)[] = [];
    for (const c of a.costs) {
      const free = c.freeWith && active(c.freeWith, t);
      if (free) { paid.push(() => spend(free, free.stacks, t)); continue; }
      const have = gauges[c.gauge] ?? 0;
      if (have < c.amount) {
        const regen = gaugeDefs.get(c.gauge)?.passiveRegen;
        if (regen && have + regen.amount >= c.amount) warnings.push(`${c.amount - have} ${gaugeLabel(c.gauge)} short. Only works if a regen tick lands first`);
        else { short = `${a.name} needs ${c.amount} ${gaugeLabel(c.gauge)}, you have ${have}`; break; }
      }
      paid.push(() => { setGauge(c.gauge, Math.max(0, have - c.amount), t); });
    }
    if (short) { fail(t, { code: "resource", text: short }); continue; }

    // Press it.
    paid.forEach((f) => f());
    if (cd) {
      if (cd.charges === cd.max) cd.rechargeAt = t + cd.recastMs;
      cd.charges--;
    }
    const recastMs = isGcd ? (a.recastScalesWithSpeed ? recastWithSpeed(a.recastMs, gear.stats.skillSpeed) : a.recastMs) : 0;
    const castMs = a.castMs && a.recastScalesWithSpeed ? recastWithSpeed(a.castMs, gear.stats.skillSpeed) : a.castMs;
    const lock = (castMs ? castMs + 100 : a.animationLockMs ?? job.defaults.animationLockMs) + settings.extraLockMs;
    const clipMs = isGcd && seenGcd ? Math.max(0, now - gcdReady) : 0;
    const snapshotMs = t + castMs;
    const impactMs = snapshotMs + (a.applicationDelayMs ?? job.defaults.applicationDelayMs);
    const lands = !a.needsTarget && !a.potency ? true : targetsAt(fight, impactMs) > 0;

    if (a.potency) {
      addHit({ stepId: step.id, name: a.name, kind: "direct", snapshotMs, impactMs }, fullPotency(a), step.targets, a.falloff);
    }
    if (a.ticks) {
      // A DoT on the boss: ticks with no boss, or after a phase change, are lost.
      const k = a.ticks;
      const removed = nextPhaseChange(fight, t);
      const at = k.immediate ? [t + (a.applicationDelayMs ?? job.defaults.applicationDelayMs)] : [];
      for (let i = 0; i < k.count; i++) at.push(t + k.intervalMs / 2 + i * k.intervalMs);
      for (const x of at) addHit({ stepId: step.id, name: `${a.name} (tick)`, kind: "tick", snapshotMs: t, impactMs: x, lostFrom: removed }, k.potency, step.targets);
    }
    if (a.summon) summons.push(() => summonPet(step, a, t));

    // Buffs such as Blood Weapon that pay out when a GCD lands.
    for (const def of job.statuses) {
      const s = def.onHit && a.category && def.onHit.categories.includes(a.category) ? active(def.id, t) : null;
      if (!s) continue;
      spend(s, def.onHit!.consumeStacks, t);
      if (lands) for (const [g, n] of Object.entries(def.onHit!.gauges)) pending.push({ at: impactMs, gauge: g, amount: n, warnings });
    }
    for (const e of a.effects) {
      if (e.type === "changeGauge") {
        if (e.onCombo && !inCombo) continue;
        if (e.at === "press") gain(e.gauge, e.amount, warnings, t);
        else if (lands) pending.push({ at: impactMs, gauge: e.gauge, amount: e.amount, warnings });
      } else if (e.type === "consumeStatus") {
        const s = active(e.status, t);
        if (s) spend(s, e.stacks, t);
      } else {
        if (e.ifShieldBreaks && step.shieldBreaks === false) continue;
        if (e.ifShieldBreaks && active(e.status, t)) warnings.push(`${statusLabel(e.status)} was already up, so this one is wasted`);
        grant(e.status, t, e.durationMs ?? 3_600_000, e.stacks ?? 1, e.extendToMaxMs);
      }
    }
    if (!lands) warnings.push("Ghosted: the target is gone when this lands, so it does 0 damage");

    if (a.comboTrack || !a.preservesCombo) {
      if (leadsOn(job, a)) combos.set(track, { id: a.id, at: t });
      else combos.delete(track);
    }

    if (isGcd) { gcdReady = t + recastMs; seenGcd = true; }
    now = t + lock;
    lastActionEndMs = Math.max(lastActionEndMs, Math.min(windowEndMs, Math.max(now, isGcd ? gcdReady : 0)));
    results.push({ ...base, pressMs: t, freeMs: now, recastMs, clipMs, targetWaitMs, problem: null, inCombo, maxTargets: maxTargets.get(step.id) ?? 1, after: snapshot(t) });
  }
  // Pets last, because they wait for your hits.
  summons.forEach((f) => f());
  // Let the last hits pay out, so waste warnings on them still show.
  advance(now + 5000);

  // ── Auto-attacks: swing whenever something can be hit, once the row has any action that works ──
  const fighting = results.some((s) => !s.problem);
  for (let t: number | null = fighting ? nextTargetable(fight, windowStartMs) : null; t !== null && t < windowEndMs; ) {
    const at: number = t;
    addHit({ stepId: null, name: "Auto-attack", kind: "auto", snapshotMs: at, impactMs: at + 600 }, job.autoAttack.potency);
    t = nextTargetable(fight, at + gear.weaponDelayMs);
  }
  late.forEach((f) => f());
  hits.sort((x, y) => x.impactMs - y.impactMs);
  const buffs = buffLog.map(({ id, span }) => {
    const endMs = upUntil(span);
    const used = results.find((r) => !r.problem && r.pressMs >= span.startMs && r.pressMs < endMs && actions.get(r.actionId)!.requires.some((q) => q.status === id));
    const b = { id, startMs: span.startMs, endMs, ...(used && !statusDefs.get(id)?.damageMultiplier && !statusDefs.get(id)?.maxStacks ? { usedMs: used.pressMs } : {}) };
    return statusDefs.get(id)?.debuff ? { ...b, away: downtimes(fight, b.startMs, b.endMs) } : b;
  });
  return { steps: results, hits, windowStartMs, windowEndMs, lastActionEndMs, gaugeLog, buffs, pets };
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
  const counted = sim.hits.filter((h) => h.impactMs <= (h.kind === "direct" ? sim.windowEndMs : end));
  const landed = counted.filter((h) => !h.ghosted);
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
 * A combo already under way is never broken to do this.
 */
export function tryPlace(input: SimInput, index: number, step: Step, before = simulate(input)): Insertion & { fill: ActionDef[] } {
  const fill: ActionDef[] = [];
  const first = tryInsert(input, index, step, before);
  let now = first;
  while (now.problem?.code === "combo") {
    const from = input.job.actions.find((a) => a.id === (fill[0]?.id ?? step.actionId))?.combo;
    const earlier = from && input.job.actions.find((a) => a.id === from);
    if (!earlier || fill.includes(earlier)) return { ...first, fill: [] };
    fill.unshift(earlier);
    now = tryInsert(input, index, [...fill.map((a, i) => ({ id: `fill-${i}`, actionId: a.id })), step], before);
  }
  return { ...now, fill: now.problem ? [] : fill };
}

const LABELS: Record<string, string> = { mp: "MP", blood: "Blood" };
export const gaugeLabel = (id: string) => LABELS[id] ?? id;
export const statusLabel = (id: string) => id.split("_").map((w) => w[0]!.toUpperCase() + w.slice(1)).join(" ");
export { seconds };
