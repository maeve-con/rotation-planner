// The open plan, its undo history, and the edits that can be made to it.
import { MAX_ROWS, type Plan, type Row, type Step } from "./engine/types";

export const newId = () => crypto.randomUUID().slice(0, 13);
export const newRow = (label: string, steps: Step[] = [], from?: Row): Row => ({
  id: newId(), label, gearSetId: from?.gearSetId ?? null, prepullMs: from?.prepullMs ?? 0,
  steps: steps.map((s) => ({ ...s, id: newId() })),
});
export const newPlan = (fightId: string, gearSetId: string, patch: string): Plan => ({
  schemaVersion: 1, id: newId(), name: "Untitled plan", updatedAt: "", job: "DRK", mode: "reborn", patch,
  fightId, gearSetId, focus: null, rows: [newRow("Rotation A")],
});

export interface History { past: Plan[]; plan: Plan; future: Plan[]; saved: Plan | null }
export type Action =
  | { do: "edit"; change: (p: Plan) => Plan }
  | { do: "load"; plan: Plan; saved: boolean }
  | { do: "saved"; plan: Plan }
  | { do: "undo" } | { do: "redo" };

export function reducer(h: History, a: Action): History {
  switch (a.do) {
    case "edit": {
      const plan = a.change(h.plan);
      return plan === h.plan ? h : { ...h, past: [...h.past.slice(-99), h.plan], plan, future: [] };
    }
    case "load": return { past: [...h.past.slice(-99), h.plan], plan: a.plan, future: [], saved: a.saved ? a.plan : null };
    case "saved": return { ...h, plan: a.plan, saved: a.plan };
    case "undo": return h.past.length ? { ...h, past: h.past.slice(0, -1), plan: h.past.at(-1)!, future: [h.plan, ...h.future] } : h;
    case "redo": return h.future.length ? { ...h, past: [...h.past, h.plan], plan: h.future[0]!, future: h.future.slice(1) } : h;
  }
}

export const editRow = (rowId: string, f: (r: Row) => Row) => (p: Plan): Plan => ({ ...p, rows: p.rows.map((r) => (r.id === rowId ? f(r) : r)) });
export const insertSteps = (rowId: string, index: number, steps: Step[]) =>
  editRow(rowId, (r) => ({ ...r, steps: [...r.steps.slice(0, index), ...steps, ...r.steps.slice(index)] }));
export const removeSteps = (rowId: string, ids: Set<string>) => editRow(rowId, (r) => ({ ...r, steps: r.steps.filter((s) => !ids.has(s.id)) }));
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
