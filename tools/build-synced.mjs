// Works out the best gear for the fights that sync you below level 100, for every job:
//   npm run build-synced
// It tries every item and materia in the gear library with PPDP's own formulas, and keeps what gives the
// most damage per potency in that fight. Speed isn't chased, so every set has about the slowest GCD.
// Needs the library from `npm run build-gear`.
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createServer } from "vite";
import { root } from "./sources.mjs";

const server = await createServer({ root, server: { middlewareMode: true, watch: null }, appType: "custom", logLevel: "error", optimizeDeps: { noDiscovery: true } });
const KEYS = ["main", "crit", "determination", "directHit", "skillSpeed", "tenacity"];
try {
  const { JOBS, jobAt, GEAR_LIBRARY, DEFAULT_GEAR, defaultGear, PRESET_FIGHTS } = await server.ssrLoadModule("/src/data.ts");
  const G = await server.ssrLoadModule("/src/engine/gear.ts"), { damageModel, usualGcdMs } = await server.ssrLoadModule("/src/engine/damage.ts");
  /** Every way to fill a number of sockets, as how many of each. */
  const fillings = (n, kinds) => (kinds === 1 ? [[n]] : Array.from({ length: n + 1 }, (_, i) => fillings(n - i, kinds - 1).map((r) => [i, ...r])).flat());

  function options(lib, slot, syncTo, relics) {
    const seen = new Map(), out = [];
    for (const item of lib.items.filter((x) => G.fits(x, slot) && (!x.relic || relics?.includes(x.ilvl)) && (!relics || x.relic || (slot !== "weapon" && slot !== "offhand"))).sort((a, b) => b.ilvl - a.ilvl || b.id - a.id)) {
      if ((slot === "weapon" || slot === "offhand") && !item.relic && Object.keys(item.stats).length === 1) continue;
      const add = (worn) => {
        const t = G.itemTotals(lib, worn, syncTo), v = KEYS.map((k) => t.stats[k] ?? 0), wd = item.weaponDamage ? Math.min(item.weaponDamage, t.synced?.weaponDamage ?? Infinity) : 0, key = `${v} ${wd} ${item.delayMs}`;
        // Two rings can't be the same one, so a ring keeps a second choice with the same stats.
        if ((seen.get(key) ?? 0) >= (slot.startsWith("ring") ? 2 : 1)) return;
        seen.set(key, (seen.get(key) ?? 0) + 1); out.push({ worn, v, wd, delayMs: item.delayMs, unique: item.unique });
      };
      if (item.relic) {
        const s = item.relic.stats, rule = item.relic;
        if (rule.total) {
          // Every way to spread the points that could be the best: as many as fit, none in speed.
          const [a, b, c] = s.filter((x) => x !== "skillSpeed"), most = G.subLimit(lib, item, syncTo), all = Math.min(rule.total, 3 * most);
          for (let i = Math.max(0, all - 2 * most); i <= most; i++) for (let j = Math.max(0, all - i - most); j <= Math.min(most, all - i); j++) add({ id: item.id, materia: [], relic: { [a]: i, [b]: j, [c]: all - i - j } });
          continue;
        }
        for (const a of s) for (const b of s) if (s.indexOf(a) < s.indexOf(b)) for (const c of s) if (c !== a && c !== b) add({ id: item.id, materia: Array(G.socketsOf(item)).fill(0), relic: { [a]: item.relic.large, [b]: item.relic.large, [c]: item.relic.small } });
      } else if (item.ilvl > syncTo) add({ id: item.id, materia: Array(G.socketsOf(item)).fill(0) });
      else {
        const fit = (i) => lib.materia.filter((m) => G.allowed(item, i, m) && m.stat !== "skillSpeed"), n = G.socketsOf(item);
        const bigs = Array.from({ length: n }, (_, i) => i).filter((i) => fit(i).some((m) => m.big)).length, big = n ? fit(0).filter((m) => m.big) : [], small = n > bigs ? fit(n - 1) : [];
        for (const a of bigs ? fillings(bigs, big.length) : [[]]) for (const b of n > bigs ? fillings(n - bigs, small.length) : [[]])
          add({ id: item.id, materia: [...a.flatMap((c, i) => Array(c).fill(big[i].id)), ...b.flatMap((c, i) => Array(c).fill(small[i].id))] });
      }
    }
    // Nothing else can beat these: no other option is at least as good in everything.
    return slot.startsWith("ring") ? out : out.filter((x) => !out.some((y) => y !== x && y.wd >= x.wd && y.delayMs === x.delayMs && y.v.every((n, i) => n >= x.v[i] || i === 4) && y.v.some((n, i) => i !== 4 && n > x.v[i])));
  }

  function best(job, lib, syncTo, clan, relics) {
    const slots = G.slotsOf(lib), choices = Object.fromEntries(slots.map((s) => [s, options(lib, s, syncTo, relics)]));
    const bare = G.gearTotals(lib, job, { clan, food: null, items: {} }, syncTo), base = KEYS.map((k) => bare.stats[k]);
    const score = (sum, weapon, food) => {
      const stats = Object.fromEntries(KEYS.map((k, i) => [k, sum[i]]));
      for (const b of food?.bonus ?? []) stats[b.stat] += Math.min(b.max, Math.floor((stats[b.stat] * b.percent) / 100 + 1e-7));
      return damageModel({ stats, weaponDamage: weapon.wd, weaponDelayMs: weapon.delayMs, racialBonus: bare.racialBonus }, job, 5).hit(1000, "direct");
    };
    let top = null;
    // Starts from a few different places, because changing one slot at a time can get stuck.
    let seed = 7;
    const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    for (const first of ["crit", "determination", "directHit", ...Array(24).fill(null)]) {
      const lean = (o) => o.v[0] * 3 + o.v[KEYS.indexOf(first)] * 2 + o.v[1] + o.v[2] + o.v[3];
      const now = Object.fromEntries(slots.map((s) => [s, first ? choices[s].reduce((a, b) => (lean(b) > lean(a) ? b : a)) : choices[s][Math.floor(random() * choices[s].length)]]));
      let food = lib.food[0], mark = 0;
      const sumOf = () => KEYS.map((_, i) => base[i] + slots.reduce((n, s) => n + now[s].v[i], 0));
      for (let again = true; again;) {
        again = false;
        for (const s of slots) {
          const sum = sumOf().map((n, i) => n - now[s].v[i]), other = s === "ringLeft" ? now.ringRight : s === "ringRight" ? now.ringLeft : null;
          const clash = (o) => other && o.unique && other.worn.id === o.worn.id;
          let pick = clash(now[s]) ? null : now[s], got = pick ? score(sum.map((n, i) => n + pick.v[i]), s === "weapon" ? pick : now.weapon, food) : 0;
          for (const o of choices[s]) { if (clash(o)) continue; const d = score(sum.map((n, i) => n + o.v[i]), s === "weapon" ? o : now.weapon, food); if (d > got + 1e-6) { pick = o; got = d; } }
          now[s] = pick;
        }
        const sum = sumOf();
        for (const f of lib.food) if (score(sum, now.weapon, f) > score(sum, now.weapon, food) + 1e-6) food = f;
        const d = score(sum, now.weapon, food);
        if (d > mark + 1e-6) { mark = d; again = true; }
      }
      if (!top || mark > top.mark + 1e-6) top = { mark, build: { clan, food: food.id, items: Object.fromEntries(slots.map((s) => [s, now[s].worn])) } };
    }
    return top;
  }

  const out = [];
  for (const fight of PRESET_FIGHTS.filter((f) => f.itemLevelSync && f.levelSync <= 100)) for (const code of Object.keys(JOBS)) {
    const lib = GEAR_LIBRARY[code];
    // Level 100 fights have sets from players. Black Mage has none for some.
    if (fight.levelSync === 100 && (fight.id === "umad" || DEFAULT_GEAR.some((g) => g.job === code && g.fight === fight.id && !g.note?.startsWith("PPDP worked")))) continue;
    const job = jobAt(code, fight.levelSync), { clan } = DEFAULT_GEAR.find((g) => g.id === defaultGear(code, "umad")).build, line = [];
    // The newest relics, the best older ones this job has for this fight, and a set without one.
    const own = (levels) => lib.items.some((x) => x.relic && levels.includes(x.ilvl) && x.ilvl > fight.itemLevelSync && G.isOffered(x, fight.itemLevelSync));
    const old = fight.levelSync < 100 ? [[[535], "Blade's relic", "blade"], [[665], "Manderville relic", "manderville"]].find(([l]) => own(l)) : undefined;
    const sets = [[[795], "Phantom relic", "phantom"], ...(old ? [old] : [])].map(([levels, what, id]) => ({ what, id, ...best(job, lib, fight.itemLevelSync, clan, levels) })).sort((a, b) => b.mark - a.mark);
    sets[0].id = "best";
    for (const { what, id, build, mark } of [...sets, { what: "no relic", id: "no-relic", ...best(job, lib, fight.itemLevelSync, clan, null) }]) {
      const t = G.gearTotals(lib, job, build, fight.itemLevelSync), gcd = (usualGcdMs(job, t.stats.skillSpeed) / 1000).toFixed(2);
      out.push({ id: `${code.toLowerCase()}-${fight.id}-${id}`, name: `${fight.id.toUpperCase()} ${gcd} ${what}`, job: code, fight: fight.id, note: "PPDP worked this one out: the most damage per potency in this fight, without chasing speed.", build });
      line.push(`${gcd} ${what} ${Math.round(mark / 10)}`);
    }
    console.log(`${fight.id} ${code}: ${line.join(", ")} damage per 100 potency`);
  }
  await writeFile(join(root, "data", "gear", "synced.json"), `[\n${out.map((s) => "  " + JSON.stringify(s)).join(",\n")}\n]\n`);
  console.log(`${out.length} sets`);
} finally { await server.close(); }
