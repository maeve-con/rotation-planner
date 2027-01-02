// The open plan, its undo history, and the edits that can be made to it.
import type { SimResult } from "./engine/simulate";
import { MAX_PARTY, MAX_ROWS, type PartyUse, type Plan, type Row, type Step } from "./engine/types";

export const newId = () => crypto.randomUUID().slice(0, 13);
export const newRow = (label: string, steps: Step[] = [], from?: Row): Row => ({
  id: newId(), label, gearSetId: from?.gearSetId ?? null, prepullMs: from?.prepullMs ?? 0,
  steps: steps.map((s) => ({ ...s, id: newId() })),
  ...(from?.party ? { party: from.party.map((u) => ({ ...u, id: newId() })) } : {}),
});
export const newPlan = (fightId: string, gearSetId: string, patch: string, job = "DRK"): Plan => ({
  schemaVersion: 1, id: newId(), name: "Untitled plan", updatedAt: "", job, mode: "reborn", patch,
  fightId, gearSetId, focus: null, rows: [newRow("Rotation A")],
});

/** An empty plan for another fight, with the same job. `saved`: the old plan is in the saved list, so this one can't take its place there. */
export const blankFor = (p: Plan, fightId: string, gearSetId: string, saved: boolean): Plan => {
  const next = newPlan(fightId, gearSetId, p.patch, p.job);
  return saved || p.rows.some((r) => r.steps.length || r.party?.length) ? next : { ...next, id: p.id, name: p.name };
};

export interface History { past: Plan[]; plan: Plan; future: Plan[]; saved: Plan | null }
export type Action =
  | { do: "edit"; change: (p: Plan) => Plan }
  | { do: "load"; plan: Plan; saved: boolean }
  | { do: "saved"; plan: Plan }
  /** Takes a deleted fight out of everything undo can go back to. `next`: opens if the plan on screen used it. */
  | { do: "drop-fight"; fightId: string; next: Plan }
  | { do: "undo" } | { do: "redo" };

export function reducer(h: History, a: Action): History {
  switch (a.do) {
    case "edit": {
      const plan = a.change(h.plan);
      return plan === h.plan ? h : { ...h, past: [...h.past.slice(-99), h.plan], plan, future: [] };
    }
    case "load": return { past: [...h.past.slice(-99), h.plan], plan: a.plan, future: [], saved: a.saved ? a.plan : null };
    case "saved": return { ...h, plan: a.plan, saved: a.plan };
    case "drop-fight": {
      const kept = (list: Plan[]) => list.filter((p) => p.fightId !== a.fightId), gone = h.plan.fightId === a.fightId;
      return { past: kept(h.past), future: gone ? [] : kept(h.future), plan: gone ? a.next : h.plan, saved: gone ? a.next : h.saved };
    }
    case "undo": return h.past.length ? { ...h, past: h.past.slice(0, -1), plan: h.past.at(-1)!, future: [h.plan, ...h.future] } : h;
    case "redo": return h.future.length ? { ...h, past: [...h.past, h.plan], plan: h.future[0]!, future: h.future.slice(1) } : h;
  }
}

export const editRow = (rowId: string, f: (r: Row) => Row) => (p: Plan): Plan => ({ ...p, rows: p.rows.map((r) => (r.id === rowId ? f(r) : r)) });
/**
 * Takes steps out. If one of them was unsnapped and held empty time open, the step after
 * it takes over that job, so the rest of the row stays where it was.
 */
