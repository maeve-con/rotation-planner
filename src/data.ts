// Everything that ships with the app.
import drg from "../data/jobs/drg.reborn.json";
import drk from "../data/jobs/drk.reborn.json";
import gnb from "../data/jobs/gnb.reborn.json";
import rpr from "../data/jobs/rpr.reborn.json";
import pld from "../data/jobs/pld.reborn.json";
import mnk from "../data/jobs/mnk.reborn.json";
import nin from "../data/jobs/nin.reborn.json";
import vpr from "../data/jobs/vpr.reborn.json";
import mch from "../data/jobs/mch.reborn.json";
import dnc from "../data/jobs/dnc.reborn.json";
import brd from "../data/jobs/brd.reborn.json";
import rdm from "../data/jobs/rdm.reborn.json";
import pct from "../data/jobs/pct.reborn.json";
import smn from "../data/jobs/smn.reborn.json";
import blm from "../data/jobs/blm.reborn.json";
import sam from "../data/jobs/sam.reborn.json";
import war from "../data/jobs/war.reborn.json";
import pldLower from "../data/levels/pld.json";
import warLower from "../data/levels/war.json";
import drkLower from "../data/levels/drk.json";
import gnbLower from "../data/levels/gnb.json";
import drgLower from "../data/levels/drg.json";
import rprLower from "../data/levels/rpr.json";
import samLower from "../data/levels/sam.json";
import mnkLower from "../data/levels/mnk.json";
import ninLower from "../data/levels/nin.json";
import vprLower from "../data/levels/vpr.json";
import mchLower from "../data/levels/mch.json";
import dncLower from "../data/levels/dnc.json";
import brdLower from "../data/levels/brd.json";
import rdmLower from "../data/levels/rdm.json";
import pctLower from "../data/levels/pct.json";
import smnLower from "../data/levels/smn.json";
import blmLower from "../data/levels/blm.json";
import drkGear from "../data/gear/drk.json";
import meleeGear from "../data/gear/melee.json";
import casterGear from "../data/gear/casters.json";
import rangedGear from "../data/gear/ranged.json";
import tankGear from "../data/gear/tanks.json";
import fruGear from "../data/gear/bis-fru.json";
import syncedGear from "../data/gear/synced.json";
import fending from "../data/gear/library-fending.json";
import maiming from "../data/gear/library-maiming.json";
import striking from "../data/gear/library-striking.json";
import scouting from "../data/gear/library-scouting.json";
import aiming from "../data/gear/library-aiming.json";
import casting from "../data/gear/library-casting.json";
import umad from "../data/fights/umad.json";
import fru from "../data/fights/fru.json";
import top from "../data/fights/top.json";
import dsr from "../data/fights/dsr.json";
import tea from "../data/fights/tea.json";
import uwu from "../data/fights/uwu.json";
import ucob from "../data/fights/ucob.json";
import dummy from "../data/fights/striking-dummy.json";
import ghost from "../data/fights/ghosting-test.json";
import { withTotals, type GearLibrary } from "./engine/gear";
import { BuildSchema, FightSchema, GearSetSchema, type Fight, type GearSet, type JobData, type Plan } from "./engine/types";
import { isFight } from "./engine/guessKills";
import { atLevel, sameSkills, type LevelFile } from "./levels";
import { withLimitBreaks } from "./limitBreaks";
import { withPotion } from "./potions";

export const JOBS: Record<string, JobData> = Object.fromEntries([pld, war, drk, gnb, drg, rpr, sam, mnk, nin, vpr, mch, dnc, brd, rdm, pct, smn, blm].map((j) => [j.job, withLimitBreaks(withPotion(j as unknown as JobData))]));
const LOWER = Object.fromEntries(([pldLower, warLower, drkLower, gnbLower, drgLower, rprLower, samLower, mnkLower, ninLower, vprLower, mchLower, dncLower, brdLower, rdmLower, pctLower, smnLower, blmLower] as unknown as LevelFile[]).map((f) => [f.job, f]));
/** The levels PPDP knows every job at. */
export const JOB_LEVELS = [100, 90, 80, 70];
const made = new Map<string, JobData>();
/** A job as it is in a fight that syncs you to this level. Always the same object for the same level. */
export function jobAt(job: string, level: number): JobData {
  const top = JOBS[job]!;
  if (level >= 100 || !JOB_LEVELS.includes(level)) return top;
  const key = `${job} ${level}`, have = made.get(key);
  if (have) return have;
  const own = atLevel(top, LOWER[job]!, level);
  made.set(key, own);
  return own;
}
export const PRESET_FIGHTS = [umad, fru, top, dsr, tea, uwu, ucob, dummy, ghost].map((f) => FightSchema.parse(f));

