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
  /** Times when nobody can act and the time left on your buffs stands still, such as TEA's Temporal Stasis. */
  freezes: z.array(z.object({ name, startMs: ms, endMs: ms })).max(20).optional(),
  /** From a log: everyone's limit breaks, without names. `amount`: damage, if it did any. */
  limitBreaks: z.array(z.object({ name, job: z.string().max(30).nullable(), startMs: ms, endMs: ms, amount: z.number().min(0).max(1e10).nullable() })).max(50).optional(),
  /** From a log: what FF Logs calls each job whose pull was saved with it. */
  logJobs: z.array(z.string().max(30)).max(30).optional(),
  /** From a log: where it is on FF Logs. Missing in logs imported before 2 January 2027. */
  logLink: z.string().regex(/^https:\/\/www\.fflogs\.com\/reports\/[A-Za-z0-9]{10,40}\?fight=\d{1,6}$/).optional(),
});
export type Fight = z.infer<typeof FightSchema>;

const logName = z.string().max(120), logTime = z.number().int().min(-60_000).max(7_200_000);
/** What's kept of each job's pull in an imported log, so it can be loaded as any of them. Has the same ID as its fight. */
export const PullsSchema = z.object({
  id,
  jobs: z.array(z.object({
    job: z.string().max(30),
    casts: z.array(z.object({ t: logTime, gameId: z.number(), name: logName })).max(20_000),
    castStarts: z.array(z.object({ t: logTime, name: logName })).max(20_000),
    hits: z.array(z.object({ t: logTime, name: logName, amount: z.number(), crit: z.boolean().optional(), tick: z.boolean().optional(), pet: z.boolean().optional() })).max(50_000),
    buffs: z.array(z.object({ t: logTime, type: z.string().max(30), name: logName, on: z.string().max(20) })).max(50_000),
    limitBreaks: z.array(z.object({ t: logTime, gameId: z.number(), amount: z.number(), landedMs: logTime })).max(50).optional(),
    partyBuffs: z.array(z.object({ buff: z.string().max(40), t: logTime, lastsMs: z.number().int().min(0).max(600_000).optional(), strength: z.number().int().min(0).max(9).optional() })).max(400).optional(),
  })).max(30),
});
export type Pulls = z.infer<typeof PullsSchema>;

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

/** How long after the press The Blackest Night's shield breaks, unless a step says otherwise. */
export const SHIELD_BREAK_MS = 4000;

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
  /** How long after the press the shield breaks, which is when it pays out. SHIELD_BREAK_MS if not set. */
  shieldBreakMs: z.number().int().min(0).max(7500).optional(),
  /** May start a new combo in the middle of another. Default false, so combos aren't broken by accident. */
  breaksCombo: z.boolean().optional(),
  /** Used on the second enemy instead of the main one, to put a debuff such as Death's Design on it. Ignored while only one can be hurt. */
  otherEnemy: z.boolean().optional(),
  /** Decides a chance on this skill: it happens or it doesn't. Missing = the average. */
  proc: z.boolean().optional(),
  /** Decides a song's Repertoire chances one by one: 1 = yes, 0 = no, - = the average. */
  /** From a log: it was instant there, whatever PPDP thinks. */
  instant: z.boolean().optional(),
  /** From a log: the damage a limit break really did, and when it landed after the press. */
  dealt: z.object({ amount: z.number().min(0).max(1e10), afterMs: z.number().int().min(0).max(30_000) }).optional(),
  rolls: z.string().regex(/^[01-]{0,20}$/).optional(),
});
export type Step = z.infer<typeof StepSchema>;

/** Most party buffs a row can have. A long fight has about 150. */
export const MAX_PARTY = 400;
/** One use of another player's buff. `buff`: its id in data/party-buffs.json. */
export const PartyUseSchema = z.object({
  id: z.string().max(64), buff: z.string().max(40), atMs: ms,
  /** Which of the buff's strengths, such as how many Coda Radiant Finale had. Missing = the usual one for that use. */
  strength: z.number().int().min(0).max(9).optional(),
  /** From a log: how long it really stayed, such as until you died. Missing = as long as it should. */
  lastsMs: z.number().int().min(0).max(600_000).optional(),
});
export type PartyUse = z.infer<typeof PartyUseSchema>;

