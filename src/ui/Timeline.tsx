import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { cleaveWindows, cooldownKey, downtimes, formatTime, type SimResult, type Totals } from "../engine/simulate";
import { type ActionDef, MAX_ROWS, type Fight, type JobData, type Plan, type Row } from "../engine/types";
import type { Selection } from "./App";
import { Icon } from "./Icon";
import { BAR_H, BuffBars, packBars } from "./BuffBars";
import { PARTY_MIME, PartyBars, packParty, roundParty } from "./PartyBars";
import { ResourceLegend, ResourceStrip } from "./ResourceStrip";
import { MAX_ZOOM, MIN_ZOOM } from "./ZoomControl";
import { cooldownCheck, moveSlot, slotFor, type CooldownCheck } from "../engine/checks";
import type { Waste } from "../engine/waste";
import { LockIcon } from "./LockIcon";
import { iconFor } from "./icons";
import type { PartyTip, TipContent } from "./Tooltip";
import { NumberInput } from "./NumberInput";

export const SKILL_MIME = "application/x-rp-skill";
/** A drag's data can't be read until it's dropped, but its types can. So the skill is also in a type. */
export const skillType = (id: string) => `${SKILL_MIME}-${id}`;
/** How far behind the chain still counts as joining it. */
const SNAP_PX = 48;
const STEPS_MIME = "application/x-rp-steps";
const PAD_PX = 24;
/** Room for the block after the fight. */
const END_PX = 180;
/** Width of the row headings. Matches --head-w in styles.css. */
const HEAD = 232;

interface Props {
  job: JobData; plan: Plan; fight: Fight; sims: SimResult[]; sums: Totals[]; waste: Waste[]; untilMs: number; zoom: number; sel: Selection;
  gearName: (r: Row) => string;
  tip: (c: TipContent | PartyTip) => object;
  onZoom: (z: number) => void;
  onSelect: (s: Selection) => void;
  onDropSkill: (r: Row, index: number, actionId: string) => void;
  onDropSkillAt: (r: Row, ms: number, actionId: string) => void;
  onMenu: (r: Row, stepId: string, x: number, y: number) => void;
  /** Right-click on an empty part of a row. `free`: far enough from other actions to stand alone. */
  onLaneMenu: (r: Row, spot: { index: number; ms: number; free: boolean }, x: number, y: number) => void;
  onMove: (r: Row, ids: Set<string>, index: number) => void;
  onGear: (r: Row) => void; onSpread: (r: Row) => void; onWaste: (r: Row) => void; onClips: (r: Row) => void; onLost: (r: Row) => void;
  onRename: (r: Row, label: string) => void;
  onPrepull: (r: Row, ms: number) => void;
  onDuplicate: (r: Row) => void;
  onRemoveRow: (r: Row) => void;
  onAddRow: () => void;
  /** A party buff was dropped on a row, or moved along it. `id`: the use that's moved. */
  onPartyAt: (r: Row, buff: string, ms: number) => void; onPartyMove: (r: Row, id: string, ms: number) => void; onPartyRemove: (r: Row, id: string) => void;
  onPartyMenu: (r: Row, id: string, x: number, y: number) => void;
  /** An unsnapped action was dropped at a time. */
  onPutAt: (row: Row, ids: Set<string>, ms: number) => void;
}

