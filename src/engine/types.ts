// Data shapes shared by the engine, the UI and the saved files.
// Everything that can come from outside the app (plans, fights, gear) has a zod
// schema, and is checked with it before use.
import { z } from "zod";

const ms = z.number().int().min(-60_000).max(7_200_000);
const name = z.string().min(1).max(120);
const id = z.string().regex(/^[a-z0-9][a-z0-9_-]{0,63}$/);
const span = z.object({ startMs: ms, endMs: ms }).refine((s) => s.endMs > s.startMs, "end must be after start");

export const FightSchema = z.object({
  schemaVersion: z.literal(1),
  id,
  name,
  source: z.enum(["preset", "log"]),
  provisional: z.boolean().optional(),
  note: z.string().max(500).optional(),
  levelSync: z.number().int(),
  itemLevelSync: z.number().int().optional(),
  durationMs: ms.positive(),
  phases: z.array(z.object({ id, name, startMs: ms, endMs: ms })).max(20),
  targets: z.array(z.object({ id, name, targetable: z.array(span).max(200) })).min(1).max(20),
  bossCasts: z.array(z.object({ name, startMs: ms, endMs: ms })).max(3000),
  /** Debuffs on the player that let them hurt only one enemy, such as Epic Hero in UMAD phase 3. */
  locks: z.array(z.object({ name, startMs: ms, endMs: ms })).max(100).optional(),
});
export type Fight = z.infer<typeof FightSchema>;

const stat = z.number().int().min(0).max(99_999);
export const GearSetSchema = z.object({
  schemaVersion: z.literal(1),
  id,
  name,
  job: z.string().max(4),
  origin: z.enum(["default", "custom", "link"]),
  sourceUrl: z.string().max(300).optional(),
  weaponDamage: z.number().int().min(1).max(999),
  weaponDelayMs: z.number().int().min(1000).max(6000),
  racialBonus: z.number().int().min(-5).max(5),
  /** strength is BEFORE the party bonus; everything else is the in-game total. */
  stats: z.object({ strength: stat, crit: stat, determination: stat, directHit: stat, skillSpeed: stat, tenacity: stat }),
  note: z.string().max(500).optional(),
});
export type GearSet = z.infer<typeof GearSetSchema>;

export const StepSchema = z.object({
  id: z.string().max(64),
  actionId: z.string().max(64),
  /** Deliberate delay on top of the earliest legal moment. */
  waitMs: z.number().int().min(0).max(600_000).optional(),
  /** Enemies hit by an AoE. Capped by how many the player can really hurt at that moment. Default 1. */
  targets: z.number().int().min(1).max(20).optional(),
  /** Enemies hit by each of a pet's actions, in order. Capped like targets. Default 1 each. */
  petTargets: z.array(z.number().int().min(1).max(20)).max(20).optional(),
  /** The Blackest Night: does the shield fully break? Default true. */
  shieldBreaks: z.boolean().optional(),
});
export type Step = z.infer<typeof StepSchema>;

export const RowSchema = z.object({
  id: z.string().max(64),
  label: z.string().max(60),
  /** null = follow the plan's gear set. */
  gearSetId: z.string().max(64).nullable(),
  prepullMs: z.number().int().min(0).max(30_000),
  steps: z.array(StepSchema).max(3000),
});
export type Row = z.infer<typeof RowSchema>;

export const InitialStateSchema = z.object({
  gauges: z.record(z.string().max(40), z.number().min(0).max(100_000)),
  statuses: z.array(z.object({ id: z.string().max(40), remainingMs: z.number().min(0).max(600_000), stacks: z.number().int().min(1).max(99).optional() })).max(40),
  cooldowns: z.array(z.object({ key: z.string().max(64), remainingMs: z.number().min(0).max(600_000), charges: z.number().int().min(0).max(9).optional() })).max(60),
  /** Combo skills already used, such as ["syphon_strike"], so a section can start mid-combo. */
  combos: z.array(z.string().max(64)).max(8).optional(),
});
export type InitialState = z.infer<typeof InitialStateSchema>;

export const MAX_ROWS = 4;
export const PlanSchema = z.object({
  schemaVersion: z.literal(1),
  id,
  name,
  updatedAt: z.string().max(40),
  job: z.string().max(4),
  mode: z.enum(["reborn", "evolved"]),
  patch: z.string().max(10),
  fightId: id,
  gearSetId: z.string().max(64),
  /** null = the whole fight, from the pull. */
  focus: z.object({ startMs: ms, endMs: ms, initialState: InitialStateSchema }).nullable(),
  rows: z.array(RowSchema).min(1).max(MAX_ROWS),
});
export type Plan = z.infer<typeof PlanSchema>;