function takeOut(steps: Step[], ids: Set<string>, sim: SimResult): Step[] {
  const out: Step[] = [];
  let held = false;
  steps.forEach((s, i) => {
    const r = sim.steps[i];
    if (ids.has(s.id)) { held ||= (r?.heldMs ?? 0) > 0; return; }
    out.push(held && s.atMs === undefined && r ? { ...s, atMs: r.pressMs, waitMs: undefined } : s);
    held = false;
  });
  return out;
}
export const removeSteps = (rowId: string, ids: Set<string>, sim: SimResult) => editRow(rowId, (r) => ({ ...r, steps: takeOut(r.steps, ids, sim) }));
/** Unsnaps the first of the chosen steps and puts it at a time. The other chosen ones follow it. */
export const placeAt = (rowId: string, ids: Set<string>, atMs: number, sim: SimResult) =>
  editRow(rowId, (r) => {
    const press = new Map(sim.steps.map((s) => [s.stepId, s.pressMs]));
    const moving = r.steps.filter((s) => ids.has(s.id)).map((s, i): Step => ({ ...s, atMs: i ? undefined : Math.round(atMs), ...(i ? {} : { waitMs: undefined }) }));
    const rest = takeOut(r.steps, ids, sim);
    const later = rest.findIndex((s) => (press.get(s.id) ?? 0) >= atMs);
    const at = later < 0 ? rest.length : later;
    return { ...r, steps: [...rest.slice(0, at), ...moving, ...rest.slice(at)] };
  });
/** Back into the chain, right after whatever comes before it. */
export const snapBack = (rowId: string, ids: Set<string>) => editRow(rowId, (r) => ({ ...r, steps: r.steps.map((s) => (ids.has(s.id) ? { ...s, atMs: undefined } : s)) }));
export const moveSteps = (rowId: string, ids: Set<string>, index: number) =>
  editRow(rowId, (r) => {
    const moving = r.steps.filter((s) => ids.has(s.id));
    const keep = (s: Step) => !ids.has(s.id);
    return { ...r, steps: [...r.steps.slice(0, index).filter(keep), ...moving, ...r.steps.slice(index).filter(keep)] };
  });
export const editStep = (rowId: string, stepId: string, patch: Partial<Step>) =>
  editRow(rowId, (r) => ({ ...r, steps: r.steps.map((s) => (s.id === stepId ? { ...s, ...patch } : s)) }));
export const addRow = (from?: Row) => (p: Plan): Plan => {
  if (p.rows.length >= MAX_ROWS) return p;
  const letter = "ABCD".split("").find((l) => !p.rows.some((r) => r.label === `Rotation ${l}`)) ?? "?";
  return { ...p, rows: [...p.rows, newRow(`Rotation ${letter}`, from?.steps, from)] };
};

/**
 * A copy of a row from a log that you can edit. Skills follow each other as usual, and only
 * ones after a real pause keep their time. `run`: simulates the copy. In a log a skill can look
 * a little too early for its cooldown, so in the copy those wait for it.
 */
export const planFromLog = (row: Row, sim: SimResult, run: (steps: Step[]) => SimResult): Row => {
  // Attacks at a boss that was already gone did nothing. In a plan they'd wait for the next one.
  const useless = new Set(sim.hits.map((h) => h.stepId));
  for (const h of sim.hits) if (!h.ghosted) useless.delete(h.stepId);
  const kept = row.steps.map((s, i) => ({ s, r: sim.steps[i]! })).filter((x) => !useless.has(x.s.id));
  let ready = -Infinity;
  const steps = kept.map(({ s: { instant: _, ...s }, r }): Step => {
    const gap = r.pressMs - ready;
    ready = Math.max(r.freeMs, r.recastMs ? r.pressMs + r.recastMs : ready);
    return { ...s, atMs: gap > LOG_PAUSE_MS ? s.atMs : undefined, ...(r.warnings.some((w) => w.startsWith("Breaks the combo")) ? { breaksCombo: true } : {}) };
  });
  for (let n = 0, from = 0; n < 3 * steps.length; n++) {
    const all = run(steps).steps, real = (k: number) => kept[k]?.s.atMs;
    const i = all.findIndex((s, k) => k >= from && (s.problem || (steps[k]!.atMs === undefined && real(k)! - s.pressMs > LOG_DRIFT_MS)));
    if (i < 0) break;
    const s = all[i]!, step = steps[i]!, wait = s.problem?.code === "cooldown" ? Math.ceil(s.problem.readyAtMs - s.pressMs) : 0;
    if (!s.problem) steps[i] = { ...step, waitMs: undefined, atMs: real(i) };
    else if (wait && wait <= LOG_WAIT_MS) { steps[i] = step.atMs === undefined ? { ...step, waitMs: (step.waitMs ?? 0) + wait } : { ...step, atMs: s.pressMs + wait }; from = i; continue; }
    // Some buffs start or end between the two times.
    else if (step.atMs === undefined && real(i)! > s.pressMs) { steps[i] = { ...step, waitMs: undefined, atMs: real(i) }; from = i; continue; }
    else if (s.problem.code === "combo" && s.problem.canBreak && !step.breaksCombo) { steps[i] = { ...step, breaksCombo: true }; from = i; continue; }
    // This one doesn't work. What comes after it still happens when it did.
    else if (steps[i + 1] && steps[i + 1]!.atMs === undefined) steps[i + 1] = { ...steps[i + 1]!, waitMs: undefined, atMs: real(i + 1) };
    from = i + 1;
  }
  return { ...newRow(`${row.label} (copy)`.slice(0, 60), steps, row), log: undefined };
};
const LOG_PAUSE_MS = 1000, LOG_WAIT_MS = 5000, LOG_DRIFT_MS = 500;

