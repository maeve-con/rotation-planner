// Turns the casts in a log into steps, so a real pull can be drawn and checked like a plan.
import { simulate, statusLabel, type Problem, type SimInput, type SimResult } from "./engine/simulate";
import type { JobData, PartyUse, Step } from "./engine/types";
import { PARTY_BUFFS } from "./engine/partyBuffs";
import { partyUses } from "../tools/party-uses.mjs";

/** What this needs from a timing report. tools/download-fight.mjs makes them. Times are ms from the pull. */
export interface LogReport {
  casts: { t: number; gameId: number; name: string }[];
  castStarts: { t: number; name: string }[];
  hits: { t: number; name: string; amount: number; crit?: boolean; tick?: boolean; pet?: boolean }[];
  buffs: { t: number; type: string; name: string; on: string }[];
  /** What your limit breaks did. FF Logs files their damage under the party, not you. Missing in logs imported before 2 January 2027. */
  limitBreaks?: { t: number; gameId: number; amount: number; landedMs: number }[] | undefined;
  /** The party's buffs on you, and when. Missing in logs imported before 0.3.0. */
  partyBuffs?: { buff: string; t: number; lastsMs?: number | undefined; strength?: number | undefined }[] | undefined;
}
export interface LogSteps {
  steps: Step[];
  /** Used before the pull. Logs start at the pull, so these are worked out from what came after. */
  before: string[];
  /** Skills PPDP doesn't have, such as Sprint, and how often they were used. */
  skipped: Record<string, number>;
}

const plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
const MUDRA = /^(Ten|Chi|Jin)$/;
/** A cast shows up in the log when it locks in, half a second before its bar ends. */
const LOCK_MS = 500;
const MUDRA_MS = 500;
/** The Blackest Night on someone else, breaks after about this long, as far as logs can tell. On yourself this late, it ran out instead. */
const SHIELD_MS = 2000, SHIELD_ENDS_MS = 7400;
/** How long after a use its hits and procs can show up. */
const SOON_MS = 3000;
/** An AoE doesn't reach every enemy at the same moment. */
const SPREAD_MS = 600;

export function logSteps(job: JobData, log: LogReport): LogSteps {
  const byId = new Map(job.actions.filter((a) => a.gameId).map((a) => [a.gameId, a])), byName = new Map(job.actions.map((a) => [plain(a.name), a]));
  const skipped: Record<string, number> = {}, steps: (Step & { atMs: number })[] = [];
  const last = new Map<string, { t: number; gameId: number }>();
  let mudra: number | null = null;
  log.casts.forEach((c, i) => {
    // Dances are logged as how many steps you got right, such as Quadruple Technical Finish.
    const a = byId.get(c.gameId) ?? byName.get(plain(c.name.replace(/^(Single|Double|Triple|Quadruple) /, ""))) ?? (/Gemdraught/.test(c.name) ? byName.get(plain(job.actions.find((x) => x.kind === "item")!.name)) : undefined);
    if (!a) {
      if (job.ninjutsu && MUDRA.test(c.name)) { mudra ??= c.t; return; }
      skipped[c.name] = (skipped[c.name] ?? 0) + 1;
      return;
    }
    // Some skills are logged twice, such as Star Prism's healing.
    const twin = last.get(a.id);
    if (twin && (c.t - twin.t < 100 || (twin.gameId !== c.gameId && c.t - twin.t < 1500))) return;
    last.set(a.id, { t: c.t, gameId: c.gameId });
    const before = log.casts[i - 1]?.t ?? -Infinity;
    const began = a.castMs ? log.castStarts.findLast((s) => s.name === c.name && s.t <= c.t && s.t >= before - 50)?.t : undefined;
    // One that was already being cast at the pull has no start.
    const atMs = a.ninjutsu ? mudra ?? (c.gameId === a.gameId ? c.t - a.ninjutsu.steps * MUDRA_MS : c.t) : began ?? (a.castMs && !steps.length ? Math.min(0, c.t - a.castMs + LOCK_MS) : c.t);
    if (a.ninjutsu) mudra = null;
    const soon = <T extends { t: number }>(list: T[], want: (x: T) => boolean) => list.filter((x) => x.t >= c.t - 50 && x.t <= c.t + SOON_MS && want(x));
    const hits = soon(log.hits, (h) => h.name === c.name && !h.tick && !h.pet && h.amount > 1), together = hits.filter((h) => h.t - hits[0]!.t < SPREAD_MS);
    const step: Step & { atMs: number } = { id: `log-${i}`, actionId: a.id, atMs };
    if (a.castMs && steps.length) step.instant = began === undefined;
    if (a.shape === "aoe" && together.length > 1) step.targets = Math.min(20, together.length);
    const proc = a.effects.find((e) => e.type === "grantStatus" && e.chance);
    if (proc?.type === "grantStatus") step.proc = soon(log.buffs, (b) => b.on === "you" && /^(apply|refresh)buff/.test(b.type) && plain(b.name) === plain(statusLabel(proc.status)) && b.t <= c.t + 1500).length > 0;
    else if (job.critGauge && a.category === "weaponskill" && a.potency && hits.length) step.proc = !!hits[0]!.crit;
    if (a.effects.some((e) => e.type === "grantStatus" && e.ifShieldBreaks)) {
      const mine = (b: LogReport["buffs"][number]) => b.on === "you" && plain(b.name) === plain(a.name.replace(/^The /, ""));
      const on = log.buffs.some((b) => mine(b) && b.type === "applybuff" && Math.abs(b.t - c.t) < SOON_MS), off = on ? log.buffs.find((b) => mine(b) && b.type === "removebuff" && b.t > c.t) : undefined;
      // On someone else, the log doesn't show it.
      const ms = off ? off.t - c.t : SHIELD_MS;
      if (ms > SHIELD_ENDS_MS) step.shieldBreaks = false; else step.shieldBreakMs = ms;
    }
    const dealt = a.limitBreak && log.limitBreaks?.find((x) => x.gameId === c.gameId && Math.abs(x.t - c.t) < 100);
    if (dealt) step.dealt = { amount: dealt.amount, afterMs: Math.max(0, dealt.landedMs - atMs) };
    steps.push(step);
  });
  return { steps: steps.sort((a, b) => a.atMs - b.atMs), before: [], skipped };
}

