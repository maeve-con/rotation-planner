import type { Plan, Row } from "../engine/types";
import { Dialog } from "./Dialog";

/** Asked before anything that would take unsaved work off the screen or change it a lot. */
export function UnsavedDialog({ plan, title, note, go, onSave, onClose }: { plan: Plan; title: string; note: string; go: string; /** Gives back whether it worked. */ onSave?: () => Promise<boolean>; onClose: (goOn: boolean) => void }) {
  return (
    <Dialog title={title} onClose={() => onClose(false)}>
      <p>"{plan.name}" has changes you haven't saved.</p>
      <p className="note">{note}</p>
      <footer>
        <button autoFocus onClick={() => onClose(false)}>Cancel</button>
        <button className="danger" onClick={() => onClose(true)}>{go} without saving</button>
        {onSave && <button className="primary" onClick={() => void onSave().then((ok) => onClose(ok))}>Save first</button>}
      </footer>
    </Dialog>
  );
}

/** last: the plan's only row, which is emptied instead of removed. */
export function DeleteRowDialog({ row, last, onDelete, onClose }: { row: Row; last: boolean; onDelete: () => void; onClose: () => void }) {
  const n = row.steps.length, what = `its ${n} action${n > 1 ? "s" : ""}`;
  return (
    <Dialog title={last ? "Clear this row?" : "Delete this row?"} onClose={onClose}>
      <p>{last ? `"${row.label}" will lose ${what}.` : `"${row.label}" and ${what} will be removed from this plan.`}</p>
      <footer><button autoFocus onClick={onClose}>Keep it</button><button className="danger" onClick={onDelete}>{last ? "Clear row" : "Delete row"}</button></footer>
    </Dialog>
  );
}