/** The last row is cleared, not removed. When one is left it's called Rotation A again, unless you gave it your own name. */
export const removeRow = (rowId: string) => (p: Plan): Plan => {
  if (p.rows.length === 1) return { ...p, rows: [{ ...p.rows[0]!, label: "Rotation A", steps: [], party: undefined }] };
  const rows = p.rows.filter((r) => r.id !== rowId);
  return { ...p, rows: rows.length === 1 && /^Rotation [A-Z?]$/.test(rows[0]!.label) ? [{ ...rows[0]!, label: "Rotation A" }] : rows };
};

/** Two uses of one buff this close together are the same one. */
const SAME_USE_MS = 1000;
/** Adds party buffs to a row, or moves ones that are already there. One that lands on another use of the same buff takes its place. */
export const putParty = (rowId: string, uses: PartyUse[]) =>
  editRow(rowId, (r) => {
    const near = (u: PartyUse) => uses.some((n) => n.id === u.id || (n.buff === u.buff && Math.abs(n.atMs - u.atMs) < SAME_USE_MS));
    return { ...r, party: [...(r.party ?? []).filter((u) => !near(u)), ...uses].sort((a, b) => a.atMs - b.atMs).slice(0, MAX_PARTY) };
  });
export const dropParty = (rowId: string, out: (u: PartyUse) => boolean) =>
  editRow(rowId, (r) => { const party = (r.party ?? []).filter((u) => !out(u)); return { ...r, party: party.length ? party : undefined }; });

/** Gives rows these party buffs, at the same times, in place of their own. Rows from a log keep what they had. */
export const copyParty = (uses: PartyUse[], to: (r: Row) => boolean) => (p: Plan): Plan =>
  ({ ...p, rows: p.rows.map((r) => (r.log || !to(r) ? r : { ...r, party: uses.length ? uses.map((u) => ({ ...u, id: newId() })) : undefined })) });

/** Decides every chance in a row at random, like one real pull. Without `roll`, they go back to the average. */
export const rollProcs = (rowId: string, sim: SimResult, roll: (() => number) | null) => {
  const chance = new Map(sim.steps.map((s) => [s.stepId, s.chance?.p]));
  const songs = new Map(sim.steps.map((s) => [s.stepId, s.rolls]));
  return editRow(rowId, (r) => ({ ...r, steps: r.steps.map((s0) => { const song = songs.get(s0.id), s = song || s0.rolls ? { ...s0, rolls: roll && song ? Array.from({ length: song.count }, () => (roll() < song.p ? "1" : "0")).join("") : undefined } : s0; const p = chance.get(s.id); return p === undefined && s.proc === undefined ? s : { ...s, proc: roll && p !== undefined ? roll() < p : undefined }; }) }));
};