export const RowSchema = z.object({
  id: z.string().max(64),
  label: z.string().max(60),
  /** null = follow the plan's gear set. */
  gearSetId: z.string().max(64).nullable(),
  prepullMs: z.number().int().min(0).max(30_000),
  steps: z.array(StepSchema).max(3000),
  /** A real pull from a log. Its skills stay where they happened, and can't be edited. */
  log: z.boolean().optional(),
  /** Buffs from the rest of the party. Only used while party buffs are turned on. */
  party: z.array(PartyUseSchema).max(MAX_PARTY).optional(),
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
      /** Only while one of these is up, such as Esprit during Standard Finish. */
      whileAny?: string[];
      /** Doesn't always happen. Which of the job's chances it is. */
      chance?: string;
    }
  | {
      type: "grantStatus"; status: string; durationMs?: number; extendToMaxMs?: number; stacks?: number; ifShieldBreaks?: boolean;
      /** Only makes a buff you already have longer. */
      onlyExtends?: boolean;
      /**
       * Buffs help from the press, but their time only starts when the skill lands, so they last that
       * much longer. fromPress: this one doesn't, or its time was measured from the press.
       */
      fromPress?: boolean;
      /** The same for a debuff that helps from the press, such as Kunai's Bane. */
      fromLanding?: boolean;
      /** Adds stacks to the ones you have. A full stack turns into another status. */
      addsStacks?: { max: number; becomes: string; durationMs: number };
      /** Adds one stack to the ones you have, up to this many, and starts the time again. */
      stacksTo?: number;
      /** Only while this one is up. Checked when pressed. */
      during?: string;
      /** Can't outlast this one, such as Starcross Ready and Life of the Dragon. */
      endsWith?: string;
      /** Doesn't always happen, such as Silken Symmetry. */
      chance?: string;
      /** Certain instead, if this is what made the spell instant, such as Acceleration. */
      sureWith?: string;
      /** Certain instead, while the first of these gauges is lower than the second. */
      sureIfLower?: [string, string];
      /** As many stacks as different gauges were used up, such as Coda for Radiant Finale. */
      perUsed?: boolean;
      /** Only if at least this much of the cost was spent, such as Blast Arrow Ready. */
      ifSpent?: number;
    }
  /** Repertoire for the song you're singing, every time. */
  | { type: "repertoire" }
  | { type: "consumeStatus"; status: string; stacks: number }
  /** Takes time off another cooldown. `during`: only while this is up. */
  | { type: "reduceCooldown"; action: string; ms: number; during?: string }
) & {
  /** "press": when the skill goes off, which for a cast is when it locks in. "impact": when its hit lands. Gauges always use "press". */
  at: "press" | "impact";
};

