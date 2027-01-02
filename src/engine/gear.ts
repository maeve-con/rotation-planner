// Turns a list of items, materia and food into the stats the damage formulas need.
// The numbers come from the game's own tables (data/gear/library-*.json, written by
// `npm run build-gear`). How the stats add up is in docs/game-formulas.md.
import { fl, levelOf } from "./damage";
import type { Build, BuildItem, GearSet, JobData } from "./types";

export const SLOTS = ["weapon", "offhand", "head", "body", "hands", "legs", "feet", "ears", "neck", "wrists", "ringLeft", "ringRight"] as const;
export type Slot = (typeof SLOTS)[number];
export const SUBSTATS = ["crit", "determination", "directHit", "skillSpeed", "tenacity"] as const;
export type Substat = (typeof SUBSTATS)[number];
type Stats = GearSet["stats"];

/** large: the most one stat can have. With `small`, two stats get that and a third gets the small value. With `total`, points are spread freely. */
export interface RelicRule { stats: Substat[]; large: number; small?: number; total?: number }
export interface GearItem {
  id: number; iconId: number; name: string; ilvl: number;
  /** Both ring slots use "ring". */
  slot: string;
  stats: Partial<Stats>;
  /** The most of one substat this item can have. Materia past it is wasted. */
  cap: number;
  /** Missing = every job of the class. */
  jobs?: string[];
  /** Materia slots that always work. */
  sockets: number;
  /** Crafted gear: up to 5 materia. */
  overmeld?: boolean;
  /** Only one can be worn, which matters for rings. */
  unique?: boolean;
  /** Paladin's sword, which leaves room for a shield. */
  oneHanded?: boolean;
  /** Relic weapons: the player picks from these stats. */
  relic?: RelicRule;
  weaponDamage?: number; delayMs?: number;
}
export interface Materia { id: number; name: string; stat: Substat; value: number; /** Doesn't fit in the later overmeld slots. */ big: boolean; /** The item levels this grade is the best for. Missing = any. */ from?: number; to?: number }
/** Best first inside each item level. With the same damage, more materia slots win. */
export const bestFirst = <T extends { ilvl: number; name: string }>(list: T[], damage: (x: T) => number, sockets: (x: T) => number = () => 0, anyLevel = false): T[] =>
  list.map((x) => ({ x, d: damage(x), n: sockets(x) })).sort((a, b) => (anyLevel ? 0 : b.x.ilvl - a.x.ilvl) || b.d - a.d || b.n - a.n || a.x.name.localeCompare(b.x.name)).map((r) => r.x);

/** Gear below this is only in the library for the fights it was current in. */
export const CURRENT_FROM = 730;
/** Is it worth offering here? Older gear only is in a fight that syncs to its item level, where it keeps its materia. Older relics are in every fight that lowers them. */
export const isOffered = (x: GearItem, syncTo?: number) => x.ilvl >= CURRENT_FROM || (syncTo !== undefined && syncTo < CURRENT_FROM && (x.relic ? x.ilvl > syncTo : x.ilvl <= syncTo && x.ilvl >= syncTo - 25));

/** effect is the game's number for what the food does. Etro uses it instead of the item number. */
export interface Food { id: number; iconId: number; effect: number; name: string; ilvl: number; bonus: { stat: Substat; percent: number; max: number }[] }
/** The most an item can give when it's synced down. caps: per slot, [main stat, any substat]. */
export interface SyncCaps { weaponDamage: number; caps: Record<string, number[]> }
/** One job's part of a gear class. */
export interface GearLibrary { job: string; gearClass: string; level: number; /** For each item level a fight can sync to. */ sync: Record<string, SyncCaps>; items: GearItem[]; materia: Materia[]; food: Food[] }