export function Timeline(p: Props) {
  const { fight, plan, zoom } = p;
  const scroller = useRef<HTMLDivElement>(null);
  const [dropAt, setDropAt] = useState<{ rowId: string; index: number; free?: boolean; blocked?: CooldownCheck["blocked"] } | null>(null);
  /** Set while an unsnapped action is dragged. */
  const freeDrag = useRef<{ rowId: string; ids: Set<string>; action: ActionDef | undefined; grabMs: number; leadMs: number } | null>(null);
  /** What's being dragged along the chain. */
  const chainDrag = useRef<Set<string> | null>(null);
  /** The line that follows the pointer is moved directly, because redrawing every row on each move is slow. */
  const freeLine = useRef<HTMLElement>(null);
  const check = useRef<CooldownCheck | null>(null);
  const freeAt = useRef(0);
  const msAt = (clientX: number, lane: Element) => from + ((clientX - lane.getBoundingClientRect().left - PAD_PX) / zoom) * 1000;
  const freeMs = (r: Row, clientX: number, lane: Element) => {
    const d = freeDrag.current;
    const ms = Math.max(plan.focus ? start : -r.prepullMs, Math.min(end - 1000, d ? d.leadMs + msAt(clientX, lane) - d.grabMs : msAt(clientX, lane)));
    // Close to the pull means at the pull.
    return (Math.abs(ms) / 1000) * zoom < SNAP_PX ? 0 : ms;
  };
  const partyMs = (r: Row, clientX: number, lane: Element) => Math.max(plan.focus ? start : -r.prepullMs, Math.min(end - 1000, roundParty(msAt(clientX, lane))));
  /** A skill from the panel joins the chain when it's dropped on or close behind it. In empty time, or with Alt held, it goes where it's dropped. */
  const isFree = (rowIndex: number, ms: number, alt: boolean) => {
    if (alt) return true;
    const busy = p.sims[rowIndex]!.steps.filter((s) => s.pressMs <= ms).reduce((t, s) => Math.max(t, s.freeMs, s.pressMs + s.recastMs), Math.max(start, 0));
    return ((ms - busy) / 1000) * zoom > SNAP_PX;
  };
  const showFree = (rowIndex: number, r: Row, action: ActionDef | undefined, ignore: Set<string>, clientX: number, lane: Element) => {
    if (!dropAt?.free || dropAt.rowId !== r.id) {
      check.current = action ? cooldownCheck(p.job, p.sims[rowIndex]!, action, ignore, plan.focus?.initialState) : null;
      setDropAt({ rowId: r.id, index: 0, free: true, blocked: check.current?.blocked });
    }
    freeAt.current = freeMs(r, clientX, lane);
    drawFree();
  };
  const drawFree = () => {
    const line = freeLine.current, ms = freeAt.current;
    if (!line) return;
    const clash = check.current?.at(ms) ?? null;
    line.style.left = `${x(ms)}px`;
    line.classList.toggle("clash", !!clash);
    line.dataset.time = formatTime(ms, 1) + (!clash ? "" : clash.why === "before" ? `, on cooldown until ${formatTime(clash.readyMs, 1)}` : `, too soon before ${formatTime(clash.useMs, 1)}`);
  };
  const start = p.sims[0]!.windowStartMs;
  const end = p.sims[0]!.windowEndMs;
  // A focused section can start before 0:00 too: the first GCD goes off a little before the pull.
  const from = Math.min(start - (plan.focus ? 0 : Math.max(5000, ...plan.rows.map((r) => r.prepullMs))), ...p.sims.map((s) => Math.floor((s.steps[0]?.pressMs ?? start) / 1000) * 1000));
  const x = (ms: number) => PAD_PX + ((ms - from) / 1000) * zoom;
  // The end of the fight, not of a focused section. Times are typed in whole seconds, so allow one.
  const over = end > fight.durationMs - 1000;
  const width = x(end) + (over ? END_PX : PAD_PX * 4);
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
      p.onZoom(Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, zoom * (e.deltaY < 0 ? 1.15 : 0.87))));
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  });
  const view = useRef({ zoom, left: 0 });
  useLayoutEffect(() => {
    const el = scroller.current!, old = view.current;
    if (anchor.current) el.scrollLeft = x(anchor.current.ms) - anchor.current.px;
    // Zooming with the buttons keeps the middle of the screen in place, or the start if you're there.
    else if (old.zoom !== zoom && old.left > 0) {
      const middle = (el.clientWidth - HEAD) / 2;
      el.scrollLeft = x(from + ((old.left + middle - PAD_PX) / old.zoom) * 1000) - middle;
    }
    view.current = { zoom, left: el.scrollLeft };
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

  const actionOf = new Map(p.job.actions.map((a) => [a.id, a]));
  const weaveSize = Math.max(18, Math.min(WEAVE_MAX, zoom * 0.68));
  const ticks: { ms: number; label: boolean }[] = [];
  for (let t = Math.ceil(from / 5000) * 5000; t <= end; t += 5000) {
    const label = t % 30_000 === 0;
    if (label || zoom >= 6) ticks.push({ ms: t, label });
  }

  const indexAt = (rowIndex: number, clientX: number, lane: Element) => {
    const ms = msAt(clientX, lane);
    const steps = p.sims[rowIndex]!.steps;
    let i = 0;
    steps.forEach((s, n) => {
      const mid = s.pressMs + (s.recastMs ? s.recastMs / 2 : 200);
      if (mid <= ms) i = n + 1;
    });
    return i;
  };

  // ── Drag over empty space to select. The box is drawn directly, for the same reason as the line above. ──
  const boxed = useRef(false);
  const startBox = (e: React.PointerEvent<HTMLElement>, rowIndex: number, r: Row) => {
    const lane = e.currentTarget, el = scroller.current!, add = e.ctrlKey || e.shiftKey;
    const blocks = [...lane.querySelectorAll<HTMLElement>(".block")];
    const spot = (clientX: number, clientY: number) => { const b = lane.getBoundingClientRect(); return { x: clientX - b.left, y: Math.max(0, Math.min(b.height, clientY - b.top)) }; };
    const from0 = spot(e.clientX, e.clientY);
    let last = { x: e.clientX, y: e.clientY }, box: HTMLElement | null = null, frame = 0, inside = new Set<string>();
    const draw = () => {
      const to = spot(last.x, last.y);
      if (!box) {
        if (Math.hypot(to.x - from0.x, to.y - from0.y) < 5) return;
        boxed.current = true;
        if (!add) lane.classList.add("boxing");
        box = lane.appendChild(Object.assign(document.createElement("i"), { className: "select-box" }));
      }
      const l = Math.min(from0.x, to.x), t = Math.min(from0.y, to.y), w = Math.abs(to.x - from0.x), h = Math.abs(to.y - from0.y);
      Object.assign(box.style, { left: `${l}px`, top: `${t}px`, width: `${w}px`, height: `${h}px` });
      const b = box.getBoundingClientRect();
      inside = new Set();
      for (const k of blocks) {
        const c = k.getBoundingClientRect(), hit = c.left < b.right && c.right > b.left && c.top < b.bottom && c.bottom > b.top;
        k.classList.toggle("in-box", hit);
        if (hit) inside.add(k.dataset.step!);
      }
    };
    // Near the edge, the timeline scrolls along.
    const tick = () => {
      const b = el.getBoundingClientRect(), over = last.x > b.right - 40 ? last.x - (b.right - 40) : last.x < b.left + HEAD + 40 ? last.x - (b.left + HEAD + 40) : 0;
      if (box && over) { el.scrollLeft += Math.max(-25, Math.min(25, over * 0.5)); draw(); }
      frame = requestAnimationFrame(tick);
    };
    const move = (m: PointerEvent) => { last = { x: m.clientX, y: m.clientY }; draw(); };
    const stop = (done: boolean) => {
      cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); window.removeEventListener("pointercancel", cancel); window.removeEventListener("keydown", key, true);
      blocks.forEach((k) => k.classList.remove("in-box"));
      lane.classList.remove("boxing");
      if (!box) return;
      const at = indexAt(rowIndex, last.x, lane);
      box.remove();
      if (!done) return;
      const ids = new Set([...(add && r.id === p.sel.rowId ? p.sel.ids : []), ...inside]);
      p.onSelect({ rowId: r.id, ids, caret: ids.size ? r.steps.findLastIndex((s) => ids.has(s.id)) + 1 : at });
    };
    const up = () => stop(true), cancel = () => stop(false);
    const key = (k: KeyboardEvent) => { if (k.key === "Escape") { k.stopPropagation(); stop(false); } };
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", up); window.addEventListener("pointercancel", cancel); window.addEventListener("keydown", key, true);
    frame = requestAnimationFrame(tick);
  };

  // The line appears one step after the drag gets here, so place it as soon as it exists.
  useLayoutEffect(() => { if (dropAt?.free) drawFree(); });

  return (
    <div className="timeline" ref={scroller} onScroll={(e) => { view.current.left = e.currentTarget.scrollLeft; }}>
      <div className={["ruler", cleave.length && "has-cleave", fight.limitBreaks?.length && "has-lb"].filter(Boolean).join(" ")} style={{ width: width + HEAD }}>
        <div className="corner">
          <strong>{fight.name}</strong>
          {fight.provisional && <span className="warn-text">Placeholder times</span>}
        </div>
        <div className="track">
          {fight.phases.map((f, i) => f.endMs > start && f.startMs < end && (
            <div key={f.id} className={`phase p${i % 2}`} style={{ left: x(Math.max(f.startMs, start)), width: ((Math.min(f.endMs, end) - Math.max(f.startMs, start)) / 1000) * zoom }}>
              <span title={f.latestKillMs === undefined ? undefined : "Ends when the boss dies. Set the kill time at the top"}>{f.name}</span>
            </div>
          ))}
          {down.map((d) => <div key={d.startMs} className="gone" style={{ left: x(d.startMs), width: ((d.endMs - d.startMs) / 1000) * zoom }} title={`Nothing to hit: ${formatTime(d.startMs)} to ${formatTime(d.endMs)}`} />)}
          {fight.freezes?.map((f) => f.endMs > start && f.startMs < end && (
            <div key={f.startMs} className="boss-cast freeze" style={{ left: x(Math.max(f.startMs, start)), width: ((Math.min(f.endMs, end) - Math.max(f.startMs, start)) / 1000) * zoom }} title={`${f.name}: nobody can act, and the time left on your buffs stands still. ${formatTime(f.startMs, 1)} to ${formatTime(f.endMs, 1)}`}>Frozen</div>
          ))}
          {cleave.map((c) => ({ ...c, w: ((c.endMs - c.startMs) / 1000) * zoom })).map((c) => (
            <div key={c.startMs} className="cleave" style={{ left: x(c.startMs), width: c.w }} title={`${c.enemies} enemies can be hit: ${formatTime(c.startMs)} to ${formatTime(c.endMs)}`}>{c.w >= 70 && <span>{c.enemies} targets</span>}</div>
          ))}
          {fight.bossCasts.map((c, i) => c.startMs >= start && c.startMs < end && (
            <div key={i} className="boss-cast" style={{ left: x(c.startMs), width: Math.max(3, ((c.endMs - c.startMs) / 1000) * zoom) }} title={`${c.name}, ${formatTime(c.startMs, 1)}`}>{c.name}</div>
          ))}
          {fight.limitBreaks?.map((l) => l.startMs >= start && l.startMs < end && (
            <div key={l.startMs} className="party-lb" style={{ left: x(l.startMs), minWidth: Math.max(3, ((l.endMs - l.startMs) / 1000) * zoom) }}
              title={`Limit break: ${l.name}${l.job ? ` by the ${spaced(l.job)}` : ""}, ${formatTime(l.startMs, 1)}${l.endMs > l.startMs ? ` to ${formatTime(l.endMs, 1)}` : ""}${l.amount ? `, ${Math.round(l.amount).toLocaleString()} damage` : ""}`}>{l.name}{l.job && ` (${spaced(l.job)})`}</div>
          ))}
          {over && <div className="over" style={{ left: x(end) }}><span>End of fight<small>{formatTime(end)}</small></span></div>}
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
          const buff = e.dataTransfer.getData(PARTY_MIME);
          if (buff) return p.onPartyAt(r, buff, partyMs(r, e.clientX, e.currentTarget));
          const skill = e.dataTransfer.getData(SKILL_MIME);
          if (skill) return isFree(i, msAt(e.clientX, e.currentTarget), e.altKey) ? p.onDropSkillAt(r, freeMs(r, e.clientX, e.currentTarget), skill) : p.onDropSkill(r, index, skill);
          const moved = e.dataTransfer.getData(STEPS_MIME);
          if (!moved) return;
          const { rowId, ids } = JSON.parse(moved) as { rowId: string; ids: string[] };
          if (rowId === r.id && freeDrag.current) p.onPutAt(r, new Set(ids), freeMs(r, e.clientX, e.currentTarget));
          else if (rowId === r.id) p.onMove(r, new Set(ids), index);
        };
        const { cooldowns, grants, missed, lateMs: driftMs } = p.waste[i]!, unused = grants.flatMap((g) => g.missed);
        const lateBy = new Map(cooldowns.flatMap((c) => c.idle.flatMap((d) => (d.stepId ? [[d.stepId, d.lateMs] as const] : []))));
        // The selected skill shows every stretch where it sat ready.
        const picked = active && p.sel.ids.size === 1 ? cooldowns.find((c) => p.job.actions.some((a) => a.id === r.steps.find((s) => p.sel.ids.has(s.id))?.actionId && cooldownKey(a) === c.key)) : undefined;
        const { hitsOf, petOf, low, bars, lanes, party, partyLanes } = drawn(p.job, sim);
        const caret = dropAt?.rowId === r.id ? (dropAt.free ? null : dropAt.index) : active ? p.sel.caret : null;
        /** What went wrong in the row, one line each. */
        const flags = [
          r.log && <span title="A real pull from a log. Duplicate it to get a copy you can edit">From a log{((n) => n > 0 && `, ${n} PPDP wouldn't allow`)(sim.steps.filter((s) => s.disagrees).length)}</span>,
          sum.ghosted > 0 && <button className="ghost" onClick={() => p.onLost(r)} title="Hits that landed on nothing. Click for the list">{sum.ghosted} ghosted</button>,
          sum.lostTicks > 0 && <button className="ghost" onClick={() => p.onLost(r)} title="Damage over time with nothing to hit. Click for the list">{sum.lostTicks} tick{sum.lostTicks > 1 ? "s" : ""} lost</button>,
          sum.lostPetHits > 0 && <button className="ghost" onClick={() => p.onLost(r)} title="The pet had nothing to hit, or left before getting to them. Click for the list">{sum.lostPetHits} pet hit{sum.lostPetHits > 1 ? "s" : ""} lost</button>,
          driftMs > 0 && <button onClick={() => p.onWaste(r)} title="Cooldowns used late. Click for the list">{Math.round(driftMs / 1000)}s drift</button>,
          missed > 0 && <button onClick={() => p.onWaste(r)} title="Uses that would have fit, or that you were given. Click for the list">{missed} use{missed > 1 ? "s" : ""} missed</button>,
          sum.clipMs > 0 && <button onClick={() => p.onClips(r)} title="GCDs that came late because of weaving. Click for the list">{(sum.clipMs / 1000).toFixed(1)}s clipped</button>,
          r.steps.length > 0 && sum.gcdUptimePct < 99.5 && <span>GCD rolling {sum.gcdUptimePct.toFixed(0)}%</span>,
        ].filter(Boolean);
        const gained = Math.round(sum.partyDps) > 0;
        return (
          <section key={r.id} className={active ? "row active" : "row"} style={{ width: width + HEAD, height: Math.max(HEAD_H + Math.max(3, flags.length + (gained ? 2 : 0)) * FLAG_H, BARS_TOP + (lanes + partyLanes) * BAR_H + 5) }} aria-label={r.label}>
            <div className="row-head">
              <div className="row-title">
                <input value={r.label} maxLength={60} aria-label="Row name" onChange={(e) => p.onRename(r, e.target.value)} />
                <button className="icon small" title="Duplicate this row" aria-label={`Duplicate ${r.label}`} disabled={plan.rows.length >= MAX_ROWS} onClick={() => p.onDuplicate(r)}><Icon name="copy" /></button>
                <button className="icon small" title={plan.rows.length > 1 ? "Remove this row" : "Clear this row"} aria-label={`Remove ${r.label}`} onClick={() => p.onRemoveRow(r)}><Icon name="close" /></button>
              </div>
              <div className="stats">
                <button disabled={!r.steps.length} onClick={() => p.onSpread(r)} aria-label={`${Math.round(sum.dps).toLocaleString()} DPS. Show how much luck changes it`} title="Estimated damage per second. Click to see how much luck changes it"><b>{Math.round(sum.dps).toLocaleString()}<small>DPS</small></b></button>
                {delta !== null && <em className={delta >= 0 ? "up" : "down"} title={`Compared with ${plan.rows[0]!.label}`}>{delta >= 0 ? "+" : ""}{delta.toFixed(2)}%</em>}
              </div>
              <div className="sub-stats"><span><b>{sum.pps.toFixed(1)}</b> PPS</span><span><b>{Math.round(sum.potency).toLocaleString()}</b> potency</span></div>
              {gained && (
                <div className="from-party" title="How much of the numbers above comes from your party's buffs">
                  <span>Gained from party buffs</span>
                  <div className="sub-stats"><span><b>+{Math.round(sum.partyDps).toLocaleString()}</b> DPS</span><span><b>+{Math.round(sum.partyPotency).toLocaleString()}</b> potency</span></div>
                </div>
              )}
              {flags.length > 0 && <ul className="flags">{flags.map((f, n) => <li key={n}>{f}</li>)}</ul>}
              <div className="row-foot">
                {/* The usual case (following the plan) stays quiet. Only a row that differs stands out. */}
                <button className={r.gearSetId ? "gear own" : "gear"} onClick={() => p.onGear(r)} title={r.gearSetId ? `This row uses its own gear: ${p.gearName(r)}` : `Follows the plan: ${p.gearName(r)}`}>
                  {r.gearSetId ? `≠ ${p.gearName(r)}` : "Plan gear"}
                </button>
                {!plan.focus && (
                  <label title="How long before the pull this row starts">Prepull
                    <NumberInput min={0} max={30} step={0.5} value={r.prepullMs / 1000} onChange={(e) => p.onPrepull(r, Math.round(Math.max(0, Math.min(30, +e.target.value)) * 1000))} />s
                  </label>
                )}
              </div>
              <ResourceLegend job={p.job} />
            </div>
            <div className="lane"
              onPointerDown={(e) => { boxed.current = false; if (e.button === 0 && !(e.target as Element).closest(".block, .pet-act, .party-buff")) startBox(e, i, r); }}
              onContextMenu={(e) => {
                if ((e.target as Element).closest(".block, .pet-act, .party-buff")) return;
                e.preventDefault();
                const ms = Math.max(plan.focus ? start : -r.prepullMs, Math.min(end - 1000, msAt(e.clientX, e.currentTarget)));
                p.onLaneMenu(r, { index: indexAt(i, e.clientX, e.currentTarget), ms, free: isFree(i, ms, false) }, e.clientX, e.clientY);
              }}
              onClick={(e) => { if (!boxed.current && !(e.target as Element).closest(".block, .pet-act, .party-buff")) p.onSelect({ rowId: r.id, ids: new Set(), caret: indexAt(i, e.clientX, e.currentTarget) }); }}
              onDragOver={(e) => {
                if (e.dataTransfer.types.includes(PARTY_MIME)) {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = "copy";
                  if (!dropAt?.free || dropAt.rowId !== r.id) { check.current = null; setDropAt({ rowId: r.id, index: 0, free: true }); }
                  freeAt.current = partyMs(r, e.clientX, e.currentTarget);
                  return drawFree();
                }
                const isSkill = e.dataTransfer.types.includes(SKILL_MIME);
                if (!isSkill && !e.dataTransfer.types.includes(STEPS_MIME)) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = isSkill ? "copy" : "move";
                if (!isSkill && freeDrag.current) {
                  if (freeDrag.current.rowId !== r.id) return;
                  return showFree(i, r, freeDrag.current.action, freeDrag.current.ids, e.clientX, e.currentTarget);
                }
                if (isSkill && isFree(i, msAt(e.clientX, e.currentTarget), e.altKey)) {
                  return showFree(i, r, p.job.actions.find((y) => e.dataTransfer.types.includes(skillType(y.id))), new Set(), e.clientX, e.currentTarget);
                }
                // The line shows where it really ends up: a GCD goes after the weaves there.
                const dragged = isSkill ? p.job.actions.find((y) => e.dataTransfer.types.includes(skillType(y.id)))?.id : undefined;
                const raw = indexAt(i, e.clientX, e.currentTarget), moving = isSkill ? null : chainDrag.current;
                const index = moving ? moveSlot(p.job, r.steps, sim, moving, raw) : slotFor(p.job, r.steps, sim, raw, dragged);
                if (dropAt?.rowId !== r.id || dropAt.index !== index || dropAt.free) setDropAt({ rowId: r.id, index });
              }}
              onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDropAt(null); }}
              onDrop={drop}
            >
              {ticks.map((t) => <div key={t.ms} className={t.label ? "line major" : "line"} style={{ left: x(t.ms) }} />)}
              {down.map((d) => <div key={d.startMs} className="gone" style={{ left: x(d.startMs), width: ((d.endMs - d.startMs) / 1000) * zoom }} />)}
              {cleave.map((c) => <div key={c.startMs} className="cleave" style={{ left: x(c.startMs), width: ((c.endMs - c.startMs) / 1000) * zoom }} />)}
              {over && <div className="over" style={{ left: x(end) }} />}
              <ResourceStrip job={p.job} sim={sim} x={x} msAt={(px) => from + ((px - PAD_PX) / zoom) * 1000} width={width} />
              <BuffBars job={p.job} bars={bars} unused={unused} endMs={sim.lastActionEndMs} x={x} top={BARS_TOP} onPick={(id) => p.onSelect({ rowId: r.id, ids: new Set([id]), caret: sim.steps.findIndex((s) => s.stepId === id) + 1 })} />
              <PartyBars job={p.job} party={party} x={x} zoom={zoom} top={BARS_TOP + lanes * BAR_H} startMs={plan.focus ? start : from} endMs={end} locked={!!r.log} tip={p.tip}
                onMove={(id, ms) => p.onPartyMove(r, id, ms)} onRemove={(id) => p.onPartyRemove(r, id)} onMenu={(id, mx, my) => p.onPartyMenu(r, id, mx, my)} />
              {picked?.idle.map((d) => <i key={d.startMs} className="idle" style={{ left: x(d.startMs), width: ((d.endMs - d.startMs) / 1000) * zoom }}><span>{picked.action.name} ready</span></i>)}
              {sim.steps.map((s, n) => {
                const a = actionOf.get(s.actionId);
                const mine = hitsOf.get(s.stepId) ?? [];
                // A DoT or pet that loses only some of its hits isn't faded.
                const pet = petOf.get(s.stepId)?.actions.filter((y) => y.potency);
                const ghosted = mine.some((h) => h.ghosted && h.kind === "direct") || (mine.length > 0 && mine.every((h) => h.ghosted)) || !!pet?.every((y) => y.lost);
                const gcd = a?.kind === "gcd";
                // A limit break shows all the time it takes: the cast, then the lock.
                const lb = !!a?.limitBreak && !s.problem;
                const w = lb ? ((s.freeMs - s.pressMs) / 1000) * zoom - 1 : gcd && !s.problem ? (Math.max(s.recastMs, s.castMs) / 1000) * zoom - 1 : gcd ? 32 : weaveSize;
                const isLow = low.has(s.stepId), drop = isLow ? WEAVE_STEP : 0;
                const icon = a && iconFor(a);
                const cls = ["block", icon && "has-icon", gcd ? "gcd" : "ogcd", !gcd && w < 26 && "small", lb && "lb", `t-${a?.tone ?? "utility"}`, p.sel.ids.has(s.stepId) && active && "sel", s.problem && "broken", ghosted && "ghosted", s.warnings.length > 0 && "warned", r.steps[n]?.atMs !== undefined && "free"];
                return (
                  <button key={s.stepId} data-step={s.stepId} className={cls.filter(Boolean).join(" ")} style={gcd ? { left: x(s.pressMs), width: w } : { left: x(s.pressMs), width: w, height: lb ? weaveSize : w, top: WEAVE_TOP + drop, zIndex: isLow ? 4 : 5, "--stem": `${drop + 6}px` } as React.CSSProperties} draggable
                    aria-label={`${a?.name ?? s.actionId} at ${formatTime(s.pressMs, 1)}${s.problem ? `. ${s.problem.text}` : ""}`}
                    {...(a ? p.tip({ action: a, rowId: r.id, result: s, hits: mine, lateMs: lateBy.get(s.stepId), dealt: a.limitBreak && r.steps.find((y) => y.id === s.stepId)?.dealt }) : {})}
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
                      const lead = r.steps.find((y) => ids.includes(y.id));
                      const lane = e.currentTarget.closest(".lane")!;
                      chainDrag.current = new Set(ids);
                      freeDrag.current = lead?.atMs === undefined ? null : { rowId: r.id, ids: new Set(ids), action: p.job.actions.find((y) => y.id === lead.actionId), grabMs: msAt(e.clientX, lane), leadMs: sim.steps.find((y) => y.stepId === lead.id)!.pressMs };
                    }}
                    onContextMenu={(e) => { e.preventDefault(); p.onMenu(r, s.stepId, e.clientX, e.clientY); }}
                    onDragEnd={() => { freeDrag.current = chainDrag.current = null; setDropAt(null); }}
                  >
                    {icon && w >= 9 && <img src={icon} alt="" draggable={false} />}
                    {lb ? (w > 56 || !icon) && <span>{w > 150 ? a!.name : a!.short}</span> : icon ? gcd && w > 118 && <span>{a!.name}</span> : w > 14 && (gcd && w > 96 ? a!.name : a?.short ?? "?")}
                    {s.castMs > 0 && !s.problem && <i className="cast" style={{ width: (s.castMs / 1000) * zoom }} />}
                    {!r.log && r.steps[n]?.atMs !== undefined && <i className="unlocked"><LockIcon open /></i>}
                    {lateBy.has(s.stepId) && w >= 24 && <i className="late">+{lateText(lateBy.get(s.stepId)!)}</i>}
                    {s.clipMs > 0 && <i className="clip" style={{ width: (s.clipMs / 1000) * zoom }} />}
                  </button>
                );
              })}
              {sim.hits.filter((h) => h.ghosted && h.kind !== "auto" && h.impactMs <= end).map((h, n) => <i key={n} className="ghost-mark" style={{ left: x(h.impactMs) }} title={h.kind === "tick" ? `${h.name} lost: the boss is gone or the phase changed` : `${h.name} would land here, but nothing can be hit`} />)}
              {dropAt?.free && dropAt.rowId === r.id && dropAt.blocked?.map((b) => <i key={b.startMs} className="no-go" style={{ left: x(b.startMs), width: ((b.endMs - b.startMs) / 1000) * zoom }} />)}
              {dropAt?.free && dropAt.rowId === r.id && <i className="caret free-line" ref={freeLine} />}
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