/** A stronger version of a skill while a buff is up. The first one that fits is used, and a stack of the buff is spent. */
export interface Variant { status: string; potency: number; instant?: boolean; /** Its GCD is this long instead. */ recastMs?: number; /** For damage over time. */ tick?: number }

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
  /** Always takes this long: speed and haste only change its recast, such as iaijutsu. */
  castFixed?: boolean;
  /** Physical damage from a job whose buffs only help magic, such as Fleche. */
  physical?: boolean;
  /** Needs no cast time outside combat, such as motifs. */
  instantOutOfCombat?: boolean;
  /** Only works with exactly this much of a gauge, which `after` leaves you with, such as Wing Motif after Pom Muse. */
  onlyAt?: { gauge: string; amount: number | number[]; after: string | string[] };
  /** Black Mage. A fire or ice spell, which Astral Fire and Umbral Ice make stronger or weaker, and cheaper or dearer. */
  aspect?: "fire" | "ice";
  /** Only works in Astral Fire, in Umbral Ice, or in either. */
  needsAspect?: "fire" | "ice" | "any";
  /** Puts you in Astral Fire or Umbral Ice with this many stacks. "other" swaps to the one you're not in, "more" adds one. */
  shifts?: { to: "fire" | "ice" | "other"; stacks: number | "more" };
  /** Black Mage's MP, before Astral Fire and Umbral Ice change it. "all": everything, at least 800. */
  mpCost?: number | "all";
  /** Uses all Umbral Hearts to only cost 66% of your MP, such as Flare. */
  heartsSaveMp?: boolean;
  /** Gives the MP an ice spell would, such as Umbral Soul. */
  restoresMp?: boolean;
  /** An instant spell that leaves Dualcast and the like alone, such as Grand Impact. */
  keepsInstant?: boolean;
  /** Turns into another skill once this gauge is high enough, such as Verthunder III with 3 Mana Stacks. */
  becomes?: { action: string; gauge: string; amount: number };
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
  /** Hits this many times instead when this status is what made it usable, such as Refulgent Arrow with Barrage. */
  hitsWith?: { status: string; hits: number };
  /** Potency depends on how much of the cost was spent: in proportion to it, or one from this list for 1, 2, 3. */
  growsWithCost?: true | number[];
  /** Potency depends on how many stacks the status it needs has, such as Radiant Encore. */
  potencyByStacks?: { status: string; potencies: number[] };
  /** Starts these skills' damage over time again, if it's still on. */
  refreshes?: string[];
  /** Your shadow or pet does the damage, not you. */
  petHit?: boolean;
  /** When a summon starts its attack, after the press. It uses the buffs from then. applicationDelayMs is still from the press to the damage. */
  actsAfterMs?: number;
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
  /** Doesn't use up a buff that makes the next weaponskill a critical direct hit, such as Full Metal Field and Reassemble. */
  skipsSure?: boolean;
  /**
   * Counts your weaponskills that land while `status` is on the boss, then does `potency` for each, up to `max`.
   * It can't be a critical or direct hit, and uses the buffs from when it went on.
   */
  countsHits?: { status: string; potency: number; max: number; durationMs: number };
  /** Sets off a countsHits skill early, such as Detonator. */
  setsOff?: string;
  /** Makes the pet use its last actions now, from `summon.finish` on, and leave. `delayMs`: until the first of them. */
  finishesPet?: { action: string; delayMs: number };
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
  form?: { in: string; must?: boolean; next: string; chakra: string; sureCrit?: boolean; /** Does this much more in the form. */ potency?: number };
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
  /** Buffs that make the game outline this skill. Combos, forms and Sen aren't listed, because PPDP works those out. */
  litBy?: string[];
  /** Outlined when exactly this much of a gauge or this many stacks are left, such as Communio on the last Lemure Shroud. */
  litAt?: { gauge?: string; status?: string; amount: number };
  costs: { type: "gauge"; gauge: string; amount: number; freeWith?: string; /** Uses up everything you have. The amount is the least it needs. */ all?: boolean }[];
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
  ticks?: { potency: number; immediate: boolean; count: number; intervalMs: number; /** Your next action ends it, such as Flamethrower. */ channel?: boolean; /** Skills with the same family replace each other's, such as Thunder spells. */ family?: string };
  panel: "main" | "ogcd" | "situational";
  /**
   * A limit break. After its cast, animationLockMs is how long nothing else works. Its damage comes from the whole
   * party's weapons, so it has no potency and isn't in your DPS. `times`: how much more than `than` it does.
   */
  limitBreak?: { level: number; times?: number; than?: string; mitigation?: number; durationMs?: number };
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
  /** It only gets this much of the main stat. */
  mainStatScale?: number;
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
  /** Fixed times after the press for each action, instead of one after another. An action with nothing to hit is lost. */
  atMs?: number[];
  /** Potencies are for the least of this gauge the skill needs, and grow with what was spent. */
  grows?: string;
  /** The first of the actions it ends with, which can be set off early. */
  finish?: number;
  /** The pet's own versions, so game IDs differ from the player's. A potency of 0 does no damage. */
  actions: { name: string; gameId: number; iconId: number; potency: number; aoe?: boolean; falloff?: number; /** From the attack to its damage. */ delayMs?: number }[];
}