// ── Job data. Ships with the app; checked by the tests. ─────────────────────

export type Effect = (
  | { type: "changeGauge"; gauge: string; amount: number; onCombo?: boolean }
  | { type: "grantStatus"; status: string; durationMs?: number; extendToMaxMs?: number; stacks?: number; ifShieldBreaks?: boolean }
  | { type: "consumeStatus"; status: string; stacks: number }
) & { at: "press" | "impact" };

export interface ActionDef {
  id: string;
  gameId: number | null;
  /** The game's icon number. The images come from `npm run fetch-icons`. */
  iconId: number | null;
  name: string;
  short: string;
  tone: string;
  kind: "gcd" | "ogcd" | "item";
  category?: "weaponskill" | "spell";
  learnedAt: number;
  castMs: number;
  recastMs: number;
  recastScalesWithSpeed: boolean;
  recastGroup?: string;
  charges: number;
  animationLockMs: number | null;
  applicationDelayMs: number | null;
  needsTarget: boolean;
  shape: "single" | "aoe" | "self";
  /** 0 = centred on you. Used in tooltips only. */
  rangeYalms: number;
  radiusYalms: number;
  falloff?: number;
  potency: { base: number; combo?: number } | null;
  /** The skill that must come right before this one. Out of order is refused. */
  combo?: string;
  comboTrack?: string;
  preservesCombo: boolean;
  costs: { type: "gauge"; gauge: string; amount: number; freeWith?: string }[];
  requires: { type: "status"; status: string }[];
  blockedBy?: string[];
  effects: Effect[];
  replaces?: string;
  summon?: Summon;
  ticks?: { potency: number; immediate: boolean; count: number; intervalMs: number };
  panel: "main" | "ogcd" | "situational";
  panelOrder: number;
  unverified: string[];
  note?: string;
}

/** How a pet's damage differs from yours. Every pet has its own rule, so never copy one job's to another. */
export interface PetStats {
  /** Used instead of the job's main stat modifier, for base stat and weapon damage. */
  jobModifier: number;
  attackPowerModifier: number;
  /** Its own, instead of your race's. */
  raceBonus: number;
}

/**
 * A pet with a fixed list of actions, used one after another on its own timer. It starts, and
 * carries on after downtime or a phase change, once you hit something. Whatever it hasn't started when it leaves is lost.
 */
export interface Summon {
  durationMs: number;
  firstActionMs: number;
  intervalMs: number;
  color: string;
  ignoresStatuses: string[];
  /** The pet's own versions, so game IDs differ from the player's. A potency of 0 does no damage. */
  actions: { name: string; gameId: number; iconId: number; potency: number; aoe?: boolean; falloff?: number }[];
}

export interface StatusDef {
  id: string;
  damageMultiplier?: number;
  /** On the boss, not you. Keeps counting down while the boss is away, and is removed when the phase changes. */
  debuff?: boolean;
  /** Gives it a bar on the timeline. Required with damageMultiplier, debuff or readyFor, or if a skill needs it. Must differ from the job's other colours. */
  color?: string;
  /** From the game's Status table. For buffs with stacks, the full-stack one: the table's number + stacks - 1. */
  iconId?: number;
  /** Skills this makes ready to use, such as Dark Arts for Edge. Shown as a bright "Ready" label. */
  readyFor?: string[];
  maxStacks?: number;
  onHit?: { categories: string[]; consumeStacks: number; gauges: Record<string, number> };
}

export interface GaugeDef {
  id: string;
  max: number;
  start: number;
  passiveRegen?: { amount: number; everyMs: number } | null;
}

export interface JobData {
  schemaVersion: number;
  job: string;
  patch: string;
  mode: "reborn" | "evolved";
  validForLevels: [number, number];
  comboTimeoutMs: number;
  defaults: { animationLockMs: number; applicationDelayMs: number };
  autoAttack: { potency: number };
  stats: { mainStatModifier: number; attackPowerModifier: number; pet?: PetStats };
  gauges: GaugeDef[];
  statuses: StatusDef[];
  actions: ActionDef[];
}