/**
 * The party's buffs as they were in the pull. Logs imported before PPDP saved them still have what the other
 * jobs put on themselves, and the party got those at the same time. Healers' buffs, and ones for a single
 * player, aren't in there. `complete`: nothing is missing.
 */
export function partyFromLog(report: LogReport, others: LogReport[]): { party: PartyUse[]; complete: boolean } {
  const uses = report.partyBuffs ?? others.filter((o) => o !== report).flatMap((o) => partyUses(o.buffs.filter((b) => b.on !== "someone else"))).filter((u) => !PARTY_BUFFS.find((b) => b.id === u.buff)!.onlyYou);
  return { party: uses.map((u, i) => ({ id: `party-${i}`, buff: u.buff, atMs: u.t, ...(u.lastsMs === undefined ? {} : { lastsMs: u.lastsMs }), ...(u.strength === undefined ? {} : { strength: u.strength }) })), complete: !!report.partyBuffs };
}

const broken = (sim: SimResult) => sim.steps.reduce((n, s) => n + (s.disagrees?.length ?? 0), 0);
/** Only skills that can be used with no enemy around, and do something for later. */
const PREPULL_MS = 180_000, GAP_MS = 2600, TRIES = 12;

/**
 * Guesses what was used before the pull: the skills that explain something the log
 * shows in the first 3 minutes, such as Meikyo Shisui before a Gekko with no combo.
 */
export function withPrepull(input: Omit<SimInput, "steps" | "happened">, log: LogSteps): LogSteps {
  const { job } = input;
  const can = job.actions.filter((a) => a.kind !== "item" && !a.needsTarget && !a.potency && !a.needsCombat && a.effects.length > 0);
  const run = (steps: Step[]) => simulate({ ...input, steps, happened: true, prepullMs: 30_000 });
  let steps = log.steps, best = broken(run(steps));
  const before: string[] = [];
  for (let n = 1; n <= TRIES && best; n++) {
    if (!run(steps).steps.some((s) => s.disagrees && s.pressMs < PREPULL_MS)) break;
    const first = Math.min(0, steps[0]?.atMs ?? 0);
    const tried = can.map((a) => {
      const put = (atMs: number) => { const next = [{ id: `before-${n}`, actionId: a.id, atMs }, ...steps].sort((x, y) => x.atMs! - y.atMs!), sim = run(next); return { a, next, sim, left: broken(sim) }; };
      // One that costs something may have been used long enough before to get that back.
      const near = [put(first - GAP_MS), ...(a.costs.length ? [put(-28_000)] : [])].sort((x, y) => x.left - y.left)[0]!;
      // If that leaves its next use on cooldown, it was used that much sooner.
      const soon = near.sim.steps.find((s) => s.actionId === a.id && s.disagrees?.some((d) => d.code === "cooldown")), cd = soon?.disagrees!.find((d) => d.code === "cooldown");
      if (!soon || cd?.code !== "cooldown") return near;
      const earlier = put(Math.round(first - GAP_MS - (cd.readyAtMs - soon.pressMs)));
      return earlier.left < near.left ? earlier : near;
    }).sort((x, y) => x.left - y.left)[0];
    if (!tried || tried.left >= best || tried.next[0]!.atMs! < -29_000) break;
    steps = tried.next; best = tried.left; before.unshift(tried.a.name);
  }
  return { ...log, steps, before };
}

