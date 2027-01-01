import { formatTime, statusLabel, type SimResult } from "../engine/simulate";
import type { Row } from "../engine/types";
import type { CooldownUse, UnusedBuff } from "../engine/waste";
import { Dialog } from "./Dialog";
import { iconFor } from "./icons";

const secs = (ms: number) => `${(ms / 1000).toFixed(1)}s`;

/** Cooldowns that sat ready, and buffs that ran out. Each one is a button that goes to it. */
export function WasteDialog({ row, sim, cooldowns, buffs, onShow, onClose }: { row: Row; sim: SimResult; cooldowns: CooldownUse[]; buffs: UnusedBuff[]; onShow: (stepId: string) => void; onClose: () => void }) {
  const late = cooldowns.filter((c) => c.idle.length).sort((a, b) => b.lateMs / b.recastMs - a.lateMs / a.recastMs), fine = cooldowns.filter((c) => !c.idle.length && c.uses > 1);
  /** The action just before a moment, to show where it is. */
  const near = (ms: number) => sim.steps.findLast((s) => s.pressMs <= ms)?.stepId;
  return (
    <Dialog title={`Drift and unused buffs: ${row.label}`} onClose={onClose}>
      {late.length > 0 && (
        <table className="waste-table">
          <thead><tr><th>Cooldown</th><th>Uses</th><th>Sat ready</th><th>Used late at</th></tr></thead>
          <tbody>{late.map((c) => {
            const icon = iconFor(c.action);
            return (
              <tr key={c.key}>
                <th>{icon && <img src={icon} alt="" />}{c.action.name}</th>
                <td>{c.uses}{c.room > 0 && <small>room for {c.room} more</small>}</td>
                <td>{secs(c.lateMs)}</td>
                <td>{c.idle.map((d) => { const id = d.stepId ?? near(d.endMs); return <button key={d.startMs} title={`Ready at ${formatTime(d.startMs, 1)}`} onClick={() => id && onShow(id)}>{d.stepId ? `${formatTime(d.endMs)} +${secs(d.lateMs)}` : `Ready at the end for ${secs(d.lateMs)}`}</button>; })}</td>
              </tr>
            );
          })}</tbody>
        </table>
      )}
      {buffs.length > 0 && <>
        <h3>Buffs that ran out</h3>
        <p className="waste-buffs">{buffs.map((b) => { const id = near(b.endMs); return <button key={b.id + b.startMs} onClick={() => id && onShow(id)}>{statusLabel(b.id)} <small>{b.left === null ? "never used" : `${b.left} left`}, {formatTime(b.startMs)} to {formatTime(b.endMs)}</small></button>; })}</p>
      </>}
      {fine.length > 0 && <p>Never late: {fine.map((c) => c.action.name).join(", ")}.</p>}
      <p className="note">Waits under 2.5s, downtime, and time before the first use don't count. Neither does time when you couldn't afford the skill. Holding a skill for a burst shows up here too, so late isn't always wrong.</p>
    </Dialog>
  );
}
