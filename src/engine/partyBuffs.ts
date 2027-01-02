// Buffs from other players: which ones a job can get, and when each one placed on a row is really up.
// The simulation only sees the result, so nothing here changes what you can press.
import data from "../../data/party-buffs.json";
import { downtimes, endAfter, enemiesAt, nextPhaseChange } from "./simulate";
import type { Fight, JobData, PartyUse } from "./types";

interface Strength { label: string; damage: number }
export interface PartyBuff {
  id: string; name: string; /** Who brings it. */ job: string; jobName: string; action: number; iconId: number; /** The icon on your buff bar, or the boss's. */ buffIconId: number; level: number; durationMs: number; cooldownMs: number; /** How often it's usually used, if that isn't its cooldown. */ repeatMs?: number; color: string;
  damage?: number; critRate?: number; directRate?: number;
  /** A debuff on the boss: gone when the phase changes, and only for hits on that enemy. */
  onBoss?: boolean;
  /** Only one player gets it. */
  onlyYou?: boolean;
  /** What it does, in a sentence. */
  about: string;
  /** Cards are stronger on one half of the roles. `damageOther` is for the rest. */
  best?: "melee" | "ranged"; damageOther?: number;
  strengths?: Strength[]; /** The usual strength of the first use in a fight. */ firstStrength?: number;
  /** Only one of a group is up at a time, such as a Bard's songs. */
  group?: string;
}
export const PARTY_BUFFS = data.buffs as PartyBuff[];
const byId = new Map(PARTY_BUFFS.map((b) => [b.id, b]));

/** One use on a row, with the time it's really up. */
export interface PartyWindow {
  id: string; buff: PartyBuff; startMs: number; endMs: number;
  damage: number; critRate: number; directRate: number; onBoss: boolean;
  strength?: number;
  /** When the boss can't be hit, for a debuff on it. */
  away: { startMs: number; endMs: number }[];
  /** The one before it was too recent: when this one would have been ready. */
  readyMs?: number;
  /** There was no boss to put it on. */
  missed?: boolean;
}

const MELEE = new Set(["fending", "maiming", "slaying", "striking", "scouting"]);
/** What a player of this job can get from others. Your own job's buffs are skills you press yourself. */
export const buffsFor = (job: JobData): PartyBuff[] => PARTY_BUFFS.filter((b) => b.job !== job.job && b.level <= (job.level ?? 100));

const damageOf = (b: PartyBuff, job: JobData) => (b.best && (b.best === "melee") !== MELEE.has(job.gearClass) ? b.damageOther ?? 0 : b.damage ?? 0);
const percent = (n: number) => `${Math.round(n * 100)}%`;
/** What it does for this job, in a few words. `w`: one use of it. */
export const buffEffect = (b: PartyBuff, job: JobData, w?: PartyWindow): string => {
  const damage = w ? w.damage : damageOf(b, job);
  return [damage && `${percent(damage)} ${b.onBoss ? "more damage taken by the boss" : "damage"}`, b.critRate && `${percent(b.critRate)} critical hit rate`, b.directRate && `${percent(b.directRate)} direct hit rate`]
    .filter(Boolean).join(", ").replace(/^(\d+%) critical hit rate, \1 direct hit rate$/, "$1 critical and direct hit rate");
};

/** The same as rows for a tooltip. */
export const buffStats = (b: PartyBuff, job: JobData, w?: PartyWindow): [string, string][] => {
  const damage = w ? w.damage : damageOf(b, job);
  return [
    ...(b.strengths && !w ? [["Damage", `+${b.strengths.map((s) => percent(s.damage)).reverse().join(", ")} with 1, 2 or 3 Coda`] as [string, string]] : damage ? [[b.onBoss ? "Damage taken" : "Damage", `+${percent(damage)}`] as [string, string]] : []),
    ...(b.critRate ? [["Critical hits", `+${percent(b.critRate)} chance`] as [string, string]] : []),
    ...(b.directRate ? [["Direct hits", `+${percent(b.directRate)} chance`] as [string, string]] : []),
    ["Duration", `${b.durationMs / 1000}s`],
    // An Astrologian draws two different sets of cards in turns, so each card comes with every other draw.
    ["Cooldown", b.best ? `${(2 * b.cooldownMs) / 1000}s, every other draw` : `${b.cooldownMs / 1000}s`],
  ];
};

/** A use that's moved by hand is a normal one again, unless it was cut short in the log. */
export const movedUse = (u: PartyUse, atMs: number): PartyUse => {
  const { lastsMs, ...rest } = u, full = byId.get(u.buff)?.durationMs ?? 0;
  return { ...rest, atMs, ...(lastsMs !== undefined && lastsMs < full * 0.9 ? { lastsMs } : {}) };
};

/** When every placed buff is up, earliest first. Ones this job can't get are left out, but stay in the plan. */
export function partyWindows(uses: PartyUse[] | undefined, job: JobData, fight: Fight): PartyWindow[] {
  const can = new Set(buffsFor(job)), out: PartyWindow[] = [];
  for (const u of [...(uses ?? [])].sort((a, b) => a.atMs - b.atMs)) {
    const buff = byId.get(u.buff);
    if (!buff || !can.has(buff)) continue;
    const before = out.findLast((w) => w.buff === buff), strength = buff.strengths ? Math.min(u.strength ?? (before ? 0 : buff.firstStrength ?? 0), buff.strengths.length - 1) : undefined;
    const missed = !!buff.onBoss && u.lastsMs === undefined && !enemiesAt(fight, u.atMs);
    const endMs = u.lastsMs !== undefined ? u.atMs + u.lastsMs : missed ? u.atMs + buff.durationMs : buff.onBoss ? Math.min(u.atMs + buff.durationMs, nextPhaseChange(fight, u.atMs)) : endAfter(fight, u.atMs, buff.durationMs);
    // A new one replaces the old one. They never add up. Bard songs replace each other.
    if (!missed) for (const w of out) if ((w.buff === buff || (buff.group && w.buff.group === buff.group)) && w.endMs > u.atMs) w.endMs = u.atMs;
    const readyMs = before && u.lastsMs === undefined && u.atMs < before.startMs + buff.cooldownMs ? before.startMs + buff.cooldownMs : undefined;
    out.push({
      id: u.id, buff, startMs: u.atMs, endMs, onBoss: !!buff.onBoss, strength, readyMs, missed: missed || undefined,
      damage: missed ? 0 : strength === undefined ? damageOf(buff, job) : buff.strengths![strength]!.damage,
      critRate: missed ? 0 : buff.critRate ?? 0, directRate: missed ? 0 : buff.directRate ?? 0,
      away: buff.onBoss ? downtimes(fight, u.atMs, endMs) : [],
    });
  }
  return out;
}

/** The usual times to use a buff again, until the end. */
export function repeats(buff: PartyBuff, fromMs: number, endMs: number): number[] {
  const out: number[] = [], every = buff.repeatMs ?? buff.cooldownMs;
  for (let t = fromMs + every; t < endMs; t += every) out.push(t);
  return out;
}
