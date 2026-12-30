import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { cleaveWindows, downtimes, formatTime, type SimResult, type Totals } from "../engine/simulate";
import { MAX_ROWS, type Fight, type JobData, type Plan, type Row } from "../engine/types";
import type { Selection } from "./App";
import { Icon } from "./Icon";
import { BAR_H, BuffBars, packBars } from "./BuffBars";
import { ResourceLegend, ResourceStrip } from "./ResourceStrip";
import { iconFor } from "./icons";
import type { TipContent } from "./Tooltip";

export const SKILL_MIME = "application/x-rp-skill";
const STEPS_MIME = "application/x-rp-steps";
const PAD_PX = 24;
/** Width of the row headings. Matches --head-w in styles.css. */
const HEAD = 232;

interface Props {
  job: JobData; plan: Plan; fight: Fight; sims: SimResult[]; sums: Totals[]; untilMs: number; zoom: number; sel: Selection;
  gearName: (r: Row) => string;
  tip: (c: TipContent) => object;
  onZoom: (z: number) => void;
  onSelect: (s: Selection) => void;
  onDropSkill: (r: Row, index: number, actionId: string) => void;
  onMove: (r: Row, ids: Set<string>, index: number) => void;
  onGear: (r: Row) => void;
  onRename: (r: Row, label: string) => void;
  onPrepull: (r: Row, ms: number) => void;
  onDuplicate: (r: Row) => void;
  onRemoveRow: (r: Row) => void;
  onAddRow: () => void;
}