/** Logs don't show when the party is frozen. It's always at the same point of a phase, so it comes from the built-in fight. */
function withFreezes(f: Fight): Fight {
  const b = f.source === "log" && !f.freezes ? builtIn(f) : undefined;
  const freezes = (b?.freezes ?? []).flatMap((z) => {
    const phase = b!.phases.find((p) => z.startMs >= p.startMs && z.startMs < p.endMs), mine = phase && f.phases.find((p) => p.name === phase.name);
    return mine ? [{ ...z, startMs: z.startMs - phase.startMs + mine.startMs, endMs: z.endMs - phase.startMs + mine.startMs }] : [];
  });
  return freezes.length ? { ...f, freezes } : f;
}
const LOG_END = /\s*\(log.*$/;
/** The built-in version of a fight from a log. Logs don't say which level a fight syncs you to, but the built-in one does. */
const builtIn = (f: Fight) => (f.source === "log" ? PRESET_FIGHTS.find((p) => p.itemLevelSync && isFight(p, f.name.replace(LOG_END, ""))) : f);
export function withRealLevel(raw: Fight): Fight {
  const f = withFreezes(raw);
  const b = f.source === "log" && !f.itemLevelSync ? builtIn(f) : undefined;
  // FF Logs has other names for some. This way they all look the same in the menu.
  return b ? { ...f, name: `${b.name}${LOG_END.exec(f.name)?.[0].replace(/^\s*/, " ") ?? ""}`.slice(0, 120), levelSync: b.levelSync, itemLevelSync: b.itemLevelSync } : f;
}
/** A plan whose skills don't exist at its fight's level uses the ones you have there instead, such as Edge of Darkness for Edge of Shadow. */
export function fitToLevel(plan: Plan, level: number): Plan {
  if (!LOWER[plan.job]) return plan;
  const has = new Set(jobAt(plan.job, level).actions.map((a) => a.id)), same = sameSkills(LOWER[plan.job]!);
  const now = (id: string) => (has.has(id) ? id : same(id).find((x) => has.has(x)) ?? id);
  if (!plan.rows.some((r) => r.steps.some((s) => now(s.actionId) !== s.actionId))) return plan;
  return { ...plan, rows: plan.rows.map((r) => ({ ...r, steps: r.steps.map((s) => ({ ...s, actionId: now(s.actionId) })) })) };
}

const LIBRARIES = [fending, maiming, striking, scouting, aiming, casting] as unknown as GearLibrary[];
/** Items, materia and food per job, for building gear sets. Jobs with the same armour share a file. */
export const GEAR_LIBRARY: Record<string, GearLibrary> = Object.fromEntries(Object.keys(JOBS).map((job) => {
  const lib = LIBRARIES.find((l) => l.gearClass === JOBS[job]!.gearClass)!;
  return [job, { ...lib, job, items: lib.items.filter((x) => !x.jobs || x.jobs.includes(job)) }];
}));
/** The first set of each job is its default. These have no totals in the file, because they come from the items. */
export const DEFAULT_GEAR: GearSet[] = [
  ...drkGear.map((g) => GearSetSchema.parse(g)),
  ...[...tankGear, ...meleeGear, ...rangedGear, ...casterGear, ...fruGear, ...syncedGear].map((g) => GearSetSchema.parse(withTotals(GEAR_LIBRARY[g.job]!, JOBS[g.job]!, { schemaVersion: 1, origin: "default", ...g } as unknown as GearSet, BuildSchema.parse(g.build)))),
];
/** The set a job starts with in a fight: the fight's own preset, or the job's usual one. */
export const gearFor = (job: string, fight: Fight) => defaultGear(job, builtIn(fight)?.id ?? fight.id);
export const defaultGear = (job: string, fightId: string) => (DEFAULT_GEAR.find((g) => g.job === job && g.fight === fightId) ?? DEFAULT_GEAR.find((g) => g.job === job && !g.fight))!.id;
