import { useEffect, useRef, useState } from "react";
import { killablePhases, type KillTimes as Times } from "../engine/killTimes";
import { formatTime } from "../engine/simulate";
import type { Fight } from "../engine/types";
import { parseTime } from "./parseTime";

/** A button that opens a small panel under it, so the timeline stays in view while you change things. */
export function KillTimes({ fight, times, onSet }: { fight: Fight; times: Times; onSet: (phaseId: string, killMs: number | null) => void }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!box.current!.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);
  const phases = killablePhases(fight);
  if (!phases.length) return null;
  const changed = phases.filter((p) => times[p.id] !== undefined).length;
  return (
    <div className="kill-times" ref={box} onKeyDown={(e) => { if (open && e.key === "Escape") { e.stopPropagation(); setOpen(false); button.current!.focus(); } }}>
      <button ref={button} className={open || Object.keys(times).length ? "on" : ""} aria-expanded={open} title="When you expect each boss to die" onClick={() => setOpen(!open)}>
        <small>Kill times</small><span className="roomy">{phases.length > 4 ? `${phases.length} phases${changed ? `, ${changed} changed` : ""}` : phases.map((p) => `${p.name.split(":")[0]} ${shown(times[p.id] ?? p.usualMs)}`).join(", ")}</span>
      </button>
      {open && (
        <section className="panel" aria-label="Kill times">
          {phases.map((p) => <KillTime key={`${fight.id}${p.id}`} name={p.name} longestMs={p.longestMs} usualMs={p.usualMs} earliestMs={p.earliestMs} killMs={times[p.id] ?? p.usualMs} onSet={(v) => onSet(p.id, v)} />)}
          <p className="note">Counted from the start of the phase. {fight.note}</p>
        </section>
      )}
    </div>
  );
}

/** Rounded down, so 5:01.5 reads 5:01 like the guides. */
const shown = (ms: number) => formatTime(Math.floor(ms / 1000) * 1000);

function KillTime({ name, longestMs, usualMs, earliestMs, killMs, onSet }: { name: string; longestMs: number; usualMs: number; earliestMs: number; killMs: number; onSet: (killMs: number) => void }) {
  // Only applied on release, so dragging makes one undo step.
  const [draft, setDraft] = useState(killMs);
  const [text, setText] = useState(shown(killMs));
  useEffect(() => { setDraft(killMs); setText(shown(killMs)); }, [killMs]);
  const commit = (v: number) => { const ms = Math.max(earliestMs, Math.min(longestMs, v)); setDraft(ms); setText(shown(ms)); if (ms !== killMs) onSet(ms); };
  const typed = () => {
    if (text === shown(killMs)) return;
    const v = parseTime(text);
    if (v === null) setText(shown(killMs)); else commit(v);
  };
  const slide = Math.ceil(longestMs / 1000);
  return (
    <div className="kill-time">
      <label>{name}<input value={text} aria-label={`${name} kill time`} onChange={(e) => setText(e.target.value)} onBlur={typed} onKeyDown={(e) => { if (e.key === "Enter") typed(); }} /></label>
      <input type="range" min={Math.floor(earliestMs / 1000)} max={slide} value={Math.ceil(draft / 1000)} aria-label={`${name} kill time slider`} aria-valuetext={shown(draft)}
        onChange={(e) => { const ms = Math.max(earliestMs, Math.min(longestMs, +e.target.value * 1000)); setDraft(ms); setText(shown(ms)); }}
        onPointerUp={() => commit(draft)} onKeyUp={() => commit(draft)} />
      <small>{draft >= longestMs ? "Latest possible" : `Latest possible: ${shown(longestMs)}`}{killMs !== usualMs && <button className="link" onClick={() => commit(usualMs)}>Reset</button>}</small>
    </div>
  );
}