export function Timeline(p: Props) {
  const { fight, plan, zoom } = p;
  const scroller = useRef<HTMLDivElement>(null);
  const [dropAt, setDropAt] = useState<{ rowId: string; index: number } | null>(null);
  const start = p.sims[0]!.windowStartMs;
  const end = p.sims[0]!.windowEndMs;
  const from = start - (plan.focus ? 0 : Math.max(5000, ...plan.rows.map((r) => r.prepullMs)));
  const x = (ms: number) => PAD_PX + ((ms - from) / 1000) * zoom;
  const width = x(end) + PAD_PX * 4;
  const down = downtimes(fight, start, end);
  const cleave = cleaveWindows(fight, start, end);

  // Ctrl+wheel zooms around the pointer.
  const anchor = useRef<{ ms: number; px: number } | null>(null);
  useEffect(() => {
    const el = scroller.current!;
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      const px = e.clientX - el.getBoundingClientRect().left - HEAD;
      anchor.current = { px, ms: from + ((el.scrollLeft + px - PAD_PX) / zoom) * 1000 };
      p.onZoom(Math.round(Math.max(3, Math.min(70, zoom * (e.deltaY < 0 ? 1.15 : 0.87)))));
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  });
  useLayoutEffect(() => {
    if (anchor.current) scroller.current!.scrollLeft = x(anchor.current.ms) - anchor.current.px;
    anchor.current = null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zoom]);

  // Keep the spot being edited in view.
  const ri = plan.rows.findIndex((r) => r.id === p.sel.rowId);
  const caretMs = caretTime(p.sims[ri]!, p.sel.caret, from);
  useEffect(() => {
    const el = scroller.current!;
    const at = x(caretMs);
    const visible = el.clientWidth - HEAD;
    if (at < el.scrollLeft + 20 || at > el.scrollLeft + visible - 60) el.scrollTo({ left: at - visible * 0.6 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [caretMs, p.sel.rowId]);

  const weaveSize = Math.max(18, Math.min(WEAVE_MAX, zoom * 0.68));
  const ticks: { ms: number; label: boolean }[] = [];
  for (let t = Math.ceil(from / 5000) * 5000; t <= end; t += 5000) {
    const label = t % 30_000 === 0;
    if (label || zoom >= 6) ticks.push({ ms: t, label });
  }

  const indexAt = (rowIndex: number, clientX: number, lane: Element) => {
    const ms = from + ((clientX - lane.getBoundingClientRect().left - PAD_PX) / zoom) * 1000;
    const steps = p.sims[rowIndex]!.steps;
    let i = 0;
    steps.forEach((s, n) => {
      const mid = s.pressMs + (s.recastMs ? s.recastMs / 2 : 200);
      if (mid <= ms) i = n + 1;
    });
    return i;
  };

  return (
    <div className="timeline" ref={scroller}>
      <div className={cleave.length ? "ruler has-cleave" : "ruler"} style={{ width: width + HEAD }}>
        <div className="corner">
          <strong>{fight.name}</strong>
          {fight.provisional && <span className="warn-text">Placeholder times</span>}
        </div>
        <div className="track">
          {fight.phases.map((f, i) => f.endMs > start && f.startMs < end && (
            <div key={f.id} className={`phase p${i % 2}`} style={{ left: x(Math.max(f.startMs, start)), width: ((Math.min(f.endMs, end) - Math.max(f.startMs, start)) / 1000) * zoom }}>
              <span>{f.name}</span>
            </div>
          ))}
          {down.map((d) => <div key={d.startMs} className="gone" style={{ left: x(d.startMs), width: ((d.endMs - d.startMs) / 1000) * zoom }} title={`Nothing to hit: ${formatTime(d.startMs)} to ${formatTime(d.endMs)}`} />)}
          {cleave.map((c) => ({ ...c, w: ((c.endMs - c.startMs) / 1000) * zoom })).map((c) => (
            <div key={c.startMs} className="cleave" style={{ left: x(c.startMs), width: c.w }} title={`${c.enemies} enemies can be hit: ${formatTime(c.startMs)} to ${formatTime(c.endMs)}`}>{c.w >= 70 && <span>{c.enemies} targets</span>}</div>
          ))}
          {fight.bossCasts.map((c, i) => c.startMs >= start && c.startMs < end && (
            <div key={i} className="boss-cast" style={{ left: x(c.startMs), width: Math.max(3, ((c.endMs - c.startMs) / 1000) * zoom) }} title={`${c.name}, ${formatTime(c.startMs, 1)}`}>{c.name}</div>
          ))}
          {ticks.map((t) => (
            <div key={t.ms} className={t.label ? "tick major" : "tick"} style={{ left: x(t.ms) }}>{t.label && <span>{t.ms === 0 ? "Pull" : formatTime(t.ms)}</span>}</div>
          ))}
        </div>
      </div>

      {plan.rows.map((r, i) => {
        const sim = p.sims[i]!, sum = p.sums[i]!, first = p.sums[0]!;
        const active = r.id === p.sel.rowId;
        const delta = i && first.dps && r.steps.length ? (sum.dps / first.dps - 1) * 100 : null;
        const drop = (e: React.DragEvent) => {
          e.preventDefault();
          setDropAt(null);
          const index = indexAt(i, e.clientX, e.currentTarget);
          const skill = e.dataTransfer.getData(SKILL_MIME);
          if (skill) return p.onDropSkill(r, index, skill);
          const moved = e.dataTransfer.getData(STEPS_MIME);
          if (!moved) return;
          const { rowId, ids } = JSON.parse(moved) as { rowId: string; ids: string[] };
          if (rowId === r.id) p.onMove(r, new Set(ids), index);
        };
        const low = lowWeaves(sim, p.job);
        const { bars, lanes } = packBars(p.job, sim);
        const caret = dropAt?.rowId === r.id ? dropAt.index : active ? p.sel.caret : null;
        return (
          <section key={r.id} className={active ? "row active" : "row"} style={{ width: width + HEAD, height: BARS_TOP + lanes * BAR_H + 5 }} aria-label={r.label}>
            <div className="row-head">
              <div className="row-title">
                <input value={r.label} maxLength={60} aria-label="Row name" onChange={(e) => p.onRename(r, e.target.value)} />
                <button className="icon small" title="Duplicate this row" aria-label={`Duplicate ${r.label}`} disabled={plan.rows.length >= MAX_ROWS} onClick={() => p.onDuplicate(r)}><Icon name="copy" /></button>
                <button className="icon small" title={plan.rows.length > 1 ? "Remove this row" : "Clear this row"} aria-label={`Remove ${r.label}`} onClick={() => p.onRemoveRow(r)}><Icon name="close" /></button>
              </div>
              <div className="stats">
                <b title="Estimated damage per second">{Math.round(sum.dps).toLocaleString()}<small>DPS</small></b>
                {delta !== null && <em className={delta >= 0 ? "up" : "down"} title={`Compared with ${plan.rows[0]!.label}`}>{delta >= 0 ? "+" : ""}{delta.toFixed(2)}%</em>}
              </div>
              <div className="sub-stats"><span><b>{sum.pps.toFixed(1)}</b> PPS</span><span><b>{Math.round(sum.potency).toLocaleString()}</b> potency</span></div>
              <div className="flags">
                {sum.ghosted > 0 && <span className="ghost">{sum.ghosted} ghosted</span>}
                {sum.lostTicks > 0 && <span className="ghost">{sum.lostTicks} tick{sum.lostTicks > 1 ? "s" : ""} lost</span>}
                {sum.lostPetHits > 0 && <span className="ghost" title="The pet had nothing to hit, or left before getting to them">{sum.lostPetHits} pet hit{sum.lostPetHits > 1 ? "s" : ""} lost</span>}
                {sum.clipMs > 0 && <span className="warn-text">{(sum.clipMs / 1000).toFixed(1)}s clipped</span>}
                {r.steps.length > 0 && sum.gcdUptimePct < 99.5 && <span>GCD rolling {sum.gcdUptimePct.toFixed(0)}%</span>}
              </div>
              <div className="row-foot">
                {/* The usual case (following the plan) stays quiet. Only a row that differs stands out. */}
                <button className={r.gearSetId ? "gear own" : "gear"} onClick={() => p.onGear(r)} title={r.gearSetId ? `This row uses its own gear: ${p.gearName(r)}` : `Follows the plan: ${p.gearName(r)}`}>
                  {r.gearSetId ? `≠ ${p.gearName(r)}` : "Plan gear"}
                </button>
                {!plan.focus && (
                  <label title="How long before the pull this row starts">Prepull
                    <input type="number" min={0} max={30} step={0.5} value={r.prepullMs / 1000} onChange={(e) => p.onPrepull(r, Math.round(Math.max(0, Math.min(30, +e.target.value)) * 1000))} />s
                  </label>
                )}
              </div>
              <ResourceLegend job={p.job} />
            </div>
            <div className="lane"
              onClick={(e) => { if (!(e.target as Element).closest(".block, .pet-act")) p.onSelect({ rowId: r.id, ids: new Set(), caret: indexAt(i, e.clientX, e.currentTarget) }); }}
              onDragOver={(e) => {
                const isSkill = e.dataTransfer.types.includes(SKILL_MIME);
                if (!isSkill && !e.dataTransfer.types.includes(STEPS_MIME)) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = isSkill ? "copy" : "move";
                const index = indexAt(i, e.clientX, e.currentTarget);
                if (dropAt?.rowId !== r.id || dropAt.index !== index) setDropAt({ rowId: r.id, index });
              }}
              onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDropAt(null); }}
              onDrop={drop}
            >
              {ticks.map((t) => <div key={t.ms} className={t.label ? "line major" : "line"} style={{ left: x(t.ms) }} />)}
              {down.map((d) => <div key={d.startMs} className="gone" style={{ left: x(d.startMs), width: ((d.endMs - d.startMs) / 1000) * zoom }} />)}
              {cleave.map((c) => <div key={c.startMs} className="cleave" style={{ left: x(c.startMs), width: ((c.endMs - c.startMs) / 1000) * zoom }} />)}
              <ResourceStrip job={p.job} sim={sim} x={x} width={width} />
              <BuffBars job={p.job} bars={bars} endMs={sim.lastActionEndMs} x={x} top={BARS_TOP} onPick={(id) => p.onSelect({ rowId: r.id, ids: new Set([id]), caret: sim.steps.findIndex((s) => s.stepId === id) + 1 })} />
              {sim.steps.map((s, n) => {
                const a = p.job.actions.find((y) => y.id === s.actionId);
                const mine = sim.hits.filter((h) => h.stepId === s.stepId);
                // A DoT or pet that loses only some of its hits isn't faded.
                const pet = sim.pets.find((y) => y.stepId === s.stepId)?.actions.filter((y) => y.potency);
                const ghosted = mine.some((h) => h.ghosted && h.kind === "direct") || (mine.length > 0 && mine.every((h) => h.ghosted)) || !!pet?.every((y) => y.lost);
                const gcd = a?.kind === "gcd";
                const w = gcd && !s.problem ? (s.recastMs / 1000) * zoom - 1 : gcd ? 32 : weaveSize;
                const isLow = low.has(s.stepId), drop = isLow ? WEAVE_STEP : 0;
                const icon = a && iconFor(a);
                const cls = ["block", icon && "has-icon", gcd ? "gcd" : "ogcd", !gcd && w < 26 && "small", `t-${a?.tone ?? "utility"}`, p.sel.ids.has(s.stepId) && active && "sel", s.problem && "broken", ghosted && "ghosted", s.warnings.length > 0 && "warned"];
                return (
                  <button key={s.stepId} className={cls.filter(Boolean).join(" ")} style={gcd ? { left: x(s.pressMs), width: w } : { left: x(s.pressMs), width: w, height: w, top: WEAVE_TOP + drop, zIndex: isLow ? 4 : 5, "--stem": `${drop + 6}px` } as React.CSSProperties} draggable
                    aria-label={`${a?.name ?? s.actionId} at ${formatTime(s.pressMs, 1)}${s.problem ? `. ${s.problem.text}` : ""}`}
                    {...(a ? p.tip({ action: a, rowId: r.id, result: s, hits: sim.hits.filter((h) => h.stepId === s.stepId) }) : {})}
                    aria-pressed={p.sel.ids.has(s.stepId)}
                    onClick={(e) => {
                      const ids = new Set(e.ctrlKey && active ? p.sel.ids : []);
                      if (e.shiftKey && active && p.sel.ids.size) {
                        const at = sim.steps.findIndex((y) => p.sel.ids.has(y.stepId));
                        sim.steps.slice(Math.min(at, n), Math.max(at, n) + 1).forEach((y) => ids.add(y.stepId));
                      } else if (e.ctrlKey && ids.has(s.stepId)) ids.delete(s.stepId);
                      else ids.add(s.stepId);
                      p.onSelect({ rowId: r.id, ids, caret: n + 1 });
                    }}
                    onDragStart={(e) => {
                      const ids = active && p.sel.ids.has(s.stepId) ? [...p.sel.ids] : [s.stepId];
                      e.dataTransfer.setData(STEPS_MIME, JSON.stringify({ rowId: r.id, ids }));
                      e.dataTransfer.effectAllowed = "move";
                    }}
                  >
                    {icon && w >= 9 && <img src={icon} alt="" draggable={false} />}
                    {icon ? gcd && w > 118 && <span>{a!.name}</span> : w > 14 && (gcd && w > 96 ? a!.name : a?.short ?? "?")}
                    {s.clipMs > 0 && <i className="clip" style={{ width: (s.clipMs / 1000) * zoom }} />}
                  </button>
                );
              })}
              {sim.hits.filter((h) => h.ghosted && h.kind !== "auto").map((h, n) => <i key={n} className="ghost-mark" style={{ left: x(h.impactMs) }} title={h.kind === "tick" ? `${h.name} lost: the boss is gone or the phase changed` : `${h.name} would land here, but nothing can be hit`} />)}
              {caret !== null && <i className="caret" style={{ left: x(caretTime(sim, caret, from)) }} />}
              {active && !r.steps.length && <p className="hint">Click a skill below to add it here, or drag it onto the timeline.</p>}
            </div>
          </section>
        );
      })}
      {plan.rows.length < MAX_ROWS && (
        <button className="add-row" onClick={p.onAddRow} aria-label="Add a blank row" title="Add a blank row"><Icon name="plus" /></button>
      )}
    </div>
  );
}

/** Where weaves start, under the GCDs. Matches .block.gcd in styles.css. */
const WEAVE_TOP = 94;
const WEAVE_MAX = 28;
/** How much lower every second weave sits. */
const WEAVE_STEP = WEAVE_MAX + 3;
/** Fixed, so nothing moves up or down when you zoom. */
const BARS_TOP = WEAVE_TOP + WEAVE_STEP + WEAVE_MAX + 5;

/** Weaves alternate high and low, starting high after every GCD. */
export function lowWeaves(sim: SimResult, job: JobData): Set<string> {
  const low = new Set<string>();
  let n = 0;
  for (const s of sim.steps) {
    if (job.actions.find((a) => a.id === s.actionId)?.kind === "gcd") n = 0;
    else if (n++ % 2) low.add(s.stepId);
  }
  return low;
}

/** Where the next inserted action would go. */
function caretTime(sim: SimResult, index: number, from: number): number {
  const next = sim.steps[index];
  if (next) return next.pressMs;
  const last = sim.steps[index - 1];
  return last ? Math.max(last.freeMs, last.recastMs ? last.pressMs + 700 : 0) : Math.max(from, sim.windowStartMs);
}
