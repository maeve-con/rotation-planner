// How much luck changes a plan: the spread of DPS from critical hits, direct hits and the ±5% on
// every hit, and how likely a number of procs is. Worked out exactly, so nothing here is random.
import { landedHits, type Chance, type SimResult } from "./simulate";

type Complex = [re: number, im: number];
/** Every hit does between 95% and 105% of its damage. */
const VARIATION = 0.05;
const POINTS = 601;
/** How far each side of the average the curve goes. */
const WIDTH_SD = 6;

/** The chance of each DPS, for one row. `dps`, `density` and `below` go together. `below`: the share of pulls under that DPS. */
export interface Spread {
  average: number; sd: number; dps: number[]; density: number[]; below: number[];
  /** Hits that can be a critical (or direct) hit by chance, how many usually are, and how many are in pulls with each DPS. */
  crits: Lucky; directs: Lucky;
}
export interface Lucky { of: number; usual: number; at: number[] }

/**
 * The curve of the total comes from multiplying each hit's own (its characteristic function) and
 * turning the result back. That gives the exact shape, where rolling dice thousands of times only gets close.
 */
export function dpsSpread(sim: SimResult, untilMs: number): Spread | null {
  const seconds = Math.max(1, Math.min(untilMs, sim.windowEndMs) - sim.windowStartMs) / 1000;
  // The same hit many times, such as auto-attacks, only has to be worked out once.
  const kinds = new Map<string, { n: number; outcomes: { p: number; dps: number; crit: boolean; direct: boolean }[]; crit: boolean; direct: boolean }>();
  let average = 0, variance = 0;
  for (const h of landedHits(sim, untilMs)) for (const share of h.roll.each) {
    const { base, crit, direct } = h.roll, key = [base * share, ...crit, ...direct].join();
    const old = kinds.get(key);
    const outcomes = old?.outcomes ?? [false, true].flatMap((c) => [false, true].map((d) => ({ p: (c ? crit[0] : 1 - crit[0]) * (d ? direct[0] : 1 - direct[0]), dps: (base * share * (c ? crit[1] : 1) * (d ? direct[1] : 1)) / seconds, crit: c, direct: d }))).filter((o) => o.p > 0);
    kinds.set(key, { n: (old?.n ?? 0) + 1, outcomes, crit: crit[0] > 0 && crit[0] < 1, direct: direct[0] > 0 && direct[0] < 1 });
    const mean = outcomes.reduce((s, o) => s + o.p * o.dps, 0);
    average += mean;
    variance += outcomes.reduce((s, o) => s + o.p * o.dps ** 2 * (1 + VARIATION ** 2 / 3), 0) - mean ** 2;
  }
  if (!kinds.size) return null;
  const sd = Math.sqrt(variance), from = average - WIDTH_SD * sd, step = (2 * WIDTH_SD * sd) / (POINTS - 1), span = 2 * WIDTH_SD * sd * 1.5;
  // Fourier series around the average. The terms shrink to nothing quickly once there are a few hits.
  const terms: { t: number; all: Complex; crits: Complex; directs: Complex }[] = [];
  for (let k = 1; k <= 600; k++) {
    const t = (2 * Math.PI * k) / span;
    let size = 0, angle = -t * average;
    const crits: Complex = [0, 0], directs: Complex = [0, 0];
    for (const { n, outcomes, crit, direct } of kinds.values()) {
      let re = 0, im = 0;
      const c: Complex = [0, 0], d: Complex = [0, 0];
      for (const o of outcomes) { const x = t * o.dps * VARIATION, w = o.p * (x ? Math.sin(x) / x : 1); const a = w * Math.cos(t * o.dps), b = w * Math.sin(t * o.dps); re += a; im += b; if (o.crit) { c[0] += a; c[1] += b; } if (o.direct) { d[0] += a; d[1] += b; } }
      size += n * Math.log(Math.hypot(re, im) + 1e-300);
      angle += n * Math.atan2(im, re);
      // The part of this hit's curve where it was a critical (or direct) hit.
      const share = (part: Complex, sum: Complex) => { const q = re * re + im * im || 1e-300; sum[0] += (n * (part[0] * re + part[1] * im)) / q; sum[1] += (n * (part[1] * re - part[0] * im)) / q; };
      if (crit) share(c, crits);
      if (direct) share(d, directs);
    }
    if (size < -28) break;
    const all: Complex = [Math.exp(size) * Math.cos(angle), Math.exp(size) * Math.sin(angle)], times = (x: Complex): Complex => [x[0] * all[0] - x[1] * all[1], x[0] * all[1] + x[1] * all[0]];
    terms.push({ t, all, crits: times(crits), directs: times(directs) });
  }
  const dps = Array.from({ length: POINTS }, (_, i) => from + i * step);
  const curve = (which: "all" | "crits" | "directs", start: number) => dps.map((x) => { let v = start / 2; for (const term of terms) { const a = term.t * (x - average), [re, im] = term[which]; v += re * Math.cos(a) + im * Math.sin(a); } return (2 * v) / span; });
  const raw = curve("all", 1).map((v) => Math.max(0, v)), peak = Math.max(...raw);
  const lucky = (which: "crit" | "direct"): Lucky => {
    let of = 0, usual = 0;
    for (const k of kinds.values()) if (k[which]) { of += k.n; usual += k.n * k.outcomes.reduce((s, o) => s + (o[which] ? o.p : 0), 0); }
    // Far from the average there is next to nothing to divide by, so the last good value carries on.
    const at = curve(`${which}s`, usual).map((v, i) => (raw[i]! > peak * 1e-4 ? Math.max(0, Math.min(of, v / raw[i]!)) : NaN));
    const mid = Math.floor(POINTS / 2);
    for (let i = mid; i < POINTS; i++) if (Number.isNaN(at[i])) at[i] = at[i - 1] ?? usual;
    for (let i = mid; i >= 0; i--) if (Number.isNaN(at[i])) at[i] = at[i + 1] ?? usual;
    return { of, usual, at };
  };
  const below = [0];
  for (let i = 1; i < POINTS; i++) below.push(below[i - 1]! + ((raw[i - 1]! + raw[i]!) / 2) * step);
  const all = below.at(-1)!;
  return { average, sd, dps, density: raw.map((v) => v / all), below: below.map((v) => v / all), crits: lucky("crit"), directs: lucky("direct") };
}