export type MainStat = "strength" | "dexterity" | "intelligence" | "mind";
/** By armour, because every job that shares it shares a main stat. */
export const MAIN_STAT: Record<string, MainStat> = {
  fending: "strength", maiming: "strength", striking: "strength", scouting: "dexterity", aiming: "dexterity", casting: "intelligence", healing: "mind",
};
/** What each clan adds to each main stat. The same at every level. */
export const CLANS: [name: string, bonus: Record<MainStat, number>][] = [
  ["Midlander", { strength: 2, dexterity: -1, intelligence: 3, mind: -1 }],
  ["Highlander", { strength: 3, dexterity: 0, intelligence: -2, mind: 0 }],
  ["Wildwood", { strength: 0, dexterity: 3, intelligence: 2, mind: -1 }],
  ["Duskwight", { strength: 0, dexterity: 0, intelligence: 3, mind: 1 }],
  ["Plainsfolk", { strength: -1, dexterity: 3, intelligence: 2, mind: 0 }],
  ["Dunesfolk", { strength: -1, dexterity: 1, intelligence: 2, mind: 3 }],
  ["Seeker of the Sun", { strength: 2, dexterity: 3, intelligence: -1, mind: -1 }],
  ["Keeper of the Moon", { strength: -1, dexterity: 2, intelligence: 1, mind: 3 }],
  ["Sea Wolf", { strength: 2, dexterity: -1, intelligence: -2, mind: 1 }],
  ["Hellsguard", { strength: 0, dexterity: -2, intelligence: 0, mind: 2 }],
  ["Raen", { strength: -1, dexterity: 2, intelligence: 0, mind: 3 }],
  ["Xaela", { strength: 3, dexterity: 0, intelligence: 0, mind: -2 }],
  ["Helions", { strength: 3, dexterity: -3, intelligence: -3, mind: 3 }],
  ["The Lost", { strength: 3, dexterity: -3, intelligence: -3, mind: 3 }],
  ["Rava", { strength: 0, dexterity: 3, intelligence: 1, mind: 1 }],
  ["Veena", { strength: -1, dexterity: 0, intelligence: 3, mind: 2 }],
];
/** Other sites write a few of them differently. */
export const clanName = (n: string | undefined) => CLANS.find(([c]) => n && c.replace(/s$|s(?= of)/, "").toLowerCase() === n.replace(/s$|s(?= of)/, "").toLowerCase())?.[0];
export const clanBonus = (clan: string, job: { gearClass: string }) => CLANS.find(([n]) => n === clan)?.[1][MAIN_STAT[job.gearClass]!] ?? 0;

export const usesTenacity = (lib: GearLibrary) => lib.materia.some((m) => m.stat === "tenacity");
/** Only Paladin has an off-hand. */
export const slotsOf = (lib: GearLibrary) => SLOTS.filter((s) => s !== "offhand" || lib.items.some((x) => x.slot === s));
export const fits = (item: GearItem, slot: Slot) => item.slot === (slot.startsWith("ring") ? "ring" : slot);
export const socketsOf = (item: GearItem) => (item.overmeld ? 5 : item.sockets);
/** The big materia only fits in the normal slots and the first overmeld slot. */
export const allowed = (item: GearItem, socket: number, m: Materia) => socket < socketsOf(item) && item.ilvl >= (m.from ?? 0) && item.ilvl <= (m.to ?? Infinity) && (!m.big || socket <= item.sockets - (item.overmeld ? 0 : 1));

export interface ItemTotals { item: GearItem; stats: Partial<Stats>; /** Stat points lost to the item's limit. */ wasted: number; /** Set when its item level is lowered. Materia then does nothing. */ synced?: SyncCaps }
/** `syncTo`: the fight's item level. Gear above it loses its materia, and every stat is cut to a limit. */
export function itemTotals(lib: GearLibrary, b: BuildItem, syncTo?: number): ItemTotals | null {
  const item = lib.items.find((x) => x.id === b.id);
  if (!item) return null;
  const stats: Partial<Stats> = { ...item.stats };
  let wasted = 0;
  if (item.relic) for (const s of item.relic.stats) stats[s] = Math.min(item.cap, b.relic?.[s] ?? 0);
  const synced = syncTo !== undefined && item.ilvl > syncTo ? lib.sync[syncTo] : undefined;
  if (synced) {
    const [main, sub] = synced.caps[item.oneHanded ? "oneHanded" : item.slot]!;
    for (const [k, v] of Object.entries(stats) as [keyof Stats, number][]) stats[k] = Math.min(v, k === "main" ? main! : sub!);
    return { item, stats, wasted: 0, synced };
  }
  b.materia.slice(0, socketsOf(item)).forEach((id) => {
    const m = lib.materia.find((x) => x.id === id);
    if (!m) return;
    const have = stats[m.stat] ?? 0, room = Math.max(0, item.cap - have), added = Math.min(room, m.value);
    stats[m.stat] = have + added;
    wasted += m.value - added;
  });
  return { item, stats, wasted };
}

