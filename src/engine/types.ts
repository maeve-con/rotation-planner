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
  /** Its folder in the side menu. Fights from logs have their own. */
  category: z.enum(["ultimate", "savage", "practice"]).optional(),
  provisional: z.boolean().optional(),
  note: z.string().max(500).optional(),
  levelSync: z.number().int(),
  itemLevelSync: z.number().int().optional(),
  durationMs: ms.positive(),
  /** latestKillMs: this phase ends when the boss dies, at this moment at the latest. Without it, the phase always takes the same time. usualKillMs: used until the user picks a kill time. Missing = the latest. earliestKillMs: it can't die before this. sameBoss: still the boss from the phase before, so debuffs carry over. */
  phases: z.array(z.object({ id, name, startMs: ms, endMs: ms, latestKillMs: ms.optional(), usualKillMs: ms.optional(), earliestKillMs: ms.optional(), sameBoss: z.boolean().optional() })).max(20),
  targets: z.array(z.object({ id, name, targetable: z.array(span).max(200) })).min(1).max(20),
  bossCasts: z.array(z.object({ name, startMs: ms, endMs: ms })).max(3000),
  /** Debuffs on the player that let them hurt only one enemy, such as Epic Hero in UMAD phase 3. */
  locks: z.array(z.object({ name, startMs: ms, endMs: ms })).max(100).optional(),
});
export type Fight = z.infer<typeof FightSchema>;

const stat = z.number().int().min(0).max(99_999);
const gameId = z.number().int().min(0).max(9_999_999);
const chosen = z.number().int().min(0).max(9_999).optional();
/** materia: one item number per slot, 0 = empty. relic: stats the player picked, for relic weapons. */
export const BuildItemSchema = z.object({
  id: gameId,
  materia: z.array(gameId).max(5),
  relic: z.object({ crit: chosen, determination: chosen, directHit: chosen, skillSpeed: chosen, tenacity: chosen }).optional(),
});
export type BuildItem = z.infer<typeof BuildItemSchema>;
const worn = BuildItemSchema.optional();
/** What a gear set is made of. The set's stats are worked out from it by src/engine/gear.ts. */
export const BuildSchema = z.object({
  clan: z.string().max(40),
  food: gameId.nullable(),
  items: z.object({ weapon: worn, offhand: worn, head: worn, body: worn, hands: worn, legs: worn, feet: worn, ears: worn, neck: worn, wrists: worn, ringLeft: worn, ringRight: worn }),
});
export type Build = z.infer<typeof BuildSchema>;
export const GearSetSchema = z.object({
  schemaVersion: z.literal(1),
  id,
  name,
  job: z.string().max(4),
  origin: z.enum(["default", "custom", "link"]),
  sourceUrl: z.string().max(300).optional(),
  /** A preset made for one fight. */
  fight: id.optional(),
  weaponDamage: z.number().int().min(1).max(999),
  weaponDelayMs: z.number().int().min(1000).max(6000),
  racialBonus: z.number().int().min(-5).max(5),
  /** main: Strength, Dexterity and so on, BEFORE the party bonus. Everything else is the in-game total. Sets saved before 31 Dec 2026 call it strength. */
  stats: z.preprocess((s) => { const old = s as { strength?: unknown; main?: unknown } | null; if (!old || typeof old !== "object" || old.main !== undefined || old.strength === undefined) return s; const { strength, ...rest } = old; return { main: strength, ...rest }; },
    z.object({ main: stat, crit: stat, determination: stat, directHit: stat, skillSpeed: stat, tenacity: stat })),
  note: z.string().max(500).optional(),
  /** Missing when the stats were typed in by hand. */
  build: BuildSchema.optional(),
});
export type GearSet = z.infer<typeof GearSetSchema>;

