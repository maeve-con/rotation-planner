import type { Plan } from "../engine/types";
import { Dialog } from "./Dialog";

/** open: the plan is on screen right now. */
export function DeletePlanDialog({ plan, open, onDelete, onClose }: { plan: Plan; open: boolean; onDelete: () => void; onClose: () => void }) {
  return (
    <Dialog title="Delete this plan?" onClose={onClose}>
      <p>"{plan.name}" will be removed from your saved plans.</p>
      {open && <p className="note">It's the plan you have open. It stays on screen, but it won't be saved anymore unless you save it again.</p>}
      <footer><button autoFocus onClick={onClose}>Keep it</button><button className="danger" onClick={onDelete}>Delete plan</button></footer>
    </Dialog>
  );
}
