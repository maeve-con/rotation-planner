// Makes a job for a fight that syncs you to a lower level: fewer skills, older versions of some,
// and lower potencies. Each step down is a list of changes in data/levels/, on top of the level above it.
import { LEVELS } from "./engine/damage";
import type { ActionDef, JobData, StatusDef } from "./engine/types";

/** Changes to one thing. null takes a field away, and in place of the whole thing it takes that away. */
type Change = Record<string, unknown> | null;
export interface LevelChanges {
  /** Skills you have at this level and not above it, because they get replaced. `like`: the same as this one, apart from what's given. */
  newActions?: (Record<string, unknown> & { id: string; like?: string })[];
  newStatuses?: StatusDef[];
  actions?: Record<string, Change>;
  statuses?: Record<string, Change>;
  gauges?: Record<string, Change>;
  /** Anything else about the job. */
  job?: Record<string, unknown>;
}
export type LevelFile = { job: string; levels: Record<string, LevelChanges> };

const change = <T extends object>(x: T, c: Record<string, unknown>): T => Object.fromEntries(Object.entries({ ...x, ...c }).filter(([, v]) => v !== null)) as T;
/** Fields where null means "not known" instead of "take it away". */
const MAY_BE_NULL = ["potency", "gameId", "iconId", "animationLockMs", "applicationDelayMs"];
const changeAction = (a: ActionDef, c: Record<string, unknown>) => ({ ...change(a, c), ...Object.fromEntries(MAY_BE_NULL.filter((k) => c[k] === null || (c[k] === undefined && (a as unknown as Record<string, unknown>)[k] === null)).map((k) => [k, null])) }) as ActionDef;
const changeAll = <T extends { id: string }>(list: T[], by: Record<string, Change> | undefined, how: (x: T, c: Record<string, unknown>) => T, what: string): T[] => {
  for (const id of Object.keys(by ?? {})) if (!list.some((x) => x.id === id)) throw new Error(`There's no ${what} "${id}" to change`);
  return list.flatMap((x) => { const c = by?.[x.id]; return c === undefined ? [x] : c === null ? [] : [how(x, c)]; });
};

/** Every status a skill can give you. */
const given = (job: JobData) => new Set([...job.actions.flatMap((a) => a.effects.flatMap((e) => ("status" in e && e.type === "grantStatus" ? [e.status, ...(e.addsStacks ? [e.addsStacks.becomes] : [])] : []))), ...job.statuses.flatMap((s) => [...(s.others ? [s.others] : []), ...(s.speeds?.then ? [s.speeds.then.status] : [])])]);
const without = (list: string | string[] | undefined, gone: Set<string>) => [list ?? []].flat().filter((id) => !gone.has(id));

/** Takes away what belongs to a skill you don't have yet, such as the buff that only makes it ready. `before`: the same job before skills were taken away. */
function tidy(job: JobData, before: JobData): JobData {
  const has = new Set(job.actions.map((a) => a.id)), was = given(before), now = given(job), gone = new Set<string>();
  const statuses = job.statuses.flatMap((s) => {
    const left = s.readyFor?.filter((id) => has.has(id));
    if ((was.has(s.id) && !now.has(s.id)) || (left && !left.length && !s.damageMultiplier && !s.haste && !s.critRate && !s.makesInstant)) { gone.add(s.id); return []; }
    return [{ ...s, ...(left ? { readyFor: left } : {}) }];
  });
  for (const s of statuses) if (s.excludes) { const left = without(s.excludes, gone); if (left.length) s.excludes = left; else delete s.excludes; }
  const actions = job.actions.map((a) => {
    const any = a.requiresAny && without(a.requiresAny, gone), needs = a.requires.find((r) => gone.has(r.status))?.status ?? (any && !any.length ? a.requiresAny![0] : undefined);
    if (needs) throw new Error(`${job.job}: "${a.id}" needs "${needs}", which nothing gives anymore`);
    return {
      ...a,
      effects: a.effects.filter((e) => !("status" in e && gone.has(e.status)) && !(e.type === "reduceCooldown" && !has.has(e.action))),
      ...(any ? { requiresAny: any } : {}),
      ...(a.litBy ? { litBy: without(a.litBy, gone) } : {}),
      ...(a.comboAlso ? { comboAlso: a.comboAlso.filter((id) => has.has(id)) } : {}),
      ...(a.blockedBy ? { blockedBy: without(a.blockedBy, gone) } : {}),
      ...(a.variants ? { variants: a.variants.filter((v) => !gone.has(v.status)) } : {}),
    };
  });
  const next = { ...job, statuses, actions };
  return gone.size ? tidy(next, job) : next;
}

/** Skills that are `like` another one only to save writing, and do something else. */
const NOT_THE_SAME = ["fire"];
/** What each skill is called at other levels, such as Edge of Shadow and Edge of Darkness. */
export function sameSkills(file: LevelFile): (id: string) => string[] {
  const groups = new Map<string, string[]>();
  for (const c of Object.values(file.levels)) for (const n of c.newActions ?? []) if (n.like && !NOT_THE_SAME.includes(n.id)) {
    const all = [...new Set([...(groups.get(n.like) ?? [n.like]), ...(groups.get(n.id) ?? [n.id])])];
    for (const id of all) groups.set(id, all);
  }
  return (id) => groups.get(id) ?? [];
}

export function atLevel(top: JobData, file: LevelFile, level: number): JobData {
  let job = top;
  for (const at of Object.keys(file.levels).map(Number).sort((a, b) => b - a)) {
    if (at < level) break;
    const c = file.levels[at]!, above = job;
    const added = (c.newActions ?? []).map(({ like, ...own }) => {
      const from = like === undefined ? undefined : job.actions.find((a) => a.id === like);
      if (like !== undefined && !from) throw new Error(`${job.job} ${at}: there's no "${like}" for "${own.id}" to be like`);
      const made = (from ? changeAction(from, own) : own) as unknown as ActionDef;
      // Its hit isn't measured unless the file says so, because it belongs to the newer skill.
      return from && own.applicationDelayMs === undefined ? { ...made, unverified: [...new Set([...made.unverified, "applicationDelayMs"])] } : made;
    });
    job = {
      ...job, ...(c.job ? change(job, c.job) : {}),
      gauges: changeAll(job.gauges, c.gauges, change, "gauge"),
      statuses: changeAll([...job.statuses, ...(c.newStatuses ?? [])], c.statuses, change, "status"),
      actions: changeAll([...job.actions, ...added], c.actions, changeAction, "skill").filter((a) => a.learnedAt <= at),
    };
    const lv = LEVELS[at]!, { stats } = job;
    job = tidy({ ...job, level: at, stats: { ...stats, attackPowerModifier: job.gearClass === "fending" ? lv.attack.tank : lv.attack.other, ...(stats.pet ? { pet: { ...stats.pet, attackPowerModifier: lv.attack.other } } : {}) } }, above);
  }
  if ((job.level ?? 100) !== level) throw new Error(`${top.job} isn't ready for level ${level}`);
  return job;
}