const between = (xs: number[], ys: number[], x: number) => {
  if (x <= xs[0]!) return ys[0]!;
  const i = xs.findIndex((v) => v >= x);
  if (i < 0) return ys.at(-1)!;
  const a = xs[i - 1]!, b = xs[i]!;
  return ys[i - 1]! + (ys[i]! - ys[i - 1]!) * (b > a ? (x - a) / (b - a) : 1);
};
/** The DPS that is better than this share of pulls (0 to 1). */
export const dpsAt = (s: Spread, share: number) => between(s.below, s.dps, share);
/** The share of pulls (0 to 1) that do less than this. */
export const shareBelow = (s: Spread, dps: number) => between(s.dps, s.below, dps);
export const luckyAt = (s: Spread, which: "crits" | "directs", dps: number) => between(s.dps, s[which].at, dps);
export const densityAt = (s: Spread, dps: number) => (dps < s.dps[0]! || dps > s.dps.at(-1)! ? 0 : between(s.dps, s.density, dps));
/** How often `a` does more than `b`, each with its own luck. */
export const beats = (a: Spread, b: Spread) => {
  let win = 0;
  for (let i = 1; i < a.dps.length; i++) win += (a.below[i]! - a.below[i - 1]!) * shareBelow(b, (a.dps[i]! + a.dps[i - 1]!) / 2);
  return win;
};

export interface Odds { got: number; expected: number; /** The share of pulls (0 to 1) with this many or more, or this many or fewer if it's below the average. */ share: number; more: boolean }
/** How lucky a plan is with one kind of proc. */
export function procOdds(chances: Chance[]): Odds | null {
  const tries = new Map<number, number>();
  for (const c of chances) tries.set(c.p, (tries.get(c.p) ?? 0) + c.tries);
  if (!tries.size) return null;
  // The chance of each count, one try at a time.
  let count = [1];
  for (const [p, n] of tries) for (let i = 0; i < Math.round(n); i++) {
    const next = new Array<number>(count.length + 1).fill(0);
    count.forEach((v, k) => { next[k]! += v * (1 - p); next[k + 1]! += v * p; });
    count = next;
  }
  const got = chances.reduce((n, c) => n + c.got, 0), expected = chances.reduce((n, c) => n + c.p * c.tries, 0), more = got >= expected - 1e-6, near = Math.round(got);
  return { got, expected, more, share: Math.min(1, count.reduce((n, v, k) => n + ((more ? k >= near : k <= near) ? v : 0), 0)) };
}
