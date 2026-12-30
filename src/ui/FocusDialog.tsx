import { useState } from "react";
import { cooldownKey, formatTime, gaugeLabel, leadsOn, statusLabel } from "../engine/simulate";
import type { Fight, InitialState, JobData, Plan } from "../engine/types";
import { Dialog } from "./Dialog";

type Focus = NonNullable<Plan["focus"]>;
/** Accepts 1:30, 90 or 90.5. */
function parseTime(text: string): number | null {
  const m = /^\s*(?:(\d{1,3}):)?(\d{1,4}(?:\.\d+)?)\s*$/.exec(text);
  return m ? Math.round((+(m[1] ?? 0) * 60 + +m[2]!) * 1000) : null;
}

export function FocusDialog({ job, fight, focus, onApply, onClose }: { job: JobData; fight: Fight; focus: Focus | null; onApply: (f: Focus | null) => void; onClose: () => void }) {
  const [from, setFrom] = useState(formatTime(focus?.startMs ?? 0));
  const [to, setTo] = useState(formatTime(focus?.endMs ?? Math.min(90_000, fight.durationMs)));
  const [state, setState] = useState<InitialState>(focus?.initialState ?? { gauges: Object.fromEntries(job.gauges.map((g) => [g.id, g.start])), statuses: [], cooldowns: [] });
  const a = parseTime(from), b = parseTime(to);
  const problem = a === null || b === null ? "Write times like 1:30" : b <= a ? "The end must be after the start" : a >= fight.durationMs ? "That starts after the fight ends" : null;
  const cooldowns = job.actions.filter((x, i, all) => x.kind === "ogcd" && x.recastMs > 1000 && all.findIndex((y) => cooldownKey(y) === cooldownKey(x)) === i);
  const starters = job.actions.filter((x) => leadsOn(job, x));
  const tracks = [...new Set(starters.map((x) => x.comboTrack))];
  const comboOf = (track?: string) => starters.find((x) => x.comboTrack === track && state.combos?.includes(x.id))?.id ?? "";
  const setCombo = (track: string | undefined, id: string) => setState({ ...state, combos: tracks.map((t) => (t === track ? id : comboOf(t))).filter(Boolean) });
  const cd = (key: string) => state.cooldowns.find((c) => c.key === key);
  const status = (id: string) => state.statuses.find((s) => s.id === id);
  const num = (v: string, max: number) => Math.max(0, Math.min(max, Number(v) || 0));
  const setCd = (key: string, c: { remainingMs: number; charges?: number } | null) => setState({ ...state, cooldowns: [...state.cooldowns.filter((x) => x.key !== key), ...(c && c.remainingMs > 0 ? [{ key, ...c }] : [])] });
  const setStatus = (id: string, s: { remainingMs: number; stacks?: number } | null) => setState({ ...state, statuses: [...state.statuses.filter((x) => x.id !== id), ...(s && s.remainingMs > 0 ? [{ id, ...s }] : [])] });

  return (
    <Dialog title="Focus on part of the fight" onClose={onClose}>
      <div className="fields">
        <label>From<input value={from} onChange={(e) => setFrom(e.target.value)} /></label>
        <label>To<input value={to} onChange={(e) => setTo(e.target.value)} /></label>
        {fight.phases.length > 1 && (
          <label>Or a phase
            <select value="" onChange={(e) => { const f = fight.phases.find((x) => x.id === e.target.value); if (f) { setFrom(formatTime(f.startMs)); setTo(formatTime(f.endMs)); } }}>
              <option value="">Choose…</option>
              {fight.phases.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
            </select>
          </label>
        )}
      </div>
      <h3>What you have at the start</h3>
      <p className="note">Type anything you want to test. It doesn't have to be reachable from the pull.</p>
      <div className="fields">
        {job.gauges.map((g) => <label key={g.id}>{gaugeLabel(g.id)}<input type="number" min={0} max={g.max} value={state.gauges[g.id] ?? 0} onChange={(e) => setState({ ...state, gauges: { ...state.gauges, [g.id]: num(e.target.value, g.max) } })} /></label>)}
        {tracks.map((t) => (
          <label key={t ?? "main"}>{t ? `${statusLabel(t)} combo` : "Combo"}
            <select value={comboOf(t)} onChange={(e) => setCombo(t, e.target.value)}>
              <option value="">Not started</option>
              {starters.filter((x) => x.comboTrack === t).map((x) => <option key={x.id} value={x.id}>After {x.name}</option>)}
            </select>
          </label>
        ))}
      </div>
      <div className="two">
        <div>
          <h3>Buffs, seconds left</h3>
          {job.statuses.map((s) => (
            <div key={s.id} className="line-field"><span>{statusLabel(s.id)}</span>
              <input type="number" min={0} max={600} aria-label={`${statusLabel(s.id)} seconds`} value={(status(s.id)?.remainingMs ?? 0) / 1000} onChange={(e) => setStatus(s.id, { remainingMs: num(e.target.value, 600) * 1000, ...(s.maxStacks ? { stacks: status(s.id)?.stacks ?? s.maxStacks } : {}) })} />
              {s.maxStacks ? <input type="number" min={1} max={s.maxStacks} aria-label={`${statusLabel(s.id)} stacks`} title="Stacks" disabled={!status(s.id)} value={status(s.id)?.stacks ?? s.maxStacks} onChange={(e) => setStatus(s.id, { remainingMs: status(s.id)!.remainingMs, stacks: Math.max(1, Math.round(num(e.target.value, s.maxStacks!))) })} /> : <i />}
            </div>
          ))}
        </div>
        <div>
          <h3>Cooldowns, seconds left</h3>
          {cooldowns.map((x) => {
            const key = cooldownKey(x);
            return (
              <div key={key} className="line-field"><span>{x.name}</span>
                <input type="number" min={0} max={x.recastMs / 1000} aria-label={`${x.name} cooldown`} value={(cd(key)?.remainingMs ?? 0) / 1000} onChange={(e) => setCd(key, { remainingMs: num(e.target.value, x.recastMs / 1000) * 1000, ...(x.charges > 1 ? { charges: cd(key)?.charges ?? x.charges - 1 } : {}) })} />
                {x.charges > 1 ? <input type="number" min={0} max={x.charges - 1} aria-label={`${x.name} charges`} title="Charges ready" disabled={!cd(key)} value={cd(key)?.charges ?? x.charges} onChange={(e) => setCd(key, { remainingMs: cd(key)!.remainingMs, charges: Math.round(num(e.target.value, x.charges - 1)) })} /> : <i />}
              </div>
            );
          })}
        </div>
      </div>
      <footer>
        {problem && <span className="bad">{problem}</span>}
        {focus && <button onClick={() => onApply(null)}>Show the whole fight</button>}
        <button className="primary" disabled={!!problem} onClick={() => onApply({ startMs: a!, endMs: Math.min(b!, fight.durationMs), initialState: state })}>Focus here</button>
      </footer>
    </Dialog>
  );
}