export const StepSchema = z.object({
  id: z.string().max(64),
  actionId: z.string().max(64),
  /** Deliberate delay on top of the earliest legal moment. */
  waitMs: z.number().int().min(0).max(600_000).optional(),
  /** Unsnapped: starts at this moment of the fight, or as soon after as it can. Used instead of waitMs. The only time a plan stores for an action. */
  atMs: ms.optional(),
  /** Enemies hit by an AoE. Capped by how many the player can really hurt at that moment. Default 1. */
  targets: z.number().int().min(1).max(20).optional(),
  /** Enemies hit by each of a pet's actions, in order. Capped like targets. Default 1 each. */
  petTargets: z.array(z.number().int().min(1).max(20)).max(20).optional(),
  /** The Blackest Night: does the shield fully break? Default true. */
  shieldBreaks: z.boolean().optional(),
  /** May start a new combo in the middle of another. Default false, so combos aren't broken by accident. */
  breaksCombo: z.boolean().optional(),
  /** Used on the second enemy instead of the main one, to put a debuff such as Death's Design on it. Ignored while only one can be hurt. */
  otherEnemy: z.boolean().optional(),
  /** Decides a chance on this skill: it happens or it doesn't. Missing = the average. */
  proc: z.boolean().optional(),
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
  /** When you expect each phase's boss to die, from the start of that phase. Missing = the fight's usual time. */
  killTimes: z.record(id, z.number().int().min(0).max(7_200_000)).optional(),
  /** How often each kind of proc happens, in percent. Missing = the usual chance. */
  procRates: z.record(z.string().max(40), z.number().min(0).max(100)).optional(),
  /** null = the whole fight, from the pull. */
  focus: z.object({ startMs: ms, endMs: ms, initialState: InitialStateSchema }).nullable(),
  rows: z.array(RowSchema).min(1).max(MAX_ROWS),
});
export type Plan = z.infer<typeof PlanSchema>;

// ── Job data. Ships with the app; checked by the tests. ─────────────────────

export type Effect = (
  /** ifHit: only if you take a hit, such as Tengentsu. The step can say you don't. */
  | {
      type: "changeGauge"; gauge: string; amount: number; onCombo?: boolean; ifHit?: boolean;
      /** How much it gives before the pull instead, such as Forbidden Meditation. */
      prepull?: number;
      /** Goes into this gauge instead if the first is full, such as Celestial Revolution's Nadi. */
      orElse?: string;
    }
  | {
      type: "grantStatus"; status: string; durationMs?: number; extendToMaxMs?: number; stacks?: number; ifShieldBreaks?: boolean;
      /** Only makes a buff you already have longer. */
      onlyExtends?: boolean;
      /** Adds stacks to the ones you have. A full stack turns into another status. */
      addsStacks?: { max: number; becomes: string; durationMs: number };
      /** Adds one stack to the ones you have, up to this many, and starts the time again. */
      stacksTo?: number;
      /** Only while this one is up. Checked when pressed. */
      during?: string;
      /** Can't outlast this one, such as Starcross Ready and Life of the Dragon. */
      endsWith?: string;
    }
  | { type: "consumeStatus"; status: string; stacks: number }
  /** Takes time off another cooldown. `during`: only while this is up. */
  | { type: "reduceCooldown"; action: string; ms: number; during?: string }
) & { at: "press" | "impact" };

