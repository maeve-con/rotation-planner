// Fixes known mistakes in fights imported by earlier versions, so they don't have to be imported again.
import type { Fight, Plan } from "./engine/types";

/**
 * Until 29 Dec 2026, a boss with no "gone" event in the log (UMAD phase 2 Kefka) was
 * kept up until the end of the fight, next to the later bosses. The sign is two enemies
 * with the same name up at once, with the earlier one lasting to the very end. Such a
 * boss now leaves when the phase it appeared in ends.
 */
export function repairFight(fight: Fight): Fight {
  if (fight.source !== "log") return fight;
  let changed = false;
  const targets = fight.targets.map((t) => ({
    ...t,
    targetable: t.targetable.map((w) => {
      const phase = fight.phases.find((p) => w.startMs >= p.startMs && w.startMs < p.endMs);
      const replaced = fight.targets.some((o) => o !== t && o.name === t.name && o.targetable.some((x) => x.startMs > w.startMs && x.startMs < w.endMs));
      if (!phase || !replaced || w.endMs !== fight.durationMs || phase.endMs >= w.endMs) return w;
      changed = true;
      return { ...w, endMs: phase.endMs };
    }),
  }));
  return changed ? { ...fight, targets } : fight;
}

/** The made-up UMAD timings were replaced by real ones on 29 Dec 2026. Old times mean nothing on the new timeline. */
export const repairPlan = (plan: Plan): Plan => (plan.fightId === "umad-placeholder" ? { ...plan, fightId: "umad", focus: null } : plan);