/** What the row's heading needs: everything else in it, and each line of the list. Always room for three, so a row doesn't jump with every change. */
const HEAD_H = 150, FLAG_H = 22;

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

/** Everything about a row that only changes with the row itself. Kept, so selecting something doesn't work it all out again. */
const kept = new WeakMap<SimResult, ReturnType<typeof draw>>();
function draw(job: JobData, sim: SimResult) {
  const hitsOf = new Map<string, SimResult["hits"]>();
  for (const h of sim.hits) if (h.stepId) { const l = hitsOf.get(h.stepId); if (l) l.push(h); else hitsOf.set(h.stepId, [h]); }
  return { hitsOf, petOf: new Map(sim.pets.map((x) => [x.stepId, x])), low: lowWeaves(sim, job), ...packBars(job, sim), ...packParty(sim.party) };
}
function drawn(job: JobData, sim: SimResult) {
  const have = kept.get(sim);
  if (have) return have;
  const made = draw(job, sim);
  kept.set(sim, made);
  return made;
}

/** FF Logs writes jobs without spaces. */
const spaced = (job: string) => job.replace(/([a-z])([A-Z])/g, "$1 $2");

/** Short, because it has to fit on an icon. */
const lateText = (ms: number) => (ms < 9950 ? (ms / 1000).toFixed(1) : `${Math.round(ms / 1000)}`);

/** Where the next inserted action would go. */
export function caretTime(sim: SimResult, index: number, from: number): number {
  const next = sim.steps[index];
  if (next) return next.pressMs;
  const last = sim.steps[index - 1];
  return last ? Math.max(last.freeMs, last.recastMs ? last.pressMs + 700 : 0) : Math.max(from, sim.windowStartMs);
}
