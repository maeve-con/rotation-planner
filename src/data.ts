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
import drkGear from "../data/gear/drk.json";
import meleeGear from "../data/gear/melee.json";
import casterGear from "../data/gear/casters.json";
import rangedGear from "../data/gear/ranged.json";
import tankGear from "../data/gear/tanks.json";
import fruGear from "../data/gear/bis-fru.json";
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
import { BuildSchema, FightSchema, GearSetSchema, type GearSet, type JobData } from "./engine/types";
import { withLimitBreaks } from "./limitBreaks";
import { withPotion } from "./potions";

export const JOBS: Record<string, JobData> = Object.fromEntries([pld, war, drk, gnb, drg, rpr, sam, mnk, nin, vpr, mch, dnc, brd, rdm, pct, smn, blm].map((j) => [j.job, withLimitBreaks(withPotion(j as unknown as JobData))]));
export const PRESET_FIGHTS = [umad, fru, top, dsr, tea, uwu, ucob, dummy, ghost].map((f) => FightSchema.parse(f));

const LIBRARIES = [fending, maiming, striking, scouting, aiming, casting] as unknown as GearLibrary[];
/** Items, materia and food per job, for building gear sets. Jobs with the same armour share a file. */
export const GEAR_LIBRARY: Record<string, GearLibrary> = Object.fromEntries(Object.keys(JOBS).map((job) => {
  const lib = LIBRARIES.find((l) => l.gearClass === JOBS[job]!.gearClass)!;
  return [job, { ...lib, job, items: lib.items.filter((x) => !x.jobs || x.jobs.includes(job)) }];
}));
/** The first set of each job is its default. These have no totals in the file, because they come from the items. */
export const DEFAULT_GEAR: GearSet[] = [
  ...drkGear.map((g) => GearSetSchema.parse(g)),
  ...[...tankGear, ...meleeGear, ...rangedGear, ...casterGear, ...fruGear].map((g) => GearSetSchema.parse(withTotals(GEAR_LIBRARY[g.job]!, JOBS[g.job]!, { schemaVersion: 1, origin: "default", ...g } as unknown as GearSet, BuildSchema.parse(g.build)))),
];
/** The set a job starts with in a fight: the fight's own preset, or the job's usual one. */
export const defaultGear = (job: string, fightId: string) => (DEFAULT_GEAR.find((g) => g.job === job && g.fight === fightId) ?? DEFAULT_GEAR.find((g) => g.job === job && !g.fight))!.id;
