import { formatTime, statusLabel, type SimResult } from "../engine/simulate";
import type { ActionDef, JobData, Row } from "../engine/types";
import type { Waste } from "../engine/waste";
import { Dialog } from "./Dialog";
import { iconFor } from "./icons";

const secs = (ms: number) => `${(ms / 1000).toFixed(1)}s`;
/** Clips shorter than this are only rounding. */
const MIN_CLIP_MS = 10;

/** `instead`: what to call them if there are too many to list. */
const Skill = ({ of, instead }: { of: ActionDef[]; instead?: string }) => <>{of.slice(0, 1).map((a) => { const icon = iconFor(a); return icon && <img key={a.id} src={icon} alt="" />; })}{of.length > 3 && instead ? `${instead} skills` : of.map((a) => a.name).join(" or ")}</>;
const Count = ({ uses, most }: { uses: number; most: number | null }) => <td className={most !== null && uses < most ? "short" : ""}><b>{uses}</b>{most !== null && ` of ${most}`}</td>;

/** Cooldowns that sat ready, uses that would have fit, and windows and procs that went unused. Each time is a button that goes there. */
export function WasteDialog({ row, sim, waste, onShow, onClose }: { row: Row; sim: SimResult; waste: Waste; onShow: (stepId: string) => void; onClose: () => void }) {
  const short = (c: Waste["cooldowns"][number]) => (c.most === null ? 0 : c.most - c.uses);
  const used = waste.cooldowns.filter((c) => c.uses).sort((a, b) => short(b) - short(a) || b.lateMs / b.recastMs - a.lateMs / a.recastMs), never = waste.cooldowns.filter((c) => !c.uses);
  const given = [...waste.grants].sort((a, b) => b.given - b.used - (a.given - a.used));
  /** The action just before a moment, to show where it is. */
  const near = (ms: number) => sim.steps.findLast((s) => s.pressMs <= ms)?.stepId;
  const go = (id: string | undefined) => id && onShow(id);
  return (
    <Dialog title={`Drift and missed uses: ${row.label}`} onClose={onClose}>
      {used.length + never.length > 0 && (
        <table className="waste-table">
          <thead><tr><th>Cooldown</th><th title="Used as soon as it's ready, this many fit so far">Uses</th><th>Sat ready</th><th>Used late at</th></tr></thead>
          <tbody>
            {used.map((c) => (
              <tr key={c.key}>
                <th><Skill of={[c.action]} /></th><Count uses={c.uses} most={c.most} /><td>{c.lateMs ? secs(c.lateMs) : ""}</td>
                <td>{c.idle.map((d) => <button key={d.startMs} title={`Ready at ${formatTime(d.startMs, 1)}`} onClick={() => go(d.stepId ?? near(d.endMs))}>{d.stepId ? `${formatTime(d.endMs)} +${secs(d.lateMs)}` : `Ready at the end for ${secs(d.lateMs)}`}</button>)}</td>
              </tr>
            ))}
            {never.map((c) => <tr key={c.key}><th><Skill of={[c.action]} /></th><Count uses={0} most={c.most} /><td /><td className="quiet">Not used in this row</td></tr>)}
          </tbody>
        </table>
      )}
      {given.length > 0 && (
        <table className="waste-table">
          <thead><tr><th>Given by another skill or a proc</th><th>Uses</th><th>Missed at</th></tr></thead>
          <tbody>{given.map((g) => (
            <tr key={g.id + g.actions[0]!.id}>
              <th><Skill of={g.actions} instead={statusLabel(g.id)} />{g.actions.length <= 3 && <small>{statusLabel(g.id)}</small>}</th><Count uses={g.used} most={g.given} />
              <td>{g.missed.map((m) => <button key={m.startMs} title={`Up from ${formatTime(m.startMs, 1)} to ${formatTime(m.endMs, 1)}`} onClick={() => go(near(m.startMs))}>{formatTime(m.startMs)} to {formatTime(m.endMs)}{m.left !== null && `, ${m.left} left`}</button>)}</td>
            </tr>
          ))}</tbody>
        </table>
      )}
      <p className="note">"18 of 19" means 19 would have fit by the end of this row, used whenever the skill was ready and there was something to hit. Waits under 2.5s, downtime, time before the first use, and time when you couldn't afford it don't count as drift. Holding a skill for a burst shows up too, so this isn't always a mistake.</p>
    </Dialog>
  );
}

/** Every GCD that came late because of what was woven before it. */
export function ClipsDialog({ job, row, sim, onShow, onClose }: { job: JobData; row: Row; sim: SimResult; onShow: (stepId: string) => void; onClose: () => void }) {
  const byId = new Map(job.actions.map((a) => [a.id, a]));
  const clips = sim.steps.flatMap((s, i) => {
    if (s.clipMs < MIN_CLIP_MS) return [];
    const weaves: ActionDef[] = [];
    for (let k = i - 1; k >= 0 && byId.get(sim.steps[k]!.actionId)?.kind !== "gcd"; k--) if (!sim.steps[k]!.problem) weaves.unshift(byId.get(sim.steps[k]!.actionId)!);
    return [{ s, a: byId.get(s.actionId)!, weaves }];
  });
  return (
    <Dialog title={`Clipped GCDs: ${row.label}`} onClose={onClose}>
      <p>{secs(clips.reduce((n, c) => n + c.s.clipMs, 0))} over {clips.length} GCD{clips.length === 1 ? "" : "s"}.</p>
      <table className="waste-table">
        <thead><tr><th>At</th><th>GCD</th><th>Late by</th><th>After</th></tr></thead>
        <tbody>{clips.map(({ s, a, weaves }) => (
          <tr key={s.stepId}><td><button onClick={() => onShow(s.stepId)}>{formatTime(s.pressMs, 1)}</button></td><th><Skill of={[a]} /></th><td>{(s.clipMs / 1000).toFixed(2)}s</td><td>{weaves.map((w) => w.name).join(", ") || "A long cast or lock"}</td></tr>
        ))}</tbody>
      </table>
    </Dialog>
  );
}
