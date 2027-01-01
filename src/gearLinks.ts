// Reads gear sets from Xivgear and Etro links. The page never opens a link itself: it takes
// the ID out, and Rust (src-tauri/src/gear.rs) asks the site for that ID at a fixed address.
// The reply is checked here before use, like any other outside file.
import { invoke, isTauri } from "@tauri-apps/api/core";
import { z } from "zod";
import { clanName, cleanRelic, fits, SLOTS, socketsOf, type GearLibrary, type Slot, type Substat } from "./engine/gear";
import type { Build, BuildItem } from "./engine/types";

export const canUseLinks = isTauri();
export interface GearLink { kind: "xivgear" | "xivgear-bis" | "etro"; id: string; /** The link points at one set of a sheet. */ only?: number }
export interface FoundSet { name: string; index: number; build: Build; notes: string[] }

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const PART = /^[a-z0-9][a-z0-9_-]{0,39}$/i;

/** Which set a link points to, or null if it isn't one we know. */
export function parseGearLink(text: string): GearLink | null {
  const t = text.trim();
  let url: URL;
  try { url = new URL(/^https?:\/\//i.test(t) ? t : `https://${t}`); } catch { return null; }
  if (url.username || url.password) return null;
  const path = url.pathname.split("/").filter(Boolean);
  if (/^(www\.)?etro\.gg$/.test(url.hostname)) {
    const at = path.indexOf("gearset"), id = path[at + 1] ?? "";
    return at >= 0 && UUID.test(id) ? { kind: "etro", id: id.toLowerCase() } : null;
  }
  if (!/^(www\.|share\.)?xivgear\.app$/.test(url.hostname)) return null;
  const parts = (url.searchParams.get("page")?.split("|") ?? path).filter((x) => x !== "embed");
  const index = url.searchParams.get("onlySetIndex") ?? url.searchParams.get("selectedIndex");
  const only = index && /^\d{1,3}$/.test(index) ? { only: +index } : {};
  const [first, ...rest] = parts;
  if ((first === "sl" || first === "share") && UUID.test(rest[0] ?? "")) return { kind: "xivgear", id: rest[0]!.toLowerCase(), ...only };
  if (first === "bis" && rest.length >= 2 && rest.length <= 4 && rest.every((x) => PART.test(x))) return { kind: "xivgear-bis", id: rest.join("/").toLowerCase(), ...only };
  return null;
}

const num = z.number().int();
const name = z.string().max(2000).catch("Imported set").transform((s) => s.trim().slice(0, 100) || "Imported set");
const XivItem = z.object({ id: num, materia: z.array(z.object({ id: num }).nullish()).max(20).default([]), relicStats: z.record(z.string().max(30), z.number()).nullish() });
const XivSet = z.object({ name, food: num.nullish(), items: z.record(z.string().max(20), XivItem.nullish()), isSeparator: z.boolean().nullish(), race: z.string().nullish(), ilvlSync: z.number().nullish() });
const Header = z.object({ job: z.string().max(4), level: num, race: z.string().nullish(), ilvlSync: z.number().nullish() });
const XivSheet = z.object({ sets: z.array(XivSet).min(1).max(500) });
const etroSlot = num.nullish();
const EtroSet = z.object({
  name, jobAbbrev: z.string().max(4), level: num, clanName: z.string().nullish(), food: num.nullish(),
  weapon: etroSlot, offHand: etroSlot, head: etroSlot, body: etroSlot, hands: etroSlot, legs: etroSlot, feet: etroSlot, ears: etroSlot, neck: etroSlot, wrists: etroSlot, fingerL: etroSlot, fingerR: etroSlot,
  materia: z.record(z.string().max(12), z.record(z.string().max(3), num.nullish()).nullish()).nullish(),
  relics: z.record(z.string().max(12), z.string().nullish()).nullish(),
});

const XIV_SLOTS: Record<string, Slot> = { Weapon: "weapon", OffHand: "offhand", Head: "head", Body: "body", Hand: "hands", Legs: "legs", Feet: "feet", Ears: "ears", Neck: "neck", Wrist: "wrists", RingLeft: "ringLeft", RingRight: "ringRight" };
const XIV_STATS: Record<string, Substat> = { crit: "crit", dhit: "directHit", determination: "determination", skillspeed: "skillSpeed", spellspeed: "skillSpeed", tenacity: "tenacity" };
const ETRO_SLOTS = { weapon: "weapon", offHand: "offhand", head: "head", body: "body", hands: "hands", legs: "legs", feet: "feet", ears: "ears", neck: "neck", wrists: "wrists", fingerL: "ringLeft", fingerR: "ringRight" } as const satisfies Record<string, Slot>;
const PARAMS: Record<number, Substat> = { 19: "tenacity", 22: "directHit", 27: "crit", 44: "determination", 45: "skillSpeed", 46: "skillSpeed" };
const SLOT_NAMES: Record<Slot, string> = { weapon: "weapon", offhand: "shield", head: "head", body: "body", hands: "hands", legs: "legs", feet: "feet", ears: "ears", neck: "neck", wrists: "wrists", ringLeft: "left ring", ringRight: "right ring" };

function check<T>(schema: z.ZodType<T>, data: unknown): T {
  const r = schema.safeParse(data);
  if (!r.success) throw new Error("That set isn't in a format PPDP knows");
  return r.data;
}
function checkJob(lib: GearLibrary, job: string, level: number) {
  if (job !== lib.job) throw new Error(`That set is for ${job}. Switch the plan to that job first, if PPDP has it`);
  if (level !== lib.level) throw new Error(`That set is for level ${level}. PPDP only has level ${lib.level} so far`);
}

/** Keeps what the library knows, and says what it left out. */
function build(lib: GearLibrary, raw: Partial<Record<Slot, BuildItem>>, food: number | null, hasFood: boolean, clan: string | null | undefined, fallbackClan: string): { build: Build; notes: string[] } {
  const items: Build["items"] = {}, missing: string[] = [], notes: string[] = [];
  let strange = 0;
  for (const slot of SLOTS) {
    const b = raw[slot];
    if (!b) continue;
    const item = lib.items.find((x) => x.id === b.id && fits(x, slot));
    if (!item) { missing.push(SLOT_NAMES[slot]); continue; }
    const materia = b.materia.slice(0, socketsOf(item)).map((id) => { const known = lib.materia.some((m) => m.id === id); if (id > 0 && !known) strange++; return known ? id : 0; });
    const relic = item.relic && cleanRelic(item.relic, b.relic ?? {});
    items[slot] = { id: b.id, materia, ...(relic ? { relic } : {}) };
    if (relic && Object.entries(b.relic ?? {}).some(([s, v]) => v && relic[s as Substat] !== v)) notes.push("Some of the relic weapon's stats can't be picked in the game, so they were left at 0.");
  }
  if (missing.length) notes.push(`Not in PPDP's gear library, so left empty: ${missing.join(", ")}.`);
  if (strange) notes.push(`${strange} materia ${strange > 1 ? "aren't" : "isn't"} in PPDP's library and ${strange > 1 ? "were" : "was"} left out.`);
  if (hasFood && food === null) notes.push("The food isn't in PPDP's library, so none is set.");
  return { build: { clan: clanName(clan ?? undefined) ?? fallbackClan, food, items }, notes };
}

/** A Xivgear link holds either one set or a sheet with many. */
export function readXivgear(data: unknown, lib: GearLibrary, fallbackClan: string): FoundSet[] {
  const head = check(Header, data);
  checkJob(lib, head.job, head.level);
  const sets = "sets" in (data as object) ? check(XivSheet, data).sets : [check(XivSet, data)];
  const found = sets.flatMap((s, index): FoundSet[] => {
    if (s.isSeparator) return [];
    const raw: Partial<Record<Slot, BuildItem>> = {};
    for (const [k, v] of Object.entries(s.items)) {
      const slot = XIV_SLOTS[k];
      if (!slot || !v) continue;
      const relic = Object.fromEntries(Object.entries(v.relicStats ?? {}).flatMap(([n, x]) => (XIV_STATS[n] ? [[XIV_STATS[n], Math.max(0, Math.min(9999, Math.round(x)))]] : [])));
      raw[slot] = { id: v.id, materia: v.materia.map((m) => Math.max(0, m?.id ?? 0)), relic };
    }
    const food = lib.food.find((f) => f.id === s.food)?.id ?? null;
    const r = build(lib, raw, food, !!s.food, s.race ?? head.race, fallbackClan), sync = s.ilvlSync ?? head.ilvlSync;
    if (sync) r.notes.push(`This set was made for content synced to item level ${sync}. PPDP saves its full stats, and lowers them in fights that sync gear.`);
    return [{ name: s.name, index, ...r }];
  });
  if (!found.length) throw new Error("There are no gear sets in that link");
  return found;
}

const Relic = z.object({ baseItem: z.object({ id: num }) }).loose();
export function readEtro(data: unknown, lib: GearLibrary, fallbackClan: string, relics: { weapon?: unknown; offHand?: unknown } = {}): FoundSet {
  const s = check(EtroSet, data);
  checkJob(lib, s.jobAbbrev, s.level);
  const raw: Partial<Record<Slot, BuildItem>> = {};
  for (const [k, slot] of Object.entries(ETRO_SLOTS) as [keyof typeof ETRO_SLOTS, Slot][]) {
    const id = s[k];
    if (!id) continue;
    // Rings can be the same item twice, so Etro adds the side to the number.
    const m = s.materia?.[k === "fingerL" ? `${id}L` : k === "fingerR" ? `${id}R` : `${id}`];
    raw[slot] = { id, materia: m ? [1, 2, 3, 4, 5].map((i) => Math.max(0, m[i] ?? 0)) : [] };
  }
  for (const [slot, relicData] of [["weapon", relics.weapon], ["offhand", relics.offHand]] as const) {
    if (!relicData) continue;
    const r = check(Relic, relicData), relic: BuildItem["relic"] = {};
    for (let i = 0; i < 6; i++) { const stat = PARAMS[Number(r[`param${i}`])]; if (stat) relic[stat] = Math.max(0, Math.min(9999, Math.round(Number(r[`param${i}Value`]) || 0))); }
    raw[slot] = { id: r.baseItem.id, materia: [], relic };
  }
  const food = lib.food.find((f) => f.effect === s.food)?.id ?? null;
  return { name: s.name, index: 0, ...build(lib, raw, food, !!s.food, s.clanName, fallbackClan) };
}

const ask = async (kind: string, id: string): Promise<unknown> => JSON.parse(await invoke<string>("gear_fetch", { kind, id }));

/** Downloads the sets behind a link. */
export async function fetchGear(link: GearLink, lib: GearLibrary, fallbackClan: string): Promise<FoundSet[]> {
  const data = await ask(link.kind, link.id);
  if (link.kind !== "etro") {
    const all = readXivgear(data, lib, fallbackClan), one = all.filter((s) => s.index === link.only);
    return one.length ? one : all;
  }
  const ids = (data as { relics?: { weapon?: unknown; offHand?: unknown } } | null)?.relics;
  const relic = async (id: unknown) => (typeof id === "string" && UUID.test(id) ? ask("etro-relic", id.toLowerCase()) : undefined);
  return [readEtro(data, lib, fallbackClan, { weapon: await relic(ids?.weapon), offHand: await relic(ids?.offHand) })];
}
