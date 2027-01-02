// Gives each job its role's limit breaks, and its own level 3.
import data from "../data/limit-breaks.json";
import type { ActionDef, JobData } from "./engine/types";

interface Level { gameId?: number; name?: string; castMs: number; lockMs: number; times?: number; mitigation?: number; durationMs?: number; radiusYalms?: number }
interface Role { jobs: string[]; rangeYalms?: number; aoe?: boolean; levels: Level[] }
const THIRD = data.third as Record<string, { gameId: number; name: string }>;
export const limitBreakId = (level: number) => `limit_break_${level}`;

export function withLimitBreaks(job: JobData): JobData {
  const role = (Object.values(data.roles) as Role[]).find((r) => r.jobs.includes(job.job)), third = THIRD[job.job];
  if (!role || !third) throw new Error(`${job.job} has no limit break`);
  const made = role.levels.map((l, i): ActionDef => {
    const level = i + 1, own = level === 3 ? third : { gameId: l.gameId!, name: l.name! };
    return {
      id: limitBreakId(level), gameId: own.gameId, iconId: data.iconId, name: own.name, short: `LB${level}`, tone: "utility", kind: "ogcd", learnedAt: 1,
      castMs: l.castMs, recastMs: 0, recastScalesWithSpeed: false, charges: 1, animationLockMs: l.lockMs, applicationDelayMs: null,
      needsTarget: !!l.times, needsCombat: true, shape: role.aoe ? "aoe" : l.times ? "single" : "self", rangeYalms: role.rangeYalms ?? 0, radiusYalms: l.radiusYalms ?? 0,
      potency: null, preservesCombo: true, costs: [], requires: [], effects: [], panel: level === 3 ? "ogcd" : "none", panelOrder: 1000, unverified: l.times ? ["applicationDelayMs"] : [],
      limitBreak: { level, ...(l.times ? { times: l.times, than: role.levels[0]!.name! } : {}), ...(l.mitigation ? { mitigation: l.mitigation, durationMs: l.durationMs! } : {}) },
    };
  });
  return { ...job, actions: [...job.actions, ...made] };
}
