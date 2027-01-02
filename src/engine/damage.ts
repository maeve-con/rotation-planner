// Damage and speed formulas for every level a fight can sync you to. Values and sources are in
// docs/game-formulas.md, how they're used is in docs/formulas.md. Change both places.
import { CLANS } from "./gear";
import type { GearSet, JobData, PetStats } from "./types";

export interface LevelValues { main: number; sub: number; div: number; /** How much each point of main stat is worth. */ attack: { tank: number; other: number } }
/** What the formulas use at each level. Tanks at 70: 105 or 125, see docs/to-verify.md. */
export const LEVELS: Record<number, LevelValues> = {
  70: { main: 292, sub: 364, div: 900, attack: { tank: 105, other: 125 } },
  80: { main: 340, sub: 380, div: 1300, attack: { tank: 115, other: 165 } },
  90: { main: 390, sub: 400, div: 1900, attack: { tank: 156, other: 195 } },
  100: { main: 440, sub: 420, div: 2780, attack: { tank: 190, other: 237 } },
};
export const LEVEL = LEVELS[100]!;
/** The values for a job's level. A job is level 100 unless src/levels.ts made it for a lower one. */
export const levelOf = (job: { level?: number }) => LEVELS[job.level ?? 100]!;

/** Round down, forgiving floating point noise such as 229.99999999999997. */
export const fl = (n: number) => Math.floor(n + 1e-7);

export const critRate = (crit: number, lv = LEVEL) => fl((200 * (crit - lv.sub)) / lv.div + 50) / 1000;
export const critMultiplier = (crit: number, lv = LEVEL) => (1400 + fl((200 * (crit - lv.sub)) / lv.div)) / 1000;
export const directHitRate = (dh: number, lv = LEVEL) => fl((550 * (dh - lv.sub)) / lv.div) / 1000;
export const DIRECT_HIT_MULTIPLIER = 1.25;
export const determination = (det: number, lv = LEVEL) => (1000 + fl((140 * (det - lv.main)) / lv.div)) / 1000;
/** Direct hit still helps a guaranteed one: it's added to determination. */
export const sureHitBonus = (dh: number, lv = LEVEL) => fl((140 * (dh - lv.sub)) / lv.div) / 1000;
export const tenacity = (ten: number, lv = LEVEL) => (1000 + fl((112 * (ten - lv.sub)) / lv.div)) / 1000;
export const speedTickMultiplier = (speed: number, lv = LEVEL) => (1000 + fl((130 * (speed - lv.sub)) / lv.div)) / 1000;
export const attackPower = (stat: number, mod: number, lv = LEVEL) => (fl((mod * (stat - lv.main)) / lv.main) + 100) / 100;
export const weaponMultiplier = (wd: number, jobMod: number, lv = LEVEL) => fl((lv.main * jobMod) / 1000 + wd) / 100;

/** Recast in ms after skill speed, then haste. The game works in hundredths of a second. */
export const recastWithSpeed = (baseMs: number, speed: number, hastePct = 0, lv = LEVEL) =>
  fl((fl(((1000 - fl((130 * (speed - lv.sub)) / lv.div)) * baseMs) / 1000) * (100 - hastePct)) / 1000) * 10;
/** Two kinds of haste at once, in percent. They multiply, in hundredths. */
export const bothHastes = (a: number, b: number) => 100 - fl(((100 - a) * (100 - b)) / 100);
/** The usual GCD, with the job's own haste buff up if it has one. */
export const usualGcdMs = (job: JobData, speed: number) => recastWithSpeed(2500, speed, bothHastes(Math.max(0, ...job.statuses.map((s) => (s.brief ? 0 : s.haste ?? 0))), job.haste ?? 0), levelOf(job));

export type HitKind = "direct" | "tick" | "pet" | "auto";

/** sureCrit, sureDirect: guaranteed. critRate, directRate: added by buffs. noLuck: never a critical or direct hit. */
export interface HitRules { sureCrit?: boolean; sureDirect?: boolean; critRate?: number; directRate?: number; noLuck?: boolean }

/**
 * How much critical hits add on average. A guaranteed one still gains from crit rate buffs:
 * the part of the buff it can't use for its chance is turned into damage.
 */
export function critFactor(crit: number, { sureCrit, critRate: extra = 0 }: HitRules = {}, lv = LEVEL): number {
  const m = critMultiplier(crit, lv);
  return sureCrit ? m * (fl((1 + (m - 1) * extra) * 1000) / 1000) : 1 + Math.min(1, critRate(crit, lv) + extra) * (m - 1);
}

/** The same for direct hits. */
const directFactor = (dh: number, { sureDirect, directRate: extra = 0 }: HitRules, lv: LevelValues): number =>
  sureDirect ? DIRECT_HIT_MULTIPLIER * (fl((1 + (DIRECT_HIT_MULTIPLIER - 1) * extra) * 1000) / 1000) : 1 + Math.min(1, directHitRate(dh, lv) + extra) * (DIRECT_HIT_MULTIPLIER - 1);

export interface Roll { base: number; crit: [chance: number, times: number]; direct: [chance: number, times: number] }
export interface DamageModel {
  /** Average damage of one hit, before buffs such as Darkside. */
  hit(potency: number, kind: HitKind, how?: HitRules): number;
  /** The same hit before luck: its plain damage, then the chance and strength of a critical and a direct hit. */
  roll(potency: number, kind: HitKind, how?: HitRules): Roll;
  /** With the party bonus. */
  main: number;
}

