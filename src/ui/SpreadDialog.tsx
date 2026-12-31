import { useMemo, useRef, useState } from "react";
import { beats, densityAt, dpsAt, dpsSpread, luckyAt, shareBelow, type Lucky, type Spread } from "../engine/luck";
import type { SimResult } from "../engine/simulate";
import { Dialog } from "./Dialog";
import { percent } from "./Luck";

const W = 700, H = 268, SIDE = 14, TOP = 46, BASE = H - 26;
/** The other rows. Told apart by the line, because colour belongs to skills. */
const DASHES = ["7 4", "2 3", "12 3 2 3"];
const n = (v: number) => Math.round(v).toLocaleString();
const niceStep = (range: number) => { const p = 10 ** Math.floor(Math.log10(range / 5)), m = range / 5 / p; return (m > 5 ? 10 : m > 2 ? 5 : m > 1 ? 2 : 1) * p; };

/** The chance of each DPS for a row, with a line to drag along it. */
export function SpreadDialog({ rows, rowId, untilMs, procs, onClose }: { rows: { id: string; label: string; sim: SimResult }[]; rowId: string; untilMs: number; procs: boolean; onClose: () => void }) {
  const all = useMemo(() => rows.flatMap((r) => { const s = dpsSpread(r.sim, untilMs); return s ? [{ id: r.id, label: r.label, s }] : []; }), [rows, untilMs]);
  const main = all.find((r) => r.id === rowId), rest = all.filter((r) => r !== main);
  const [picked, setPicked] = useState<number | null>(null);
  const svg = useRef<SVGSVGElement>(null);
  if (!main) return <Dialog title="DPS spread" onClose={onClose}><p>Nothing in this row does damage yet.</p></Dialog>;
  const s = main.s, from = Math.min(...all.map((r) => dpsAt(r.s, 0.0005))), to = Math.max(...all.map((r) => dpsAt(r.s, 0.9995))), top = Math.max(...all.flatMap((r) => r.s.density));
  const at = Math.max(from, Math.min(to, picked ?? s.average));
  const x = (v: number) => SIDE + ((v - from) / (to - from)) * (W - 2 * SIDE), y = (d: number) => BASE - (d / top) * (BASE - TOP);
  const xs = Array.from({ length: 241 }, (_, i) => from + ((to - from) * i) / 240);
  const line = (c: Spread, list = xs) => list.map((v, i) => `${i ? "L" : "M"}${x(v).toFixed(1)} ${y(densityAt(c, v)).toFixed(1)}`).join("");
  const area = (a: number, b: number) => { const lo = Math.max(from, a), hi = Math.min(to, b), list = [lo, ...xs.filter((v) => v > lo && v < hi), hi]; return `${line(s, list)}L${x(hi).toFixed(1)} ${BASE}L${x(lo).toFixed(1)} ${BASE}Z`; };
  const step = niceStep(to - from), ticks: number[] = [];
  for (let v = Math.ceil(from / step) * step; v <= to; v += step) ticks.push(v);
  const drag = (e: React.PointerEvent) => { const b = svg.current!.getBoundingClientRect(); setPicked(Math.max(from, Math.min(to, from + ((((e.clientX - b.left) / b.width) * W - SIDE) / (W - 2 * SIDE)) * (to - from)))); };
  const order = [main, ...rest], more = 1 - shareBelow(s, at), sigma = (at - s.average) / s.sd;
  const swatch = (i: number) => <svg width="26" height="10" aria-hidden="true"><path d="M1 5H25" className={i ? "curve other" : "curve"} strokeDasharray={i ? DASHES[i - 1] : undefined} /></svg>;
  const lucky = (name: string, which: "crits" | "directs", l: Lucky) => l.of > 0 && (
    <div><dt>{name}</dt><dd>{((luckyAt(s, which, at) / l.of) * 100).toFixed(1)}%<small>usually {((l.usual / l.of) * 100).toFixed(1)}%</small></dd></div>
  );
  return (
    <Dialog title={`DPS spread: ${main.label}`} onClose={onClose}>
      <dl className="spread-now" aria-live="polite">
        <div><dt>DPS</dt><dd>{n(at)}<small>{Math.abs(sigma) < 0.05 ? "the average" : `${sigma > 0 ? "+" : "−"}${Math.abs(sigma).toFixed(1)}σ`}</small></dd></div>
        <div><dt>{more <= 0.5 ? "Pulls that do more" : "Pulls that do less"}</dt><dd>{percent(more <= 0.5 ? more : 1 - more)}</dd></div>
        {lucky("Critical hits", "crits", s.crits)}{lucky("Direct hits", "directs", s.directs)}
      </dl>
      <div className="spread-chart">
        <svg ref={svg} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Chance of each DPS. The average is ${n(s.average)}. The table below has the numbers.`}
          onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); drag(e); }} onPointerMove={(e) => { if (e.buttons & 1) drag(e); }}>
          <rect width={W} height={H} fill="transparent" />
          {ticks.map((v) => <g key={v} className="axis"><line x1={x(v)} x2={x(v)} y1={BASE} y2={BASE + 4} /><text x={x(v)} y={BASE + 18} textAnchor="middle">{n(v)}</text></g>)}
          <path className="under" d={area(from, to)} /><path className="one-sigma" d={area(s.average - s.sd, s.average + s.sd)} />
          {[-3, -2, -1, 0, 1, 2, 3].map((k) => { const v = s.average + k * s.sd; return v > from && v < to && <g key={k} className={k ? "sigma" : "sigma mean"}><line x1={x(v)} x2={x(v)} y1={TOP - 22} y2={BASE} /><text x={x(v)} y={TOP - 28} textAnchor="middle">{k ? `${k > 0 ? "+" : "−"}${Math.abs(k)}σ` : "Average"}</text></g>; })}
          <line className="base" x1={SIDE} x2={W - SIDE} y1={BASE} y2={BASE} />
          {rest.map((r, i) => <path key={r.id} className="curve other" strokeDasharray={DASHES[i]} d={line(r.s)} />)}
          <path className="curve" d={line(s)} />
          <g className="scrub"><line x1={x(at)} x2={x(at)} y1={TOP - 14} y2={BASE} /><circle cx={x(at)} cy={y(densityAt(s, at))} r="6" /></g>
        </svg>
        <input type="range" min={from} max={to} step={(to - from) / 500} value={at} aria-label="DPS to look at" aria-valuetext={`${n(at)} DPS. ${percent(more)} of pulls do more`} onChange={(e) => setPicked(+e.target.value)} />
      </div>
      <table className="spread-table">
        <thead><tr><th>Row</th><th>Unlucky (1 in 10)</th><th>Average</th><th>Lucky (1 in 10)</th><th title="Standard deviation">1σ</th>{rest.length > 0 && <th>Beats {main.label}</th>}</tr></thead>
        <tbody>{order.map((r, i) => <tr key={r.id}><th>{swatch(i)}{r.label}</th><td>{n(dpsAt(r.s, 0.1))}</td><td>{n(r.s.average)}</td><td>{n(dpsAt(r.s, 0.9))}</td><td>{n(r.s.sd)}</td>{rest.length > 0 && <td>{i ? percent(beats(r.s, main.s)) : ""}</td>}</tr>)}</tbody>
      </table>
      <p className="note">{percent(shareBelow(s, s.average + s.sd) - shareBelow(s, s.average - s.sd))} of pulls land in the shaded part, within 1σ (one standard deviation) of the average. Every pull uses the same skills. Only critical hits, direct hits and the 5% each hit varies by are left to chance.{procs && " Procs stay as you planned them."}</p>
    </Dialog>
  );
}