/** A stronger version of a skill while a buff is up. The first one that fits is used, and a stack of the buff is spent. */
export interface Variant { status: string; potency: number; instant?: boolean; /** For damage over time. */ tick?: number }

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
  /** GCDs with a cooldown of their own, such as Gnashing Fang. Gets shorter with speed if the recast does. */
  cooldownMs?: number;
  /** That cooldown doesn't get shorter with speed, such as Soul Slice. */
  fixedCooldown?: boolean;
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
  variants?: Variant[];
  /** Hits this many times, each with the full potency. */
  hits?: number;
  /** Your shadow or pet does the damage, not you. */
  petHit?: boolean;
  /**
   * A ninjutsu, with its mudra included: half a second each before it goes off. `steps`: how many mudra. `last`: the one it ends on.
   * Uses a mudra charge, except with Kassatsu or during Ten Chi Jin.
   */
  ninjutsu?: { steps: 1 | 2 | 3; last?: "ten" | "chi" | "jin" };
  /** One more hit on everyone around while a status is up, such as Hollow Nozuchi in Doton. A combo skill has to be in combo. */
  alsoHits?: { during: string; name: string; potency: number };
  /** Always a critical direct hit: always, or only while a status is up. */
  sureHit?: true | { during: string };
  /** Always a critical hit, but not a direct one. */
  sureCrit?: boolean;
  /**
   * Uses up everything in these gauges, such as Sen. `count`: exactly this many of them must be full. Missing = at least one.
   * `gives`: what each full one turns into.
   */
  uses?: { name: string; gauges: string[]; count?: number; gives?: { gauge: string; each: number } };
  /** Pays out again and again until your next action, such as Meditate. */
  channel?: { everyMs: number; count: number; gauges: Record<string, number> };
  /**
   * A Monk skill that belongs to a form. `must`: can't be used outside it. Missing = it only loses its bonus.
   * `next`: the form it leaves you in. `chakra`: what it opens during Perfect Balance. `sureCrit`: always a critical hit in the form.
   */
  form?: { in: string; must?: boolean; next: string; chakra: string; sureCrit?: boolean };
  /** One of this gauge makes it stronger, and is used up. */
  fury?: { gauge: string; potency: number };
  /** Uses all of this gauge, and gets this much potency for each. */
  perGauge?: { gauge: string; potency: number };
  /** Needs three Beast Chakra: of this many kinds, or any kinds if both Nadi are open. */
  blitz?: 1 | 2 | 3 | "nadi";
  /** Only works while these are all empty. */
  needsEmpty?: { name: string; gauges: string[] };
  /** Only works with less than this. */
  onlyBelow?: { gauge: string; amount: number };
  /** Its critical hits don't fill the gauge that critical hits fill, such as Six-sided Star. */
  noCritGauge?: boolean;
  /** The skill that must come right before this one. Out of order is refused. */
  combo?: string;
  /** Other skills it can follow instead, such as Raiden Thrust in place of True Thrust. */
  comboAlso?: string[];
  /** Does more from here. Always counted as hit, so `potency` already includes it. */
  positional?: "flank" | "rear";
  comboTrack?: string;
  preservesCombo: boolean;
  costs: { type: "gauge"; gauge: string; amount: number; freeWith?: string }[];
  requires: { type: "status"; status: string }[];
  /** Needs one of these, and uses a stack of it. */
  requiresAny?: string[];
  blockedBy?: string[];
  /** Set when the game allows it during `blockedBy` but it is never worth doing. Says what it costs. */
  neverWorth?: string;
  /** Can't be used before the pull, such as Infuriate. */
  needsCombat?: boolean;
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
  raceBonus: number | "yours";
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
  /** Raises your main stat by a share of itself, up to a limit. Potions. */
  mainStat?: { name: string; percent: number; max: number };
  /** On the boss, not you. Keeps counting down while the boss is away, and is removed when the phase changes. */
  debuff?: boolean;
  /** Gives it a bar on the timeline. Required with damageMultiplier, mainStat, debuff or readyFor, or if a skill needs it. Must differ from the job's other colours. */
  color?: string;
  /** What the game calls it, if several share a name. */
  gameName?: string;
  /** Makes casts, recasts and auto-attacks this many percent shorter. */
  haste?: number;
  /** The same, for auto-attacks only. */
  autoHaste?: number;
  /** What the rest of a full party gives you while it's up, on average. Only counted with the party stat bonus on. */
  partyGauge?: { gauge: string; chance: string; triesPerSecond: number };
  /** Combo skills work without the ones before them. Each combo weaponskill spends a stack. */
  freeCombos?: boolean;
  /** From the game's Status table. For buffs with stacks, the full-stack one: the table's number + stacks - 1. */
  iconId?: number;
  /** Skills this makes ready to use, such as Dark Arts for Edge. Shown as a bright "Ready" label. */
  readyFor?: string[];
  /** No bar, because it's nearly always up, such as Enhanced Gibbet. */
  quiet?: boolean;
  /** Up from the start of the fight, such as Soulsow. */
  startsUp?: boolean;
  /** Any GCD that doesn't need this one takes it away, such as Soul Reaver. */
  endsOnOtherGcds?: boolean;
  /** Can't be up at the same time. Gaining this one takes the other away. */
  excludes?: string | string[];
  /** Goes when this one does, however that happens. */
  endsWith?: string;
  /**
   * A debuff that is on one enemy at a time, such as Death's Design. "main" is on the enemy you're
   * hitting, and `others` names the status for the rest. It only helps hits on enemies that have it.
   */
  on?: "main" | "others";
  others?: string;
  maxStacks?: number;
  /** Lost when any weaponskill is used, such as Ready to Rip. */
  endsOnWeaponskill?: boolean | "melee";
  /** Added to critical hit rate, such as 0.1 for Battle Litany. Only its effect on you is counted. */
  critRate?: number;
  /** The next weaponskill is a guaranteed critical hit, which uses this up. Doesn't affect damage over time. */
  nextWeaponskillCrits?: boolean;
  /** Raises a gauge's limit while it's up. Anything above the normal limit is lost when it ends. */
  raisesMax?: Record<string, number>;
  /** Pays out when a GCD lands. `pet`: your shadow also attacks. `except`: skills that don't count. */
  onHit?: { categories: string[]; consumeStacks: number; gauges: Record<string, number>; pet?: { name: string; potency: number; aoe: number }; except?: string[] };
  /** No auto-attacks while it's up, such as Ten Chi Jin. */
  stopsAutos?: boolean;
}

