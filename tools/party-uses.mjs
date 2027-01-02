// Turns "got this buff", "lost this buff" events into uses of the party's buffs, for a row on the timeline.
import PARTY from "../data/party-buffs.json" with { type: "json" };

const plain = (s) => s.toLowerCase().replace(/^the /, "").replace(/[^a-z]/g, "");
const byName = new Map(PARTY.buffs.map((b) => [plain(b.name), b]));
/** Is this the name of a buff or debuff that other players can give you? */
export const isPartyBuff = (name) => byName.has(plain(name));
/** Some buffs are logged as two at once. */
const SAME_MS = 1000;
/** Songs and the like are renewed every few seconds while they last. Only a renewal this much later is a new use. */
const RENEWED_MS = 10_000;

/**
 * @param {{ t: number, type: string, name: string }[]} events times from the pull, for one player and the enemies
 * @returns {{ buff: string, t: number, lastsMs?: number, strength?: number }[]} earliest first. `lastsMs`: how long it really stayed
 */
export function partyUses(events) {
  const uses = [], up = new Map(), seen = new Set();
  for (const e of [...events].sort((a, b) => a.t - b.t)) {
    const b = byName.get(plain(e.name)), kind = /^(apply|refresh|remove)(?:de)?buff/.exec(e.type)?.[1];
    if (!b || !kind) continue;
    const now = up.get(b.id);
    if (kind === "remove") {
      if (now) { now.lastsMs = Math.max(0, e.t - now.t); up.delete(b.id); }
      // It was already up at the pull.
      else if (!seen.has(b.id) && e.t < b.durationMs) uses.push({ buff: b.id, t: e.t - b.durationMs, lastsMs: b.durationMs });
      seen.add(b.id);
      continue;
    }
    if (now && (e.t - now.t < SAME_MS || (kind === "refresh" && (b.group || e.t - now.t < RENEWED_MS)))) continue;
    const use = { buff: b.id, t: e.t };
    uses.push(use); up.set(b.id, use); seen.add(b.id);
  }
  uses.sort((a, b) => a.t - b.t);
  // Radiant Finale is as strong as the number of different songs since the last one.
  const songs = new Set(PARTY.buffs.filter((b) => b.group === "song").map((b) => b.id));
  let sung = new Set();
  for (const u of uses) {
    if (songs.has(u.buff)) sung.add(u.buff);
    const b = PARTY.buffs.find((x) => x.id === u.buff);
    if (!b.strengths) continue;
    if (sung.size) u.strength = Math.max(0, b.strengths.length - sung.size);
    sung = new Set();
  }
  return uses;
}