export type RelicStats = NonNullable<BuildItem["relic"]>;
/** Casters and healers have spell speed. It's saved as skillSpeed too, because no job uses both. */
export const statNames = (gearClass: string): Record<Substat, string> => ({ crit: "Critical hit", determination: "Determination", directHit: "Direct hit", skillSpeed: gearClass === "casting" || gearClass === "healing" ? "Spell speed" : "Skill speed", tenacity: "Tenacity" });
/** Points that are left to spend on a relic that lets you spread them. */
export const pointsLeft = (rule: RelicRule, now: RelicStats) => (rule.total ?? 0) - rule.stats.reduce((n, s) => n + (now[s] ?? 0), 0);
/** Sets one stat of a relic with points to spend, as close as the game allows. */
export const spend = (rule: RelicRule, now: RelicStats, stat: Substat, value: number): RelicStats =>
  ({ ...now, [stat]: Math.max(0, Math.min(Math.round(value) || 0, rule.large, (now[stat] ?? 0) + Math.max(0, pointsLeft(rule, now)))) });
/** The right arrow on a relic's stat. Fills it, or goes to the small value once two others are full. Returns why it can't if it can't. */
export function raiseRelic(rule: RelicRule, now: RelicStats, stat: Substat, NAMES = statNames("")): RelicStats | string {
  const others = rule.stats.filter((s) => s !== stat && now[s]), full = others.filter((s) => now[s] === rule.large);
  if (now[stat] === rule.large) return `${NAMES[stat]} is already at its highest`;
  if (others.length >= 3) return "Only 3 stats can be used at once. Set one to 0 first";
  if (full.length < 2) return { ...now, [stat]: rule.large };
  if (now[stat] === rule.small) return `${NAMES[full[0]!]} and ${NAMES[full[1]!].toLowerCase()} are already full. Set one to 0 to fill ${NAMES[stat].toLowerCase()}`;
  return { ...now, [stat]: rule.small! };
}
/** Stats for a relic you're switching to, in the order the old weapon had the most of them. `most`: the limit in this fight, since points past it do nothing. */
export function startRelic(rule: RelicRule, old: Partial<Stats>, most = Infinity): RelicStats {
  const order = rule.stats.filter((s) => old[s]).sort((a, b) => old[b]! - old[a]!);
  // A normal weapon has two. Speed changes the GCD, so that's left for you to add.
  const third = rule.stats.find((s) => s !== "skillSpeed" && !order.includes(s));
  if (order.length === 2 && third) order.push(third);
  if (!rule.total) return Object.fromEntries(order.slice(0, 3).map((s, i) => [s, i < 2 ? rule.large : rule.small!]));
  return order.reduce<RelicStats>((now, s) => spend(rule, now, s, most), {});
}
/** Leaves only what the game allows. */
export function cleanRelic(rule: RelicRule, from: RelicStats): RelicStats {
  if (rule.total) return Object.fromEntries(Object.entries(rule.stats.reduce<RelicStats>((now, s) => (from[s] ? spend(rule, now, s, from[s]!) : now), {})).filter(([, v]) => v));
  const of = (v: number, most: number) => rule.stats.filter((s) => from[s] === v).slice(0, most).map((s) => [s, v]);
  return Object.fromEntries([...of(rule.large, 2), ...of(rule.small!, 1)]);
}

