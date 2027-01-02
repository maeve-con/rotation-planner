// Which skills to outline in the panel, the way the game does on your hotbar: the next step of a
// combo, and whatever a buff made ready. Only skills that can be used right there are outlined.
import { comboNext, follows, gaugeCount, statusLabel, type Insertion, type SimResult, type StepResult } from "./simulate";
import type { ActionDef, InitialState, JobData } from "./types";

export interface Hint { text: string }

/** `indexOf`: where each skill would go. `places`: what happens to each skill there, from tryPlace. */
export function hints(job: JobData, sim: SimResult, indexOf: (a: ActionDef) => number, places: Map<string, Insertion & { fill: ActionDef[] }>, initial?: InitialState): Map<string, Hint> {
  const byId = new Map(job.actions.map((a) => [a.id, a])), lasts = new Map<number, StepResult | undefined>();
  /** The action right before it. */
  const lastOf = (a: ActionDef) => { const i = indexOf(a); if (!lasts.has(i)) lasts.set(i, sim.steps.slice(0, i).findLast((s) => !s.problem)); return lasts.get(i); };
  const usable = (a: ActionDef) => { const p = places.get(a.id); return !!p && !p.problem && !p.fill.length; };
  const timeOf = (a: ActionDef) => places.get(a.id)?.atMs ?? 0;
  const gauge = (id: string, a: ActionDef) => lastOf(a)?.after.gauges[id] ?? initial?.gauges[id] ?? 0;
  /** How much longer a status is up, or 0. */
  const left = (id: string, a: ActionDef) => {
    const t = timeOf(a), last = lastOf(a);
    const from = last ? { t: last.pressMs, list: last.after.statuses } : { t: sim.windowStartMs, list: initial?.statuses ?? [] };
    return Math.max(0, (from.list.find((s) => s.id === id)?.remainingMs ?? 0) - Math.max(0, t - from.t), ...sim.buffs.filter((b) => b.id === id && b.startMs <= t).map((b) => b.endMs - t));
  };
  const needs = (a: ActionDef) => [...a.requires.map((r) => r.status), ...(a.requiresAny ?? [])];
  /** What only makes it stronger, such as Enhanced Gibbet. With several to pick from, these are the ones to take. */
  const better = (a: ActionDef) => (a.form && a.fury ? gauge(a.fury.gauge, a) > 0 : !!a.litBy?.some((s) => !needs(a).includes(s) && left(s, a) > 0));
  const isChoice = (a: ActionDef) => !a.combo && needs(a).length > 0 && !!a.litBy?.some((s) => !needs(a).includes(s));
  const free = job.statuses.find((s) => s.freeCombos)?.id;
  const out = new Map<string, Hint>();

  /** Outlines the best of a few skills: the stronger ones, or the ones that lead to them, or all. */
  const pick = (all: ActionDef[], text: (a: ActionDef) => string) => {
    const can = all.filter(usable), now = can.filter(better), next = can.filter((a) => comboNext(job, a.id).some(better));
    for (const a of now.length ? now : next.length ? next : can) out.set(a.id, { text: text(a) });
  };
  const upText = (id: string, a: ActionDef) => { const ms = left(id, a); return `${statusLabel(id)} is up${ms > 0 && ms < 600_000 ? `, ${(ms / 1000).toFixed(1)}s left` : ""}`; };

  for (const a of job.actions) {
    if (!usable(a) || a.combo || isChoice(a)) continue;
    const by = a.litBy?.find((s) => left(s, a) > 0);
    if (by) out.set(a.id, { text: upText(by, a) });
    else if (a.blitz) out.set(a.id, { text: "Three Beast Chakra are open" });
    else if (a.uses?.count === 3) out.set(a.id, { text: `3 ${a.uses.name}` });
    else if (job.actions.some((x) => x.becomes?.action === a.id)) { const c = a.costs[0]; out.set(a.id, { text: c ? gaugeCount(c.amount, c.gauge) : "Ready" }); }
  }
  const combo = job.actions.filter((a) => a.combo && usable(a));
  if (free && combo.some((a) => left(free, a) > 0)) {
    // Every combo skill works, so the ones that end a combo are worth it.
    for (const a of combo) if (!comboNext(job, a.id).length) out.set(a.id, { text: upText(free, a) });
  } else for (const start of new Set(combo.map((a) => a.combo!))) pick(combo.filter((a) => a.combo === start), (a) => {
    const before = sim.steps.slice(0, indexOf(a)).findLast((s) => !s.problem && follows(a).includes(s.actionId));
    return `Next in the combo${before ? ` after ${byId.get(before.actionId)!.name}` : ""}`;
  });
  for (const group of new Set(job.actions.filter(isChoice).map((a) => needs(a).join()))) {
    pick(job.actions.filter((a) => isChoice(a) && needs(a).join() === group), (a) => upText([...(a.litBy ?? []), ...needs(a)].find((s) => left(s, a) > 0) ?? needs(a)[0]!, a));
  }
  for (const form of job.forms?.all ?? []) {
    // Perfect Balance lets you use any of them, and which ones to take depends on the blitz you want.
    if (job.actions.some((a) => a.form && left(job.forms!.balance, a) > 0)) break;
    const mine = job.actions.filter((a) => a.form?.in === form && left(form, a) > 0), one = mine.filter((a) => a.shape !== "aoe"), many = mine.filter((a) => a.shape === "aoe");
    // With no fury left, the other skill of the pair is the one that builds it.
    const builders = one.some(better) ? one.filter(better) : one.filter((a) => !a.fury);
    for (const a of [...builders, ...many]) if (usable(a)) out.set(a.id, { text: upText(form, a) });
  }
  // The last one goes to the finisher, such as Communio. Anything else would waste it.
  for (const a of job.actions) {
    if (!a.litAt || !usable(a)) continue;
    const { gauge: g, status, amount } = a.litAt, now = g ? gauge(g, a) : (lastOf(a)?.after.statuses ?? initial?.statuses ?? []).find((s) => s.id === status)?.stacks;
    if (now !== amount) continue;
    for (const x of job.actions) if (x.kind === "gcd" && status && needs(x).includes(status)) out.delete(x.id);
    out.set(a.id, { text: g ? `${gaugeCount(amount, g)} left` : `${amount} stack of ${statusLabel(status!)} left` });
  }
  return out;
}
