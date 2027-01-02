import { useRef } from "react";
import { buffEffect, type PartyWindow } from "../engine/partyBuffs";
import { formatTime } from "../engine/simulate";
import type { JobData } from "../engine/types";
import { BAR_H } from "./BuffBars";
import { partyIcon } from "./icons";
import type { PartyTip } from "./Tooltip";

export const PARTY_MIME = "application/x-rp-party";
/** Dragging and the arrow keys go in steps of this. With Shift, the keys move a whole second. */
export const PARTY_STEP_MS = 100;
export const roundParty = (ms: number) => Math.round(ms / PARTY_STEP_MS) * PARTY_STEP_MS;

/** Packs them into as few lanes as possible. */
export function packParty(party: PartyWindow[]): { party: (PartyWindow & { lane: number })[]; partyLanes: number } {
  const free: number[] = [];
  const out = party.map((w) => {
    let lane = free.findIndex((t) => t <= w.startMs);
    if (lane < 0) lane = free.length;
    free[lane] = w.startMs + Math.max(w.endMs - w.startMs, w.buff.durationMs / 4);
    return { ...w, lane };
  });
  return { party: out, partyLanes: free.length };
}

/** Other players' buffs on a row. Drag one to move it. */
export function PartyBars({ job, party, x, zoom, top, startMs, endMs, locked, tip, onMove, onRemove, onMenu }: {
  job: JobData; party: (PartyWindow & { lane: number })[]; x: (ms: number) => number; zoom: number; top: number;
  /** What's shown of the fight. */ startMs: number; endMs: number;
  /** A row from a log: they stay where they were. */ locked: boolean; tip: (c: PartyTip) => object;
  onMove: (id: string, ms: number) => void; onRemove: (id: string) => void; onMenu: (id: string, x: number, y: number) => void;
}) {
  const moved = useRef(false);
  const drag = (e: React.PointerEvent<HTMLButtonElement>, w: PartyWindow) => {
    if (e.button !== 0 || locked) return;
    const el = e.currentTarget, from = e.clientX, lane = el.closest(".timeline") ?? document.body, scroll0 = lane.scrollLeft;
    let ms = w.startMs;
    moved.current = false;
    const move = (m: PointerEvent) => {
      const px = m.clientX - from + lane.scrollLeft - scroll0;
      if (!moved.current && Math.abs(px) < 4) return;
      moved.current = true;
      ms = Math.max(startMs, Math.min(endMs - 1000, roundParty(w.startMs + (px / zoom) * 1000)));
      el.classList.add("moving");
      el.style.left = `${x(ms)}px`;
      el.dataset.time = `${formatTime(ms, 1)} to ${formatTime(ms + w.endMs - w.startMs, 1)}`;
    };
    const stop = (done: boolean) => {
      window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); window.removeEventListener("pointercancel", cancel); window.removeEventListener("keydown", key, true);
      el.classList.remove("moving");
      // React only writes this again when it changes.
      el.style.left = `${x(Math.max(w.startMs, startMs))}px`;
      if (done && moved.current && ms !== w.startMs) onMove(w.id, ms);
    };
    const up = () => stop(true), cancel = () => stop(false), key = (k: KeyboardEvent) => { if (k.key === "Escape") { k.stopPropagation(); stop(false); } };
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", up); window.addEventListener("pointercancel", cancel); window.addEventListener("keydown", key, true);
  };
  return party.filter((w) => w.endMs > startMs && w.startMs < endMs).map((w) => {
    const from = Math.max(w.startMs, startMs), to = Math.max(from, Math.min(w.endMs, endMs)), left = x(from), icon = partyIcon(w.buff);
    const strength = w.strength === undefined ? "" : w.buff.strengths![w.strength]!.label;
    const wrong = w.missed ? "no boss to hit" : w.readyMs !== undefined ? `too soon, ready at ${formatTime(w.readyMs, 1)}` : "";
    const text = `${w.buff.name} (${w.buff.jobName}${strength && `, ${strength}`}), ${formatTime(w.startMs, 1)} to ${formatTime(w.endMs, 1)}. ${w.missed ? "There's no boss to put it on" : buffEffect(w.buff, job, w)}${w.readyMs === undefined ? "" : `. Too soon: it's ready at ${formatTime(w.readyMs, 1)}`}`;
    return (
      <button key={w.id} className={["buff party-buff", wrong && "unused", locked && "locked"].filter(Boolean).join(" ")} style={{ left, width: Math.max(8, x(to) - left), top: top + w.lane * BAR_H, "--c": w.buff.color } as React.CSSProperties}
        aria-label={text} {...tip({ buff: w.buff, use: w })}
        onPointerDown={(e) => drag(e, w)} onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); onMenu(w.id, e.clientX, e.clientY); }}
        onKeyDown={(e) => {
          if (locked) return;
          const step = e.shiftKey ? 1000 : PARTY_STEP_MS, by = e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0;
          if (by) onMove(w.id, Math.max(startMs, Math.min(endMs - 1000, w.startMs + by)));
          else if (e.key === "Delete" || e.key === "Backspace") onRemove(w.id);
          else return;
          e.preventDefault(); e.stopPropagation();
        }}>
        {w.away.map((d) => <i key={d.startMs} className="off" style={{ left: x(Math.max(d.startMs, from)) - left, width: ((d.endMs - Math.max(d.startMs, from)) / 1000) * zoom }} />)}
        <span>{icon && <img src={icon} alt="" draggable={false} />}{w.buff.name}<em>{wrong || strength || w.buff.jobName}</em></span>
      </button>
    );
  });
}