/** A potion: this much of your main stat on top, up to a limit. */
export interface MainStatBoost { percent: number; max: number }
const boosted = (stat: number, b?: MainStatBoost) => (b ? stat + Math.min(b.max, fl((stat * b.percent) / 100)) : stat);

export function damageModel(gear: GearSet, job: JobData, partyBonusPct: number, boost?: MainStatBoost): DamageModel {
  const s = gear.stats;
  const m = job.stats, lv = levelOf(job);
  const main = boosted(fl(s.main * (1 + partyBonusPct / 100)), boost);
  const playerBase = fl((lv.main * m.mainStatModifier) / 100) + gear.racialBonus;
  // No party bonus for pets. Without a pet these aren't used.
  const pet: PetStats = m.pet ?? { jobModifier: m.mainStatModifier, attackPowerModifier: m.attackPowerModifier, raceBonus: gear.racialBonus };
  const petMain = (pet.mainStatScale ?? 1) * boosted(s.main - playerBase + fl((lv.main * pet.jobModifier) / 100) + (pet.raceBonus === "yours" ? gear.racialBonus : pet.raceBonus), boost);

  const ap = attackPower(main, m.attackPowerModifier, lv);
  // Nothing a caster wears has Strength on it, so it's only what the job and clan give. At 100 that's too little to do any damage.
  const str = job.autoAttack.strengthModifier;
  const autoAp = str === undefined ? ap : Math.max(0, attackPower(fl((fl((lv.main * str) / 100) + (CLANS.find(([n]) => n === gear.build?.clan)?.[1].strength ?? 0)) * (1 + partyBonusPct / 100)), m.attackPowerModifier, lv));
  const petAp = attackPower(petMain, pet.attackPowerModifier, lv);
  const wd = weaponMultiplier(gear.weaponDamage, m.mainStatModifier, lv);
  const petWd = weaponMultiplier(gear.weaponDamage, pet.jobModifier, lv);
  const autoWd =
    fl(fl((lv.main * (str ?? m.mainStatModifier)) / 1000 + gear.weaponDamage) * (gear.weaponDelayMs / 3000)) / 100;
  const det = determination(s.determination, lv);
  const sureDet = fl((det + sureHitBonus(s.directHit, lv)) * 1000) / 1000;
  const ten = tenacity(s.tenacity, lv);
  const speed = speedTickMultiplier(s.skillSpeed, lv);
  const direct = directHitRate(s.directHit, lv);
  return {
    main,
    roll(potency, kind, how = {}) {
      const base = plain(potency, kind, how);
      if (how.noLuck) return { base, crit: [0, 1], direct: [0, 1] };
      return {
        base,
        crit: how.sureCrit ? [1, critFactor(s.crit, how, lv)] : [Math.min(1, critRate(s.crit, lv) + (how.critRate ?? 0)), critMultiplier(s.crit, lv)],
        direct: how.sureDirect ? [1, directFactor(s.directHit, how, lv)] : [Math.min(1, direct + (how.directRate ?? 0)), DIRECT_HIT_MULTIPLIER],
      };
    },
    hit: (potency, kind, how = {}) => plain(potency, kind, how) * (how.noLuck ? 1 : critFactor(s.crit, how, lv) * directFactor(s.directHit, how, lv)),
  };
  /** Average damage without critical or direct hits. */
  function plain(potency: number, kind: HitKind, how: HitRules) {
    const power = kind === "pet" ? petAp : kind === "auto" ? autoAp : ap;
    const weapon = kind === "pet" ? petWd : kind === "auto" ? autoWd : wd;
    const sure = how.sureDirect ? sureDet : det;
    let d = m.magic && kind !== "auto" && kind !== "pet" ? fl(fl(fl(power * sure * 100) / 100 * fl(weapon * potency)) * ten) : fl(fl(fl(fl(potency * power) * sure) * ten) * weapon);
    if (kind === "tick" || kind === "auto") d = fl(d * speed);
    if (potency < 100) d += 1;
    return kind === "auto" ? d : fl(d * (m.traitMultiplier ?? 1));
  }
}

/** What each stat does, for showing next to it. */
export function statEffects(job: JobData, stats: GearSet["stats"]): Partial<Record<keyof GearSet["stats"], string>> {
  const lv = levelOf(job), share = (n: number) => `${(n * 100).toFixed(1)}%`;
  return {
    crit: `${share(critRate(stats.crit, lv))} chance, +${share(critMultiplier(stats.crit, lv) - 1)} damage`,
    determination: `+${share(determination(stats.determination, lv) - 1)} damage`,
    directHit: `${share(directHitRate(stats.directHit, lv))} chance, +${share(DIRECT_HIT_MULTIPLIER - 1).replace(".0", "")} damage`,
    skillSpeed: `${(usualGcdMs(job, stats.skillSpeed) / 1000).toFixed(2)}s GCD, +${share(speedTickMultiplier(stats.skillSpeed, lv) - 1)} ${job.stats.magic ? "DoT" : "auto-attack and DoT"} damage`,
    tenacity: `+${share(tenacity(stats.tenacity, lv) - 1)} damage`,
  };
}
