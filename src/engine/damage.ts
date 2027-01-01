// Damage and speed formulas for level 100. Values and sources are in
// docs/game-formulas.md, how they're used is in docs/formulas.md. Change both places.
import type { GearSet, JobData, PetStats } from "./types";

/** Level 100 constants. */
export const LEVEL = { main: 440, sub: 420, div: 2780 };

/** Round down, forgiving floating point noise such as 229.99999999999997. */
export const fl = (n: number) => Math.floor(n + 1e-7);

export const critRate = (crit: number) => fl((200 * (crit - LEVEL.sub)) / LEVEL.div + 50) / 1000;
export const critMultiplier = (crit: number) => (1400 + fl((200 * (crit - LEVEL.sub)) / LEVEL.div)) / 1000;
export const directHitRate = (dh: number) => fl((550 * (dh - LEVEL.sub)) / LEVEL.div) / 1000;
export const DIRECT_HIT_MULTIPLIER = 1.25;
export const determination = (det: number) => (1000 + fl((140 * (det - LEVEL.main)) / LEVEL.div)) / 1000;
/** Direct hit still helps a guaranteed one: it's added to determination. */
export const sureHitBonus = (dh: number) => fl((140 * (dh - LEVEL.sub)) / LEVEL.div) / 1000;
export const tenacity = (ten: number) => (1000 + fl((112 * (ten - LEVEL.sub)) / LEVEL.div)) / 1000;
export const speedTickMultiplier = (speed: number) => (1000 + fl((130 * (speed - LEVEL.sub)) / LEVEL.div)) / 1000;
export const attackPower = (stat: number, mod: number) => (fl((mod * (stat - LEVEL.main)) / LEVEL.main) + 100) / 100;
export const weaponMultiplier = (wd: number, jobMod: number) => fl((LEVEL.main * jobMod) / 1000 + wd) / 100;

/** Recast in ms after skill speed, then haste. The game works in hundredths of a second. */
export const recastWithSpeed = (baseMs: number, speed: number, hastePct = 0) =>
  fl((fl(((1000 - fl((130 * (speed - LEVEL.sub)) / LEVEL.div)) * baseMs) / 1000) * (100 - hastePct)) / 1000) * 10;
/** Two kinds of haste at once, in percent. They multiply, in hundredths. */
export const bothHastes = (a: number, b: number) => 100 - fl(((100 - a) * (100 - b)) / 100);
/** The usual GCD, with the job's own haste buff up if it has one. */
export const usualGcdMs = (job: JobData, speed: number) => recastWithSpeed(2500, speed, bothHastes(Math.max(0, ...job.statuses.map((s) => (s.brief ? 0 : s.haste ?? 0))), job.haste ?? 0));

export type HitKind = "direct" | "tick" | "pet" | "auto";

/** sureCrit, sureDirect: guaranteed. critRate, directRate: added by buffs. noLuck: never a critical or direct hit. */
export interface HitRules { sureCrit?: boolean; sureDirect?: boolean; critRate?: number; directRate?: number; noLuck?: boolean }

/**
 * How much critical hits add on average. A guaranteed one still gains from crit rate buffs:
 * the part of the buff it can't use for its chance is turned into damage.
 */
export function critFactor(crit: number, { sureCrit, critRate: extra = 0 }: HitRules = {}): number {
  const m = critMultiplier(crit);
  return sureCrit ? m * (fl((1 + (m - 1) * extra) * 1000) / 1000) : 1 + Math.min(1, critRate(crit) + extra) * (m - 1);
}

/** The same for direct hits. */
const directFactor = (dh: number, { sureDirect, directRate: extra = 0 }: HitRules = {}): number =>
  sureDirect ? DIRECT_HIT_MULTIPLIER * (fl((1 + (DIRECT_HIT_MULTIPLIER - 1) * extra) * 1000) / 1000) : 1 + Math.min(1, directHitRate(dh) + extra) * (DIRECT_HIT_MULTIPLIER - 1);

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
  const m = job.stats;
  const main = boosted(fl(s.main * (1 + partyBonusPct / 100)), boost);
  const playerBase = fl((LEVEL.main * m.mainStatModifier) / 100) + gear.racialBonus;
  // No party bonus for pets. Without a pet these aren't used.
  const pet: PetStats = m.pet ?? { jobModifier: m.mainStatModifier, attackPowerModifier: m.attackPowerModifier, raceBonus: gear.racialBonus };
  const petMain = (pet.mainStatScale ?? 1) * boosted(s.main - playerBase + fl((LEVEL.main * pet.jobModifier) / 100) + (pet.raceBonus === "yours" ? gear.racialBonus : pet.raceBonus), boost);

  const ap = attackPower(main, m.attackPowerModifier);
  const petAp = attackPower(petMain, pet.attackPowerModifier);
  const wd = weaponMultiplier(gear.weaponDamage, m.mainStatModifier);
  const petWd = weaponMultiplier(gear.weaponDamage, pet.jobModifier);
  const autoWd =
    fl(fl((LEVEL.main * m.mainStatModifier) / 1000 + gear.weaponDamage) * (gear.weaponDelayMs / 3000)) / 100;
  const det = determination(s.determination);
  const sureDet = fl((det + sureHitBonus(s.directHit)) * 1000) / 1000;
  const ten = tenacity(s.tenacity);
  const speed = speedTickMultiplier(s.skillSpeed);
  const direct = directHitRate(s.directHit);
  return {
    main,
    roll(potency, kind, how = {}) {
      const base = plain(potency, kind, how);
      if (how.noLuck) return { base, crit: [0, 1], direct: [0, 1] };
      return {
        base,
        crit: how.sureCrit ? [1, critFactor(s.crit, how)] : [Math.min(1, critRate(s.crit) + (how.critRate ?? 0)), critMultiplier(s.crit)],
        direct: how.sureDirect ? [1, directFactor(s.directHit, how)] : [Math.min(1, direct + (how.directRate ?? 0)), DIRECT_HIT_MULTIPLIER],
      };
    },
    hit: (potency, kind, how = {}) => plain(potency, kind, how) * (how.noLuck ? 1 : critFactor(s.crit, how) * directFactor(s.directHit, how)),
  };
  /** Average damage without critical or direct hits. */
  function plain(potency: number, kind: HitKind, how: HitRules) {
    const power = kind === "pet" ? petAp : ap;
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
  const share = (n: number) => `${(n * 100).toFixed(1)}%`;
  return {
    crit: `${share(critRate(stats.crit))} chance, +${share(critMultiplier(stats.crit) - 1)} damage`,
    determination: `+${share(determination(stats.determination) - 1)} damage`,
    directHit: `${share(directHitRate(stats.directHit))} chance, +${share(DIRECT_HIT_MULTIPLIER - 1).replace(".0", "")} damage`,
    skillSpeed: `${(usualGcdMs(job, stats.skillSpeed) / 1000).toFixed(2)}s GCD, +${share(speedTickMultiplier(stats.skillSpeed) - 1)} ${job.stats.magic ? "DoT" : "auto-attack and DoT"} damage`,
    tenacity: `+${share(tenacity(stats.tenacity) - 1)} damage`,
  };
}
