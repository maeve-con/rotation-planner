import { formatTime, statusLabel, type PetAction, type PetWindow, type SimResult } from "../engine/simulate";
import type { UnusedBuff } from "../engine/waste";
import { iconFor } from "./icons";
import type { JobData, StatusDef } from "../engine/types";

/** Height of one bar, with its gap. */
export const BAR_H = 21;
/** A buff with no real time limit, such as Dark Arts, is drawn this far past the last action. */
const OPEN_ENDED_MS = 5000;

/** Skills that can only be used, or are free, while this is up. Combo follow-ups are left out: the first skill stands for them. */
export const unlockedBy = (job: JobData, status: string) =>
  job.actions.filter((a) => !a.combo && (a.requires.some((r) => r.status === status) || a.requiresAny?.includes(status) || a.costs.some((c) => c.freeWith === status)));

/** A buff, a debuff on the boss, or a pet. */
export interface Bar {
  id: string; name: string; color: string; iconId?: number;
  startMs: number; endMs: number; usedMs?: number;
  away: { startMs: number; endMs: number }[];
  def?: StatusDef; pet?: PetWindow;
  lane: number;
}

/** Packs bars into as few lanes as possible. Damage buffs keep a lane of their own at the top. */
export function packBars(job: JobData, sim: SimResult): { bars: Bar[]; lanes: number } {
  const own = job.statuses.filter((s) => (s.damageMultiplier || s.multiplierByStacks || s.mainStat) && sim.buffs.some((b) => b.id === s.id)).map((s) => s.id);
  const buffs = sim.buffs.flatMap((b): Omit<Bar, "lane">[] => {
    const def = job.statuses.find((s) => s.id === b.id);
    if (!def) return [];
    const endMs = b.endMs - b.startMs > 600_000 ? Math.max(sim.lastActionEndMs, b.startMs) + OPEN_ENDED_MS : b.endMs;
    return [{ ...b, endMs, name: statusLabel(b.id), color: def.color!, iconId: def.iconId, away: b.away ?? [], def }];
  });
  const pets = sim.pets.flatMap((pet): Omit<Bar, "lane">[] => {
    const a = job.actions.find((x) => x.id === sim.steps.find((s) => s.stepId === pet.stepId)?.actionId);
    return a?.summon ? [{ id: a.id, name: a.name, color: a.summon.color, iconId: a.iconId ?? undefined, startMs: pet.startMs, endMs: pet.endMs, away: pet.away, pet }] : [];
  });
  // You're only ever in one of these, so they share a lane.
  const pair = job.aspects && [job.aspects.fire, job.aspects.ice].filter((id) => own.includes(id));
  if (pair?.length === 2) own.splice(own.indexOf(pair[1]!), 1);
  const free: number[] = []; // when each shared lane is next empty
  const bars = [...buffs, ...pets].sort((a, b) => a.startMs - b.startMs).flatMap((b): Bar[] => {
    const startMs = Math.max(b.startMs, sim.windowStartMs), endMs = Math.min(b.endMs, sim.windowEndMs);
    if (endMs <= startMs) return [];
    let lane = own.indexOf(pair?.includes(b.id) ? pair[0]! : b.id);
    if (lane < 0) {
      let i = free.findIndex((t) => t <= startMs);
      if (i < 0) i = free.length;
      free[i] = endMs;
      lane = own.length + i;
    }
    return [{ ...b, startMs, endMs, lane }];
  });
  return { bars, lanes: own.length + free.length };
}

const petTitle = (x: PetAction) =>
  `${x.name} at ${formatTime(x.startMs!, 1)}, ${!x.potency ? "no damage" : x.lost ? "hits nothing" : `${x.potency} potency${x.aoe ? `, ${x.targets} ${x.targets > 1 ? "enemies" : "enemy"} hit` : ""}`}`;

/** Buffs, debuffs on the boss, the windows they open for other skills, and what a pet does. */
export function BuffBars({ job, bars, unused, endMs, x, top, onPick }: {
  job: JobData; bars: Bar[]; /** The ones that ran out. */ unused: UnusedBuff[]; endMs: number; x: (ms: number) => number; top: number;
  /** A pet's action was clicked: select the skill that called the pet. */
  onPick: (stepId: string) => void;
}) {
  return bars.map((b) => {
    const left = x(b.startMs), at = (ms: number) => x(Math.min(Math.max(ms, b.startMs), b.endMs)) - left;
    const names = !b.def || b.def.damageMultiplier ? [] : unlockedBy(job, b.id).map((a) => a.name);
    const openTo = names.length ? b.usedMs ?? b.endMs : null;
    const what = names.join(" or ");
    const icon = iconFor(b), lost = b.def && unused.find((u) => u.id === b.id && u.endMs === b.endMs), lostText = lost && (lost.left === null ? (lost.what && !b.def!.readyFor ? `${lost.what} not used` : "Never used") : `${lost.left} left unused`);
    const acts = b.pet?.actions.filter((p) => p.startMs !== null && p.startMs >= b.startMs && p.startMs < b.endMs) ?? [];
    const size = acts.length > 1 ? Math.min(20, at(acts[1]!.startMs!) - at(acts[0]!.startMs!) - 1) : 20;
    return (
      <div key={`${b.id}${b.startMs}`} className={["buff", b.pet && "pet", lost && "unused"].filter(Boolean).join(" ")} style={{ left, width: x(b.endMs) - left, top: top + b.lane * BAR_H, "--c": b.color } as React.CSSProperties}
        title={`${b.name}, ${formatTime(b.startMs, 1)} to ${formatTime(b.endMs, 1)}${lostText ? `. ${lostText}` : what ? `. ${what} ${b.usedMs === undefined ? "can be used here" : `used at ${formatTime(b.usedMs, 1)}`}` : ""}`}>
        {openTo !== null && <i className="open" style={{ left: 0, width: at(openTo) }} />}
        {b.away.map((d) => <i key={d.startMs} className="off" style={{ left: at(d.startMs), width: at(d.endMs) - at(d.startMs) }} />)}
        {b.endMs > endMs && <i className="later" style={{ left: at(endMs), right: 0 }} />}
        <span>{icon && <img src={icon} alt="" draggable={false} />}{b.name}{lostText ? <em>{lostText}</em> : what && b.usedMs === undefined && <em>{what} ready</em>}</span>
        {acts.map((p) => {
          const own = iconFor(p);
          return (
            <button key={p.name} className={["pet-act", p.lost && "lost", p.startMs! > endMs && "ahead"].filter(Boolean).join(" ")} style={{ left: at(p.startMs!), width: size }} title={petTitle(p)} aria-label={petTitle(p)} onClick={() => onPick(b.pet!.stepId)}>
              {own ? <img src={own} alt="" draggable={false} /> : size > 14 && p.name[0]}
              {p.targets > 1 && size > 14 && <b>{p.targets}</b>}
            </button>
          );
        })}
      </div>
    );
  });
}