export interface GearTotals {
  stats: Stats; weaponDamage: number; weaponDelayMs: number; racialBonus: number;
  /** Average item level. A weapon without an off-hand counts twice. */
  ilvl: number; wasted: number; empty: Slot[];
}
export function gearTotals(lib: GearLibrary, job: JobData, build: Build, syncTo?: number): GearTotals {
  const racialBonus = clanBonus(build.clan, job), lv = levelOf(job);
  const stats: Stats = { main: fl((lv.main * job.stats.mainStatModifier) / 100) + racialBonus, crit: lv.sub, determination: lv.main, directHit: lv.sub, skillSpeed: lv.sub, tenacity: lv.sub };
  let weaponDamage = 0, weaponDelayMs = 3000, levels = 0, wasted = 0;
  const empty: Slot[] = [];
  const slots = slotsOf(lib), twoHanded = !slots.includes("offhand");
  for (const slot of slots) {
    const worn = build.items[slot], t = worn && itemTotals(lib, worn, syncTo);
    if (!t) { empty.push(slot); continue; }
    for (const [k, v] of Object.entries(t.stats) as [keyof Stats, number][]) stats[k] += v;
    levels += (t.synced ? syncTo! : t.item.ilvl) * (slot === "weapon" && twoHanded ? 2 : 1);
    wasted += t.wasted;
    if (t.item.weaponDamage) { weaponDamage = Math.min(t.item.weaponDamage, t.synced?.weaponDamage ?? Infinity); weaponDelayMs = t.item.delayMs ?? 3000; }
  }
  const food = lib.food.find((f) => f.id === build.food);
  // Each bonus is a share of the stat before food, up to a limit.
  if (food) for (const b of food.bonus) stats[b.stat] += Math.min(b.max, fl((stats[b.stat] * b.percent) / 100));
  return { stats, weaponDamage, weaponDelayMs, racialBonus, ilvl: Math.floor(levels / 12), wasted, empty };
}

/** Works out a set's stats again from its items. Sets typed in by hand have no items and stay as they are. */
export function withTotals(lib: GearLibrary, job: JobData, set: GearSet, build: Build, syncTo?: number): GearSet {
  const { stats, weaponDamage, weaponDelayMs, racialBonus } = gearTotals(lib, job, build, syncTo);
  return { ...set, build, stats, weaponDamage, weaponDelayMs, racialBonus };
}

/** The set as it is inside a fight. Sets typed in by hand have no items, so they can't be synced. */
export const syncedSet = (lib: GearLibrary, job: JobData, set: GearSet, syncTo?: number): GearSet => (set.build && syncTo !== undefined && lib.sync[syncTo] ? withTotals(lib, job, set, set.build, syncTo) : set);
/** The item level a fight lowers gear to, if PPDP can do it. */
export const syncLevel = (lib: GearLibrary, fight: { itemLevelSync?: number }) => (fight.itemLevelSync && lib.sync[fight.itemLevelSync] ? fight.itemLevelSync : undefined);

/** The most of one substat this item can give in a fight. */
export const subLimit = (lib: GearLibrary, item: GearItem, syncTo?: number) => (syncTo !== undefined && item.ilvl > syncTo ? lib.sync[syncTo]?.caps[item.oneHanded ? "oneHanded" : item.slot]?.[1] ?? item.cap : item.cap);

/** Swaps an item. Materia that still fits stays. */
export function wear(lib: GearLibrary, build: Build, slot: Slot, item: GearItem | null, syncTo?: number): Build {
  const items = { ...build.items }, old = items[slot];
  if (!item) { delete items[slot]; return { ...build, items }; }
  const materia = (old?.materia ?? []).filter((_, i) => i < socketsOf(item)).map((id, i) => { const m = lib.materia.find((x) => x.id === id); return m && allowed(item, i, m) ? id : 0; });
  items[slot] = { id: item.id, materia, ...(item.relic ? { relic: startRelic(item.relic, old?.relic ?? lib.items.find((x) => x.id === old?.id)?.stats ?? {}, subLimit(lib, item, syncTo)) } : {}) };
  // The game doesn't let you wear two of a unique ring.
  const other = slot === "ringLeft" ? "ringRight" : slot === "ringRight" ? "ringLeft" : null;
  if (other && item.unique && items[other]?.id === item.id) delete items[other];
  return { ...build, items };
}