export interface GaugeDef {
  id: string;
  max: number;
  /** The most it can ever be, if a buff raises its limit. For drawing. */
  highest?: number;
  color?: string;
  /** false = left out of the graph. */
  graph?: boolean;
  /** For tight spaces. */
  short?: string;
  start: number;
  passiveRegen?: { amount: number; everyMs: number } | null;
}

export interface JobData {
  /** The game's job icon: 62100 plus the job's number. */
  iconId: number;
  schemaVersion: number;
  job: string;
  name: string;
  /** Jobs with the same armour, such as fending. */
  gearClass: string;
  /** What FF Logs calls it. */
  logName: string;
  patch: string;
  mode: "reborn" | "evolved";
  validForLevels: [number, number];
  comboTimeoutMs: number;
  /** Ninja. `free`: the next ninjutsu costs no charge. `chain`: three ninjutsu in a row, with one, two, then three mudra, and nothing else in between. */
  ninjutsu?: { free: string; chain: string };
  /** Always on, from traits: GCDs, casts and auto-attacks are this many percent shorter. */
  haste?: number;
  /** A critical hit from a weaponskill gives one of this. Counted as an average, so it isn't a whole number. */
  critGauge?: { gauge: string; chance: string };
  /** What happens by chance, for the Luck menu. `percent`: how often, from the game's text. Missing = your critical hit rate. `on`: how a skill's own choice reads. */
  chances?: { id: string; name: string; percent?: number; on?: string }[];
  /** Monk. `any` counts as every form, `balance` too, and opens `chakra`, which close when `timer` ends. */
  forms?: { all: string[]; any: string; balance: string; durationMs: number; chakra: string[]; timer: string; timerMs: number; nadi: string[] };
  defaults: { animationLockMs: number; applicationDelayMs: number };
  autoAttack: { potency: number };
  stats: { mainStatModifier: number; attackPowerModifier: number; pet?: PetStats };
  gauges: GaugeDef[];
  statuses: StatusDef[];
  actions: ActionDef[];
}
