import { useEffect, useState, type ReactNode } from "react";
import { critRate, levelOf } from "../engine/damage";
import { procOdds } from "../engine/luck";
import type { SimResult } from "../engine/simulate";
import type { JobData, Row } from "../engine/types";
import { TopPanel } from "./TopPanel";

export const percent = (share: number) => (share < 0.01 ? "Under 1%" : share > 0.99 ? "Over 99%" : `${Math.round(share * 100)}%`);

/** Only for jobs with procs, because they change what you can press. Luck with critical and direct hits is in the DPS spread. */
export function Luck({ job, rates, sim, row, crit, onRate, onRoll }: { job: JobData; rates: Record<string, number>; sim: SimResult; row: Row; crit: number; onRate: (id: string, percent: number | undefined) => void; onRoll: (roll: (() => number) | null) => void }) {
  const kinds = job.chances ?? [];
  if (!kinds.length) return null;
  const changed = kinds.some((k) => rates[k.id] !== undefined), decided = row.steps.some((s) => s.proc !== undefined || s.rolls), rollable = sim.steps.some((s) => s.chance || s.rolls), saved = kinds.some((k) => k.on?.startsWith("Grants"));
  return (
    <TopPanel name="Luck" value={changed || decided ? "Changed" : "Average"} on={changed || decided} title="How lucky to plan for with procs">
      {saved && <p className="note">On average, chances are saved up. At 50%, every second try works, and at 35% about every third.</p>}
      {kinds.map((k) => {
        const usual = k.percent ?? critRate(crit, levelOf(job)) * 100, odds = procOdds(sim.chances.filter((c) => c.id === k.id));
        return (
          <Rate key={k.id} name={k.name} value={rates[k.id]} usual={usual} usualText={`Usually ${+usual.toFixed(1)}%${k.percent === undefined ? ", your critical hit rate" : ""}`} onSet={(v) => onRate(k.id, v)}>
            {odds && <p>{row.label} counts on {odds.got.toFixed(1)}. The average is {odds.expected.toFixed(1)}.{Math.abs(odds.got - odds.expected) >= 0.05 && ` ${percent(odds.share)} of pulls get this many or ${odds.more ? "more" : "fewer"}.`}</p>}
          </Rate>
        );
      })}
      <h3>One real pull</h3>
      <p className="note">Rolls every proc in {row.label} once and keeps the result. Procs from your party stay average.</p>
      <div className="presets"><button disabled={!rollable} onClick={() => onRoll(Math.random)}>{decided ? "Roll again" : "Roll procs"}</button><button disabled={!decided} onClick={() => onRoll(null)}>Back to average</button></div>
      <p className="note">To decide one yourself, click its skill on the timeline{job.songs ? ", or the song for Repertoire" : ""}.</p>
    </TopPanel>
  );
}

function Rate({ name, value, usual, usualText, onSet, children }: { name: string; value: number | undefined; usual: number; usualText: string; onSet: (v: number | undefined) => void; children?: ReactNode }) {
  // Only applied on release, so dragging makes one undo step.
  const now = value ?? usual, show = (v: number) => `${+v.toFixed(1)}`;
  const [draft, setDraft] = useState(now), [text, setText] = useState(show(now));
  useEffect(() => { setDraft(now); setText(show(now)); }, [now]);
  const commit = (v: number) => { const x = Math.max(0, Math.min(100, +v.toFixed(1))); setDraft(x); setText(show(x)); if (show(x) !== show(now)) onSet(x); };
  const typed = () => { if (text === show(now)) return; const v = parseFloat(text); if (Number.isNaN(v)) setText(show(now)); else commit(v); };
  return (
    <div className="slide">
      <label>{name}<span><input value={text} inputMode="decimal" aria-label={`${name}, percent`} onChange={(e) => setText(e.target.value)} onBlur={typed} onKeyDown={(e) => { if (e.key === "Enter") typed(); }} />%</span></label>
      <input type="range" min={0} max={100} step={0.1} value={draft} aria-label={`${name} slider`} aria-valuetext={`${show(draft)}%`}
        onChange={(e) => { setDraft(+e.target.value); setText(show(+e.target.value)); }} onPointerUp={() => commit(draft)} onKeyUp={() => commit(draft)} />
      <small>{usualText}{value !== undefined && <button className="link" onClick={() => onSet(undefined)}>Reset</button>}</small>
      {children}
    </div>
  );
}
