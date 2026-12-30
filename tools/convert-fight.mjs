// Turns raw FF Logs events into the planner's fight format, plus a small report
// with measured damage delays. Pure functions, so they can be tested offline.

const sorted = (list) => [...list].sort((a, b) => a - b);
const median = (list) => { const s = sorted(list); return s.length ? s[s.length >> 1] : null; };
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 50) || "x";

/** Hits come in pairs: "calculateddamage" (snapshot) and "damage" (lands). */
export function measureDelays(events, abilityName) {
  const open = new Map();
  const found = new Map();
  for (const e of [...events].sort((a, b) => a.timestamp - b.timestamp || (a.type === "calculateddamage" ? -1 : 1))) {
    if (e.tick || (e.type !== "calculateddamage" && e.type !== "damage")) continue;
    const key = `${e.packetID ?? "none"}|${e.sourceID}|${e.targetID}|${e.targetInstance ?? 0}|${e.abilityGameID}`;
    if (e.type === "calculateddamage") {
      if (!open.has(key)) open.set(key, []);
      open.get(key).push(e.timestamp);
    } else {
      const at = open.get(key)?.shift();
      if (at === undefined || e.timestamp - at > 5000) continue;
      if (!found.has(e.abilityGameID)) found.set(e.abilityGameID, []);
      found.get(e.abilityGameID).push(e.timestamp - at);
    }
  }
  return [...found].map(([gameId, d]) => ({
    gameId, name: abilityName(gameId), samples: d.length, medianMs: median(d), minMs: Math.min(...d), maxMs: Math.max(...d),
  })).sort((a, b) => a.name.localeCompare(b.name));
}

/** Drops a few last hits long after the rest, such as a scripted blow in a cutscene. */
function withoutStray(hits, gapMs = 10_000) {
  const i = hits.findLastIndex((t, n) => n > 0 && t - hits[n - 1] > gapMs);
  return i >= 10 && hits.length - i <= 3 ? hits.slice(0, i) : hits;
}

/**
 * When each enemy could be hit. Uses FF Logs' targetability events when there
 * are any. Otherwise it falls back to gaps in the party's damage, which is only a guess.
 * Some bosses never get a "gone" event (UMAD phase 2 Kefka), so an open end closes at
 * the boss's last hit, unless it was still being hit when the fight ended.
 */
export function targetWindows({ enemyId, targetability, hitTimes, durationMs, lastPartyHit = 0, gapMs = 6000 }) {
  const hits = withoutStray(sorted(hitTimes));
  // The first hit lands a moment after the pull. The boss was there from the start.
  const begins = !hits.length || hits[0] < 5000 ? 0 : hits[0];
  const ends = !hits.length || hits.at(-1) >= lastPartyHit - 5000 ? durationMs : hits.at(-1) + 1;
  const mine = targetability.filter((e) => (e.targetID ?? e.sourceID) === enemyId).sort((a, b) => a.t - b.t);
  if (mine.length) {
    const out = [];
    let from = mine[0].targetable ? null : begins;
    for (const e of mine) {
      if (e.targetable) from ??= e.t;
      else if (from !== null) { if (e.t > from) out.push({ startMs: from, endMs: e.t }); from = null; }
    }
    if (from !== null && ends > from) out.push({ startMs: from, endMs: ends });
    return { windows: out, source: "targetability events" };
  }
  const out = [];
  for (const t of hits) {
    const last = out.at(-1);
    if (last && t - last.endMs <= gapMs) last.endMs = t;
    else out.push({ startMs: t, endMs: t });
  }
  if (out[0]) out[0].startMs = begins;
  return { windows: out.filter((w) => w.endMs - w.startMs >= 1000), source: "guessed from gaps in damage" };
}

/** Status effects that let a player hurt only the boss they are tied to. */
export const LOCK_NAME = /^(Epic|Fated|Vaunted) Hero$/;