/**
 * Logs don't show gauges, so chances that only fill one are saved up as averages. When the log
 * shows a skill PPDP couldn't pay for yet, the chance just before it must have come up.
 */
export function withLuck(input: Omit<SimInput, "steps" | "happened">, log: LogSteps): LogSteps {
  let steps = log.steps;
  // Repertoire isn't in the log either, but it's what makes Heartbreak Shot ready sooner.
  const early = (d: Problem) => d.code === "resource" || (d.code !== "combo" && !!input.job.songs);
  for (let n = 0; n < 200; n++) {
    const sim = simulate({ ...input, steps, happened: true, prepullMs: 30_000 });
    const sung = sim.steps.findIndex((s, k) => s.disagrees?.some(early) && sim.steps.slice(0, k).some((x) => x.rolls?.ticks.some((y, j) => !y.got && y.ms < s.pressMs && steps.find((z) => z.id === x.stepId)?.rolls?.[j] !== "0")));
    if (sung >= 0) {
      const song = sim.steps.slice(0, sung).findLast((x) => x.rolls?.ticks.some((y) => !y.got && y.ms < sim.steps[sung]!.pressMs))!, j = song.rolls!.ticks.findLastIndex((y) => !y.got && y.ms < sim.steps[sung]!.pressMs);
      const was = steps.find((z) => z.id === song.stepId)!.rolls ?? "-".repeat(song.rolls!.count);
      steps = steps.map((s) => (s.id === song.stepId ? { ...s, rolls: `${was.slice(0, j)}1${was.slice(j + 1)}` } : s));
      continue;
    }
    const i = sim.steps.findIndex((s, k) => s.disagrees?.some((d) => d.code === "resource") && sim.steps.slice(0, k).some((x) => x.chance && !x.chance.got && steps.find((y) => y.id === x.stepId)?.proc === undefined));
    if (i < 0) break;
    const lucky = sim.steps.slice(0, i).findLast((x) => x.chance && !x.chance.got && steps.find((y) => y.id === x.stepId)?.proc === undefined)!;
    steps = steps.map((s) => (s.id === lucky.stepId ? { ...s, proc: true } : s));
  }
  return { ...log, steps };
}

/** How long the GCD really was, going by the 2.5s skills used right after each other. */
export function gcdFromLog(job: JobData, log: LogReport): number | null {
  const normal = new Map(job.actions.filter((a) => a.kind === "gcd" && a.recastMs === 2500 && a.recastScalesWithSpeed && !a.castMs).map((a) => [a.gameId, a]));
  const gcds = log.casts.filter((c) => job.actions.some((a) => a.gameId === c.gameId && a.kind === "gcd"));
  const gaps = gcds.slice(1).map((c, i) => ({ from: gcds[i]!, ms: c.t - gcds[i]!.t })).filter((x) => normal.has(x.from.gameId) && x.ms > 1900 && x.ms < 2600).map((x) => x.ms).sort((a, b) => a - b);
  return gaps.length < 10 ? null : gaps[Math.floor(gaps.length * 0.3)]!;
}

export function playLog(from: Pick<SimInput, "job" | "fight" | "gear"> & Partial<SimInput>, report: LogReport): { sim: SimResult; log: LogSteps; gcdMs: number } {
  const input = { prepullMs: 30_000, focus: null, settings: { extraLockMs: 0, partyBonusPct: 5 }, ...from };
  const log = withLuck(input, withPrepull(input, logSteps(from.job, report)));
  return { sim: simulate({ ...input, steps: log.steps, happened: true }), log, gcdMs: gcdFromLog(from.job, report) ?? 2500 };
}
