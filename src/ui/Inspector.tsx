import { castText, formatTime, gaugeLabel, statusLabel, type Hit, type PetWindow, type StepResult } from "../engine/simulate";
import { SHIELD_BREAK_MS, type JobData, type Step } from "../engine/types";
import { useEffect, useState } from "react";
import { LockIcon } from "./LockIcon";
import { parseTime } from "./parseTime";
import { NumberInput } from "./NumberInput";
import { Select } from "./Select";

export function Inspector({ job, step, result, hits, pet, last, count, unsnapped, onChange, onDelete, onUnsnap, onSnap, onTime }: {
  job: JobData; step: Step | null; result: StepResult | null; hits: Hit[]; pet?: PetWindow; last: StepResult | null; count: number;
  onChange: (patch: Partial<Step>) => void; onDelete: () => void;
  /** The first selected action is off the chain. */
  unsnapped: boolean; onUnsnap: () => void; onSnap: () => void; onTime: (ms: number) => void;
}) {
  const at = result ?? last;
  const a = step && job.actions.find((x) => x.id === step.actionId);
  const most = result?.maxTargets ?? 1;
  const mine = step ? hits.filter((h) => h.stepId === step.id) : [];
  // Anything ready to use goes first.
  const statuses = (at?.after.statuses ?? [])
    .map((s) => ({ s, def: job.statuses.find((d) => d.id === s.id) }))
    .sort((x, y) => Number(!!y.def?.readyFor) - Number(!!x.def?.readyFor));
  const potency = mine.filter((h) => !h.ghosted).reduce((n, h) => n + h.potency, 0);
  const snap = (
    <button className={unsnapped ? "on" : ""} aria-pressed={unsnapped} onClick={unsnapped ? onSnap : onUnsnap}
      title={unsnapped ? "Click to snap it back, right after the action before it" : count > 1 ? "Click to unsnap. The first one can go anywhere, and the others follow it" : "Click to unsnap, so it can go anywhere without filling the time before it"}>
      <LockIcon open={unsnapped} />{unsnapped ? "Unsnapped" : "Snapped"}
    </button>
  );
  return (
    <aside className="inspector" aria-label="Details">
      <div className="ins-main">
        {step && result && a ? (
          <>
            <strong>{a.name}</strong>
            {unsnapped ? <TimeBox key={step.id} ms={step.atMs && step.atMs > 0 ? step.atMs : result.pressMs} onTime={onTime} /> : <span>at {formatTime(result.pressMs, 2)}</span>}
            {mine.length > 0 && <span>{Math.round(potency)} potency{mine[0] && !mine[0].ghosted && mine.length === 1 ? `, lands ${formatTime(mine[0].impactMs, 2)}` : ""}</span>}
            {castText(result) && <span>{castText(result)}</span>}
            {step.dealt && <span>{Math.round(step.dealt.amount).toLocaleString()} damage</span>}
            {a.limitBreak && <label>Level<Select value={a.id} onChange={(actionId) => onChange({ actionId, dealt: undefined })} options={job.actions.filter((x) => x.limitBreak).map((x) => ({ value: x.id, label: `${x.limitBreak!.level}: ${x.name}` }))} /></label>}
            {snap}
            {!unsnapped && <label>Extra wait<NumberInput min={0} max={600} step={0.1} value={(step.waitMs ?? 0) / 1000} onChange={(e) => onChange({ waitMs: Math.round(Math.max(0, Math.min(600, +e.target.value)) * 1000) || undefined })} />s</label>}
            {a.shape === "aoe" && !result.problem && (
              <label title={most > 1 ? undefined : "Only one enemy can be hit when this lands"}>Enemies hit
                <NumberInput min={1} max={most} disabled={most === 1} value={Math.min(step.targets ?? 1, most)} onChange={(e) => onChange({ targets: Math.max(1, Math.min(most, Math.round(+e.target.value))) })} />
                {most > 1 && `of ${most}`}
              </label>
            )}
            {pet && (
              <span className="pet-targets">Enemies hit
                {pet.actions.map((x, i) => x.aoe && x.startMs !== null && (
                  <label key={x.name} title={x.maxTargets > 1 ? `Up to ${x.maxTargets} at ${formatTime(x.startMs, 1)}` : "Only one enemy can be hit when this lands"}>{x.name}
                    <NumberInput min={1} max={x.maxTargets} disabled={x.maxTargets === 1} value={x.targets}
                      onChange={(e) => onChange({ petTargets: pet.actions.map((_, j) => (i === j ? Math.max(1, Math.min(x.maxTargets, Math.round(+e.target.value))) : step.petTargets?.[j] ?? 1)) })} />
                  </label>
                ))}
              </span>
            )}
            {pet?.actions.some((x) => x.lost) && <span className="warn-text">Lost: {pet.actions.filter((x) => x.lost).map((x) => x.name).join(", ")}</span>}
            {a.effects.some((e) => e.type === "grantStatus" && e.ifShieldBreaks) && <label><input type="checkbox" checked={step.shieldBreaks !== false} onChange={(e) => onChange({ shieldBreaks: e.target.checked })} />Shield breaks</label>}
            {a.effects.some((e) => e.type === "grantStatus" && e.ifShieldBreaks) && step.shieldBreaks !== false && <label title="Dark Arts starts when the shield breaks. 4s unless you change it">after<NumberInput min={0} max={7.4} step={0.5} value={(step.shieldBreakMs ?? SHIELD_BREAK_MS) / 1000} onChange={(e) => onChange({ shieldBreakMs: Math.round(Math.max(0, Math.min(7.4, +e.target.value)) * 1000) })} />s</label>}
            {a.effects.some((e) => e.type === "changeGauge" && e.ifHit) && <label><input type="checkbox" checked={step.shieldBreaks !== false} onChange={(e) => onChange({ shieldBreaks: e.target.checked })} />You get hit</label>}
            {a.shape === "single" && most > 1 && !result.problem && a.effects.some((e) => e.type === "grantStatus" && job.statuses.find((d) => d.id === e.status)?.others) && (
              <label><input type="checkbox" checked={!!step.otherEnemy} onChange={(e) => onChange({ otherEnemy: e.target.checked || undefined })} />On the other enemy</label>
            )}
            {(step.breaksCombo || (result.problem?.code === "combo" && result.problem.canBreak)) && <label><input type="checkbox" checked={!!step.breaksCombo} onChange={(e) => onChange({ breaksCombo: e.target.checked || undefined })} />Allow it to break the combo</label>}
            {result.chance && (
              <label title={`Happens ${(result.chance.p * 100).toFixed(1)}% of the time`}>{job.chances!.find((c) => c.id === result.chance!.id)!.on}
                <Select value={step.proc === undefined ? "" : String(step.proc)} onChange={(v) => onChange({ proc: v ? v === "true" : undefined })}
                  options={[{ value: "", label: `On average${result.chance.got === 1 || result.chance.got === 0 ? `: ${result.chance.got ? "yes" : "no"}` : ""}` }, { value: "true", label: "Yes" }, { value: "false", label: "No" }]} />
              </label>
            )}
            {result.rolls && result.rolls.ticks.length > 0 && (
              <span className="rolls">Repertoire
                {result.rolls.ticks.map((x, i) => {
                  const mark = step.rolls?.[i];
                  return <button key={x.ms} aria-pressed={x.got} className={mark === "0" || mark === "1" ? "decided" : undefined} title={`${formatTime(x.ms, 1)}: ${x.got ? "yes" : "no"}${mark === "0" || mark === "1" ? "" : ", on average"}. Click to change it`}
                    onClick={() => onChange({ rolls: Array.from({ length: result.rolls!.count }, (_, j) => (j === i ? (x.got ? "0" : "1") : step.rolls?.[j] ?? "-")).join("") })}>{x.got ? "✓" : "✕"}</button>;
                })}
                {step.rolls && /[01]/.test(step.rolls) && <button className="link" onClick={() => onChange({ rolls: undefined })}>Back to average</button>}
              </span>
            )}
            <button onClick={onDelete}>Remove</button>
          </>
        ) : count > 1 ? (
          <><strong>{count} actions selected</strong>{snap}<button onClick={onDelete}>Remove</button><span>Ctrl+C copies them</span></>
        ) : <span className="muted">Hover over an action to see its details</span>}
        {result?.problem && <span className="bad">{result.problem.text}</span>}
        {result?.warnings.map((w, i) => <span key={i} className="warn-text">{w}</span>)}
        {result && result.clipMs > 0 && <span className="warn-text">Clips the GCD by {(result.clipMs / 1000).toFixed(2)}s</span>}
      </div>
      {at && (
        <div className="ins-state">
          {job.gauges.filter((g) => !g.hidden).filter((g) => g.max || at.after.gauges[g.id]).map((g) => (
            <span key={g.id} className="gauge" style={{ "--gauge": g.color } as React.CSSProperties}>{gaugeLabel(g.id)} <b>{(+(at.after.gauges[g.id] ?? 0).toFixed(1)).toLocaleString()}</b>
              <meter min={0} max={g.highest ?? g.max} value={at.after.gauges[g.id] ?? 0} />
            </span>
          ))}
          {statuses.map(({ s, def }) => {
            const left = s.remainingMs < 600_000 ? ` ${(s.remainingMs / 1000).toFixed(1)}s` : "";
            return def?.readyFor
              ? <span key={s.id} className="ready" style={{ background: def.color }} title={`Use it with ${def.readyFor.map((id) => job.actions.find((x) => x.id === id)?.name ?? id).join(" or ")}`}><b>{statusLabel(s.id)}: Ready</b>{left}</span>
              : <span key={s.id} className="status" style={{ color: def?.color }}>{statusLabel(s.id)}{s.stacks > 1 ? ` ×${s.stacks}` : ""}{left}</span>;
          })}
        </div>
      )}
    </aside>
  );
}

/** The time of an unsnapped action. Applied on Enter or when you leave the box. */
function TimeBox({ ms, onTime }: { ms: number; onTime: (ms: number) => void }) {
  const [text, setText] = useState(formatTime(ms, 2));
  useEffect(() => setText(formatTime(ms, 2)), [ms]);
  const commit = () => {
    if (text === formatTime(ms, 2)) return;
    const before = /^\s*-/.test(text), v = parseTime(text.replace(/^\s*-/, ""));
    if (v === null) setText(formatTime(ms, 2)); else onTime(before ? -v : v);
  };
  return <label>At<input className="time" value={text} aria-label="Time in the fight" onChange={(e) => setText(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === "Enter") commit(); }} /></label>;
}