/** When the player had one of those, from FF Logs' apply and remove events. */
export function lockWindows({ events, playerId, abilityName, rel, durationMs }) {
  const open = new Map();
  const out = [];
  for (const e of [...events].sort((a, b) => a.timestamp - b.timestamp)) {
    const name = abilityName(e.abilityGameID);
    if (e.targetID !== playerId || !LOCK_NAME.test(name)) continue;
    if (/^apply(de)?buff$/.test(e.type)) { if (!open.has(name)) open.set(name, rel(e.timestamp)); }
    else if (/^remove(de)?buff$/.test(e.type) && open.has(name)) { out.push({ name, startMs: open.get(name), endMs: rel(e.timestamp) }); open.delete(name); }
  }
  for (const [name, startMs] of open) out.push({ name, startMs, endMs: durationMs });
  return out.filter((l) => l.endMs > l.startMs).sort((a, b) => a.startMs - b.startMs);
}

export function convertFight({ code, fight, actors, abilities, phaseNames, partyDamage, enemyCasts, targetability, lockEvents = [], playerId }) {
  const rel = (t) => Math.max(0, Math.round(t - fight.startTime));
  const durationMs = rel(fight.endTime);
  const names = new Map(abilities.map((a) => [a.gameID, a.name]));
  const abilityName = (id) => names.get(id) ?? `Unknown ${id}`;
  const enemies = new Map(actors.filter((a) => a.type === "NPC" || a.type === "Boss").map((a) => [a.id, a]));

  const hits = new Map();
  for (const e of partyDamage) {
    if (!enemies.has(e.targetID) || e.type !== "damage" || e.tick) continue;
    if (!hits.has(e.targetID)) hits.set(e.targetID, []);
    hits.get(e.targetID).push(rel(e.timestamp));
  }
  // Ignore stray adds: keep enemies that took a real share of the hits.
  const most = Math.max(0, ...[...hits.values()].map((h) => h.length));
  const updates = targetability.map((e) => ({ ...e, t: rel(e.timestamp), targetable: Boolean(e.targetable) }));
  const lastPartyHit = Math.max(0, ...[...hits.values()].map((h) => h.reduce((a, b) => Math.max(a, b), 0)));
  const used = new Set();
  const sources = {};
  const targets = [...hits].filter(([, h]) => h.length >= most * 0.05).map(([enemyId, hitTimes]) => {
    const name = enemies.get(enemyId).name.slice(0, 120);
    let id = slug(name);
    while (used.has(id)) id += "-2";
    used.add(id);
    const { windows, source } = targetWindows({ enemyId, targetability: updates, hitTimes, durationMs, lastPartyHit });
    sources[id] = source;
    return { id, name, targetable: windows };
  }).filter((t) => t.targetable.length);

  const starts = (fight.phaseTransitions ?? []).map((p) => ({ id: p.id, t: rel(p.startTime) })).sort((a, b) => a.t - b.t);
  const phases = starts.length
    ? starts.map((p, i) => ({ id: `p${p.id}`, name: (phaseNames.get(p.id) ?? `Phase ${p.id}`).slice(0, 120), startMs: p.t, endMs: starts[i + 1]?.t ?? durationMs }))
    : [{ id: "all", name: fight.name.slice(0, 120), startMs: 0, endMs: durationMs }];

  const begun = new Map();
  const bossCasts = [];
  for (const e of [...enemyCasts].sort((a, b) => a.timestamp - b.timestamp)) {
    const key = `${e.sourceID}|${e.abilityGameID}`;
    const name = abilityName(e.abilityGameID);
    if (/^(attack|unknown)/i.test(name)) continue;
    if (e.type === "begincast") begun.set(key, rel(e.timestamp));
    else if (e.type === "cast" && begun.has(key)) {
      const startMs = begun.get(key), endMs = rel(e.timestamp);
      begun.delete(key);
      const twin = bossCasts.some((c) => c.name === name && Math.abs(c.startMs - startMs) < 300);
      if (!twin && endMs > startMs) bossCasts.push({ name: name.slice(0, 120), startMs, endMs });
    }
  }
  return {
    fight: {
      schemaVersion: 1, id: slug(`log-${code}-${fight.id}`), name: `${fight.name} (log, fight ${fight.id})`.slice(0, 120), source: "log",
      note: `${fight.kill ? "Kill" : "Wipe"} from FF Logs. Phase lengths depend on that group's damage.`,
      levelSync: 100, durationMs, phases, targets, locks: lockWindows({ events: lockEvents, playerId, abilityName, rel, durationMs }), bossCasts: bossCasts.slice(0, 3000),
    },
    targetSources: sources,
  };
}
