// Builds a full-length fight from a recipe, cactbot's timeline and one kill log.
// Every phase has its own clock, starting when its boss can be hit. Pure, so it can be tested offline.

const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
const ms = (s) => Math.round(s * 1000);

/** Lines like: 480.1 "Name" Ability { id: "BAE1", ... }. Commented-out lines are skipped. */
export function parseTimeline(text) {
  return text.split(/\r?\n/).flatMap((line) => {
    const m = /^(\d+(?:\.\d+)?) "([^"]*)"\s*(.*)$/.exec(line);
    if (!m) return [];
    const kind = /^#?\s*(StartsUsing|Ability)\b/.exec(m[3])?.[1];
    return [{ t: ms(+m[1]), name: m[2], kind, id: /\bid: \[?"([0-9A-F]+)"/.exec(m[3])?.[1] }];
  });
}
const plain = (name) => name.replace(/\s*\([^)]*\)|\?/g, "").replace(/ (#|x)?\d+$/, "").trim().toLowerCase();

/** How far the log's clock is off in a phase: the middle difference over every cast in both. */
export function clockOffset(casts, lines, from) {
  const d = casts.flatMap((c) => {
    const near = lines.filter((l) => plain(l.name) === plain(c.name)).map((l) => l.t - from - c.endMs).filter((x) => Math.abs(x) < 3000);
    return near.length ? [near.sort((a, b) => Math.abs(a) - Math.abs(b))[0]] : [];
  }).sort((a, b) => a - b);
  return { offsetMs: d[d.length >> 1] ?? 0, matched: d.length };
}

/**
 * Some of cactbot's timelines jump about, because the boss picks between patterns. `path` lists the
 * parts one after another, such as [[421.1, 537.6], [600, 633.4]]. The result runs on one clock from the first part's start.
 */
export function unroll(lines, path) {
  let at = ms(path[0][0]);
  return path.flatMap(([from, to]) => {
    const part = lines.filter((l) => l.t >= ms(from) && l.t < ms(to)).map((l) => ({ ...l, t: at + l.t - ms(from) }));
    at += ms(to) - ms(from);
    return part;
  });
}

/**
 * A phase of the log, starting when its boss can first be hit. FF Logs is sometimes a few seconds off.
 * `logFrom` is for phases FF Logs doesn't have. A phase with no boss starts where FF Logs says.
 */
function phaseOf(log, recipe, isFirst) {
  if (recipe.logFrom) return { id: recipe.id, startMs: ms(recipe.logFrom), endMs: Infinity };
  const p = log.phases.find((x) => x.id === recipe.id);
  if (!p || isFirst || !recipe.enemies.length) return p;
  const seen = Math.min(...log.targets.flatMap((t) => t.targetable).map((w) => w.startMs).filter((t) => t >= p.startMs - 1000 && t < p.endMs));
  return Math.abs(seen - p.startMs) > (seen < p.startMs ? 0 : 500) && seen < Infinity ? { ...p, startMs: seen } : p;
}

/** How long each boss spell is cast for, from the log. Used for later ones that the log didn't reach. */
function castTimes(casts) {
  const all = new Map();
  for (const c of casts) all.set(plain(c.name), [...(all.get(plain(c.name)) ?? []), c.endMs - c.startMs]);
  return (name) => { const d = all.get(plain(name.replace(/ enrage$/i, "")))?.sort((a, b) => a - b); return d && d[d.length >> 1]; };
}

export function buildTemplate(recipe, timelineText, log) {
  const allLines = parseTimeline(timelineText);
  const phases = [], targets = new Map(), locks = [], freezes = [], bossCasts = [], report = [];
  const castTime = castTimes(log.bossCasts);
  let start = 0;
  recipe.phases.forEach((p, i) => {
    const from = ms(p.from);
    const lines = p.path ? unroll(allLines, p.path) : allLines;
    const found = phaseOf(log, p, i === 0), next = recipe.phases[i + 1] && phaseOf(log, recipe.phases[i + 1], false);
    if (!found) throw new Error(`The log has no phase "${p.id}". It has: ${log.phases.map((x) => x.id).join(", ")}`);
    if (recipe.phases[i + 1] && !next) throw new Error(`The log ends before "${recipe.phases[i + 1].id}". Use a kill log`);
    const mine = { ...found, endMs: Math.min(found.endMs, next?.startMs ?? log.durationMs) };
    const inLog = log.bossCasts.filter((c) => c.startMs >= mine.startMs && c.startMs < mine.endMs).map((c) => ({ ...c, startMs: c.startMs - mine.startMs, endMs: c.endMs - mine.startMs }));
    const { offsetMs, matched } = clockOffset(inLog, lines, from);
    // Later phases start when the log saw the boss appear, so the log's clock is right and cactbot's
    // times move onto it. In the first phase the log starts a moment before the pull, so it's the other way round.
    const moveLog = i ? 0 : offsetMs;
    const at = (t) => (t === from ? 0 : t - from - (i ? offsetMs : 0));
    const full = at(ms(p.to));
    // When the bosses left in the log, on the phase's clock.
    const left = Math.max(0, ...log.targets.flatMap((t) => t.targetable).filter((w) => w.startMs >= mine.startMs - 1000 && w.startMs < mine.endMs).map((w) => w.endMs)) - mine.startMs + moveLog;
    // A fixed phase always takes the same time. After a kill, only the gap is fixed.
    const length = !next ? full : p.endsOnKill ? full + (next.startMs - mine.startMs + moveLog - left) : next.startMs - mine.startMs + moveLog;

    // Time away in the middle of the phase. Lines with a "?" only happen sometimes, so they're left out.
    const windows = [];
    let open = 0;
    for (const l of lines.filter((x) => x.t > from && at(x.t) < full && /^--(un)?targetable--$/.test(x.name))) {
      if (l.name === "--untargetable--") { if (open !== null) windows.push([open, at(l.t)]); open = null; }
      else open ??= at(l.t);
    }
    if (open !== null) windows.push([open, full]);
    // What the log saw of one enemy. If the phase ends on a kill, a boss would have stayed after its last window.
    const seen = (id, isBoss) => {
      const target = log.targets.find((t) => t.id === id);
      if (!target) throw new Error(`The log has no enemy "${id}". It has: ${log.targets.map((t) => t.id).join(", ")}`);
      const w = target.targetable.filter((x) => x.startMs >= mine.startMs - 1000 && x.startMs < mine.endMs).map((x) => [x.startMs <= mine.startMs ? 0 : x.startMs - mine.startMs + moveLog, Math.min(length, x.endMs - mine.startMs + moveLog)]);
      if (!w.length || !isBoss || !p.endsOnKill) return w;
      const [from, died] = w.pop();
      return [...w, ...windows.filter(([, b]) => b > died).map(([a, b]) => [a <= died ? from : a, b])];
    };
    const add = (name, list) => {
      const id = slug(name);
      if (!targets.has(id)) targets.set(id, { id, name, targetable: [] });
      targets.get(id).targetable.push(...list.map(([a, b]) => ({ startMs: start + Math.round(a), endMs: start + Math.round(b) })));
    };
    for (const e of p.enemies) {
      const name = e.name ?? e, leaves = p.leavesEarly?.[name] ? at(ms(p.leavesEarly[name])) : full;
      const list = p.windows === "log" ? seen(e.log ?? slug(name), true) : windows;
      add(name, list.filter(([a]) => a < leaves).map(([a, b]) => [a, Math.min(b, leaves)]));
    }
    // Adds stay as long as the log's group took to kill them, unless the recipe gives their times.
    for (const e of p.adds ?? []) add(e.name ?? e, e.to ? [[Math.max(0, at(ms(e.from))), at(ms(e.to))]] : seen(slug(e.name ?? e), false));
    for (const f of p.freezes ?? []) freezes.push({ name: f.name, startMs: start + at(ms(f.from)), endMs: start + at(ms(f.to)) });
    for (const l of p.oneTarget ?? []) locks.push({ name: l.name, startMs: start + at(ms(l.from)), endMs: start + at(ms(l.to)) });

    // Casts between the kill and the next phase move along with the kill.
    const late = (c) => (p.endsOnKill && next && c.startMs + moveLog >= left ? full - left : 0);
    const casts = inLog.map((c) => ({ name: c.name, startMs: Math.max(0, c.startMs + moveLog + late(c)), endMs: c.endMs + moveLog + late(c) }));
    // The log stops at the kill, so the last casts come from the timeline.
    // Casts with a "?" only happen sometimes, so the recipe has to ask for them.
    if (p.endsOnKill) for (const end of lines.filter((l) => l.kind === "Ability" && !/\?|^--/.test(l.name) && l.t > from && l.t <= ms(p.to) && at(l.t) > left)) {
      const begin = end.id && lines.findLast((l) => l.kind === "StartsUsing" && l.id === end.id && l.t >= from && l.t < end.t && l.t > end.t - 60_000);
      // Without a start in the timeline, it takes as long as it did earlier in the log.
      const startMs = begin ? at(begin.t) : at(end.t) - (castTime(end.name) ?? 0);
      const known = casts.some((c) => plain(c.name) === plain(end.name) && Math.abs(c.endMs - at(end.t)) < 1000);
      if (startMs < at(end.t) && !known) casts.push({ name: end.name.replace(/\s*\([^)]*\)| #?\d+$/g, ""), startMs: Math.max(0, startMs), endMs: at(end.t) });
    }
    for (const c of p.extraCasts ?? []) casts.push({ name: c.name, startMs: at(ms(c.from)), endMs: at(ms(c.to)) });
    bossCasts.push(...casts.filter((c) => c.endMs > c.startMs && c.startMs < length).map((c) => ({ ...c, startMs: start + c.startMs, endMs: start + Math.min(c.endMs, length) })));

    phases.push({ id: p.id, name: p.name, startMs: start, endMs: start + length, ...(p.sameBoss ? { sameBoss: true } : {}), ...(p.endsOnKill ? { latestKillMs: start + full, ...(p.usualKill ? { usualKillMs: start + (p.usualKill === "log" ? Math.min(full, Math.round(left)) : at(ms(p.usualKill))) } : {}), ...(p.earliestKill ? { earliestKillMs: start + at(ms(p.earliestKill)) } : {}) } : {}) });
    report.push({ phase: p.id, castsMatched: matched, offsetMs, fullMs: full, logMs: Math.round(left), isDowntime: !p.enemies.length, endsOnKill: !!p.endsOnKill });
    start += length;
  });
  return {
    fight: {
      schemaVersion: 1, id: recipe.id, name: recipe.name, source: "preset", ...(recipe.category ? { category: recipe.category } : {}), note: recipe.note, levelSync: recipe.levelSync,
      ...(recipe.itemLevelSync ? { itemLevelSync: recipe.itemLevelSync } : {}),
      durationMs: start, phases, targets: [...targets.values()], locks, ...(freezes.length ? { freezes } : {}), bossCasts,
    },
    report,
  };
}
