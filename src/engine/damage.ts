// Damage and speed formulas for level 100. Values and sources are in
// docs/game-formulas.md, how they're used is in docs/formulas.md. Change both places.
import type { GearSet, JobData } from "./types";

/** Level 100 constants. */
export const LEVEL = { main: 440, sub: 420, div: 2780 };

/** Round down, forgiving floating point noise such as 229.99999999999997. */
export const fl = (n: number) => Math.floor(n + 1e-7);

export const critRate = (crit: number) => fl((200 * (crit - LEVEL.sub)) / LEVEL.div + 50) / 1000;
export const critMultiplier = (crit: number) => (1400 + fl((200 * (crit - LEVEL.sub)) / LEVEL.div)) / 1000;
export const directHitRate = (dh: number) => fl((550 * (dh - LEVEL.sub)) / LEVEL.div) / 1000;
export const DIRECT_HIT_MULTIPLIER = 1.25;
export const determination = (det: number) => (1000 + fl((140 * (det - LEVEL.main)) / LEVEL.div)) / 1000;
export const tenacity = (ten: number) => (1000 + fl((112 * (ten - LEVEL.sub)) / LEVEL.div)) / 1000;
export const speedTickMultiplier = (speed: number) => (1000 + fl((130 * (speed - LEVEL.sub)) / LEVEL.div)) / 1000;
export const attackPower = (str: number, mod: number) => (fl((mod * (str - LEVEL.main)) / LEVEL.main) + 100) / 100;
export const weaponMultiplier = (wd: number, jobMod: number) => fl((LEVEL.main * jobMod) / 1000 + wd) / 100;

/** Recast in ms after skill speed. The game works in hundredths of a second. */
export const recastWithSpeed = (baseMs: number, speed: number) =>
  fl(((1000 - fl((130 * (speed - LEVEL.sub)) / LEVEL.div)) * baseMs) / 10_000) * 10;

export type HitKind = "direct" | "tick" | "pet" | "auto";

export interface DamageModel {
  /** Average damage of one hit, before buffs such as Darkside. */
  hit(potency: number, kind: HitKind): number;
  strength: number;
}

export function damageModel(gear: GearSet, job: JobData, partyBonusPct: number): DamageModel {
  const s = gear.stats;
  const m = job.stats;
  const strength = fl(s.strength * (1 + partyBonusPct / 100));
  const playerBase = fl((LEVEL.main * m.mainStatModifier) / 100) + gear.racialBonus;
  // No party bonus for pets. Without a pet these aren't used.
  const pet = m.pet ?? { jobModifier: m.mainStatModifier, attackPowerModifier: m.attackPowerModifier, raceBonus: gear.racialBonus };
  const petStrength = s.strength - playerBase + fl((LEVEL.main * pet.jobModifier) / 100) + pet.raceBonus;

  const ap = attackPower(strength, m.attackPowerModifier);
  const petAp = attackPower(petStrength, pet.attackPowerModifier);
  const wd = weaponMultiplier(gear.weaponDamage, m.mainStatModifier);
  const petWd = weaponMultiplier(gear.weaponDamage, pet.jobModifier);
  const autoWd =
    fl(fl((LEVEL.main * m.mainStatModifier) / 1000 + gear.weaponDamage) * (gear.weaponDelayMs / 3000)) / 100;
  const det = determination(s.determination);
  const ten = tenacity(s.tenacity);
  const speed = speedTickMultiplier(s.skillSpeed);
  const average =
    (1 + critRate(s.crit) * (critMultiplier(s.crit) - 1)) *
    (1 + directHitRate(s.directHit) * (DIRECT_HIT_MULTIPLIER - 1));

  return {
    strength,
    hit(potency, kind) {
      const power = kind === "pet" ? petAp : ap;
      const weapon = kind === "pet" ? petWd : kind === "auto" ? autoWd : wd;
      let d = fl(fl(fl(fl(potency * power) * det) * ten) * weapon);
      if (kind === "tick" || kind === "auto") d = fl(d * speed);
      if (potency < 100) d += 1;
      return d * average;
    },
  };
}
