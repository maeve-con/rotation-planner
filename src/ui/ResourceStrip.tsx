import { memo, useState } from "react";
import { formatTime, gaugeLabel, type SimResult } from "../engine/simulate";
import type { JobData } from "../engine/types";

export const GRAPH_H = 32;
const H = GRAPH_H;

/** Names for the lines. Sits in the row's info panel, so it stays put while the timeline scrolls. */
export const ResourceLegend = memo(function ResourceLegend({ job }: { job: JobData }) {
  return (
    <div className="legend" aria-hidden="true">
      {job.gauges.filter((g) => g.graph !== false).map((g) => <span key={g.id} style={{ color: g.color }}>{g.short ?? gaugeLabel(g.id)}</span>)}
    </div>
  );
});

/** Gauges drawn along the top of a row like automation curves. They start at the info panel: nothing changes before the first action, so that part is flat. Point at it to read the values. */
export const ResourceStrip = memo(function ResourceStrip({ job, sim, x, msAt, width }: { job: JobData; sim: SimResult; x: (ms: number) => number; /** The moment at a distance from the left of the lane. */ msAt: (px: number) => number; width: number }) {
  const [hover, setHover] = useState<{ ms: number; flip: boolean } | null>(null);
  if (!sim.steps.length) return null;
  const end = x(sim.lastActionEndMs), shown = job.gauges.filter((g) => g.graph !== false);
  const y = (v: number, max: number) => 2 + (1 - v / max) * (H - 4);
  const line = (id: string, max: number) => {
    let d = "";
    for (const p of sim.gaugeLog[id] ?? []) {
      if (x(p.ms) > end) break;
      d += d ? `H${x(p.ms).toFixed(1)}V${y(p.value, max).toFixed(1)}` : `M0 ${y(p.value, max).toFixed(1)}`;
    }
    return `${d}H${end.toFixed(1)}`;
  };
  const valueAt = (id: string, ms: number) => { const log = sim.gaugeLog[id] ?? []; return (log.findLast((p) => p.ms <= ms) ?? log[0])?.value ?? 0; };
  const at = hover && Math.min(hover.ms, sim.lastActionEndMs);
  return (
    <>
      <svg className="strip" width={width} height={H} aria-hidden="true">
        {shown.map((g) => {
          const max = g.highest ?? g.max, d = line(g.id, max);
          return <g key={g.id} className="res" style={{ color: g.color }}>{g.id !== "mp" && <path className="fill" d={`${d}V${H}H0Z`} />}<path className="edge" d={d} /></g>;
        })}
        {at !== null && <line className="strip-at" x1={x(at)} x2={x(at)} y1={0} y2={H} />}
        {at !== null && shown.map((g) => <circle key={g.id} className="strip-dot" cx={x(at)} cy={y(valueAt(g.id, at), g.highest ?? g.max)} r={3.5} fill={g.color} />)}
      </svg>
      {/* Presses go through to the lane, so clicking and dragging here still work. */}
      <div className="strip-hit" style={{ width: end }} onPointerLeave={() => setHover(null)} onPointerDown={() => setHover(null)}
        onPointerMove={(e) => {
          if (e.buttons) return;
          const room = e.currentTarget.closest(".timeline")!.getBoundingClientRect().right - e.clientX;
          setHover({ ms: msAt(e.clientX - e.currentTarget.getBoundingClientRect().left), flip: room < 110 + shown.length * 90 });
        }} />
      {at !== null && (
        <div className={hover!.flip ? "strip-tip flip" : "strip-tip"} style={{ left: x(at) }}>
          <b>{formatTime(at, 1)}</b>
          {shown.map((g) => <span key={g.id}><i style={{ background: g.color }} />{gaugeLabel(g.id)} <b>{valueAt(g.id, at).toLocaleString("en-US", { maximumFractionDigits: 1 })}</b></span>)}
        </div>
      )}
    </>
  );
});