export interface StatusDef {
  id: string;
  damageMultiplier?: number;
  /** The same, but it depends on the stacks it was given, such as Radiant Finale. */
  multiplierByStacks?: number[];
  /** Nothing but these skills and items works while it's up, such as dancing. */
  onlyAllows?: string[];
  /** Only helps magic damage, such as Embolden. */
  magicOnly?: boolean;
  /** The next spell with a cast time needs none, which uses this up: any spell, or one of these. If several are up, the first in the job's list goes. */
  makesInstant?: true | string[];
  /** Raises your main stat by a share of itself, up to a limit. Potions. */
  mainStat?: { name: string; percent: number; max: number };
  /** On the boss, not you. Keeps counting down while the boss is away, and is removed when the phase changes. */
  debuff?: boolean;
  /** An area on the ground, such as Salted Earth. It stays when the phase changes. */
  ground?: boolean;
  /** Gives it a bar on the timeline. Required with damageMultiplier, mainStat, debuff or readyFor, or if a skill needs it. Must differ from the job's other colours. */
  color?: string;
  /** What the game calls it, if several share a name. */
  gameName?: string;
  /** Makes casts, recasts and auto-attacks this many percent shorter. */
  haste?: number;
  /** Makes only these skills faster, one stack each. The last stack turns into another status, such as Hyperphantasia and Rainbow Bright. */
  speeds?: { actions: string[]; percent: number; then?: { status: string; durationMs: number } };
  /** The same, for auto-attacks only. */
  autoHaste?: number;
  /** What the rest of a full party gives you while it's up, on average. Only counted with the party stat bonus on. */
  partyGauge?: { gauge: string; chance: string; triesPerSecond: number; /** Each time. Missing = 1. */ amount?: number };
  /** Combo skills work without the ones before them. Each combo weaponskill spends a stack. */
  freeCombos?: boolean;
  /** From the game's Status table. For buffs with stacks, the full-stack one: the table's number + stacks - 1. */
  iconId?: number;
  /** Skills this makes ready to use, such as Dark Arts for Edge. Shown as a bright "Ready" label. */
  readyFor?: string[];
  /** No bar, because it's nearly always up, such as Enhanced Gibbet. */
  quiet?: boolean;
  /** Using one of these ends it, such as Ifrit's Favor and the next summon. */
  endsOn?: string[];
  /** Only now and then, so it doesn't count for the GCD shown with your gear, such as Ley Lines. */
  brief?: boolean;
  /** Getting it while you still have it wastes one, such as Titan's Favor. */
  wasted?: boolean;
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
  /** The same for direct hit rate, such as 0.2 for Battle Voice. */
  directRate?: number;
  /** The next weaponskill is a guaranteed critical direct hit, which uses this up, such as Reassemble. */
  nextWeaponskillSure?: boolean;
  /** Single-target weaponskills get this much more potency while it's up, such as Overheated. */
  addsPotency?: number;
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
  /** Only counts something in the background, such as which demi-summon is next, so it isn't shown with the others. */
  hidden?: boolean;
  /** For tight spaces. */
  short?: string;
  start: number;
  /** `starts`: only from when you first enter Astral Fire or Umbral Ice, such as Polyglot. `notDuring`: stops while this is up. */
  passiveRegen?: { amount: number; everyMs: number; starts?: boolean; notDuring?: string } | null;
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
  /** Missing = 100. Set by src/levels.ts, which makes a job for a fight that syncs you down. */
  level?: number;
  comboTimeoutMs: number;
  /** Ninja. `free`: the next ninjutsu costs no charge. `chain`: three ninjutsu in a row, with one, two, then three mudra, and nothing else in between. */
  ninjutsu?: { free: string; chain: string };
  /** Red Mage. Any spell you actually cast gives this. A GCD that no buff makes instant takes it away, and so does a potion, unless it has keepsInstant. If another buff makes a spell instant first, such as Acceleration, this stays. */
  dualcast?: { status: string; durationMs: number };
  /** Red Mage. With one of these more than `over` behind the other, it only fills half as fast, rounded down. */
  balance?: { gauges: [string, string]; over: number };
  /**
   * Black Mage's Astral Fire and Umbral Ice. `own`: what fire spells do in Astral Fire, by stacks. `other`: spells in the opposite one.
   * `restores`: MP from an ice spell in Umbral Ice, by the stacks you had when you cast it.
   */
  aspects?: { fire: string; ice: string; mp: string; hearts: string; soul?: string; thunder: string; paradox?: string; own: number[]; other: number[]; restores: number[] };
  /** Any spell that doesn't use this gauge empties it, such as Mana Stacks. Counts as breaking a combo. */
  emptiedBySpells?: string;
  /** Always on, from traits: GCDs, casts and auto-attacks are this many percent shorter. */
  haste?: number;
  /** A critical hit from a weaponskill gives one of this. Counted as an average, so it isn't a whole number. */
  critGauge?: { gauge: string; chance: string; /** How many of the critical hits do. Missing = all of them. */ percent?: number };
  /** What happens by chance, for the Luck menu. `percent`: how often, from the game's text. Missing = your critical hit rate. `on`: how a skill's own choice reads. */
  chances?: { id: string; name: string; percent?: number; on?: string }[];
  /** Monk. `any` counts as every form, `balance` too, and opens `chakra`, which close when `timer` ends. */
  /**
   * Bard. Every `everyMs` a song has a chance of Repertoire, which also fills `voice`. `each`: what it does in that song: stacks up to `max`,
   * `haste` percent for each stack, or time off a cooldown. Singing after the one with haste gives `muse`, by its stacks, even up to `keepsMs` after it ends.
   */
  songs?: {
    gauge: string; chance: string; everyMs: number; count: number; durationMs: number; voice?: { gauge: string; amount: number };
    each: Record<string, { max?: number; haste?: number; cuts?: { action: string; ms: number } }>;
    muse?: { status: string; haste: number[]; durationMs: number; keepsMs: number };
  };
  forms?: { all: string[]; any: string; balance: string; durationMs: number; chakra: string[]; timer: string; timerMs: number; nadi: string[] };
  defaults: { animationLockMs: number; applicationDelayMs: number };
  /** 0 = left out, because it's next to nothing. */
  /** strengthModifier: for casters, whose auto-attacks use Strength. Strength at a level is this share of the base. */
  autoAttack: { potency: number; strengthModifier?: number };
  stats: { mainStatModifier: number; attackPowerModifier: number; /** Casters and healers, whose damage is rounded in another order. */ magic?: boolean; pet?: PetStats; /** From a trait: everything except auto-attacks does this many times the damage. */ traitMultiplier?: number };
  gauges: GaugeDef[];
  statuses: StatusDef[];
  actions: ActionDef[];
}
