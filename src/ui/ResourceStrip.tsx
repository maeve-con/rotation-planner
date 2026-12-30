import { memo } from "react";
import { gaugeLabel, type SimResult } from "../engine/simulate";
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

/** Gauges drawn along the top of a row like automation curves. They start at the info panel: nothing changes before the first action, so that part is flat. */
export const ResourceStrip = memo(function ResourceStrip({ job, sim, x, width }: { job: JobData; sim: SimResult; x: (ms: number) => number; width: number }) {
  if (!sim.steps.length) return null;
  const end = x(sim.lastActionEndMs);
  const line = (id: string, max: number) => {
    const y = (v: number) => (2 + (1 - v / max) * (H - 4)).toFixed(1);
    let d = "";
    for (const p of sim.gaugeLog[id] ?? []) {
      if (x(p.ms) > end) break;
      d += d ? `H${x(p.ms).toFixed(1)}V${y(p.value)}` : `M0 ${y(p.value)}`;
    }
    return `${d}H${end.toFixed(1)}`;
  };
  return (
    <svg className="strip" width={width} height={H} aria-hidden="true">
      {job.gauges.filter((g) => g.graph !== false).map((g) => {
        const d = line(g.id, g.highest ?? g.max);
        return <g key={g.id} className="res" style={{ color: g.color }}>{g.id !== "mp" && <path className="fill" d={`${d}V${H}H0Z`} />}<path className="edge" d={d} /></g>;
      })}
    </svg>
  );
});
