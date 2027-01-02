import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { damageModel } from "../engine/damage";
import { formatTime, type Hit, type Problem, type StepResult, fullPotency, SLIDECAST_MS, statusLabel } from "../engine/simulate";
import type { ActionDef, GearSet, JobData } from "../engine/types";
import { lines, stats } from "./describe";
import { iconFor } from "./icons";

export interface TipContent {
  action: ActionDef;
  rowId: string;
  /** In the skill panel: why it can't be placed. */
  problem?: Problem | null;
  /** In the skill panel: combo skills that will be added before it. */
  fill?: ActionDef[];
  /** In the skill panel: why it's outlined. */
  hint?: string;
  /** On the timeline: how long it had been ready. */
  lateMs?: number;
  /** On the timeline: this use of it. */
  result?: StepResult;
  hits?: Hit[];
  /** On the timeline, from a log: what a limit break really did. */
  dealt?: { amount: number; afterMs: number } | undefined;
}
export const alsoAdds = (fill: ActionDef[]) => `Also adds ${fill.map((a) => a.name).join(" and ")} first`;
type Open = TipContent & { box: DOMRect };

/** Game-style skill tooltips. Spread `tip(...)` onto anything that should show one. */
export function useTooltip(job: JobData, gearFor: (rowId: string) => GearSet, partyBonusPct: number) {
  const [open, setOpen] = useState<Open | null>(null);
  const timer = useRef(0);
  const hide = useCallback(() => { clearTimeout(timer.current); setOpen(null); }, []);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") hide(); };
    window.addEventListener("scroll", hide, true);
    window.addEventListener("dragstart", hide);
    window.addEventListener("keydown", key);
    return () => { window.removeEventListener("scroll", hide, true); window.removeEventListener("dragstart", hide); window.removeEventListener("keydown", key); clearTimeout(timer.current); };
  }, [hide]);
  const tip = useCallback((c: TipContent) => {
    const show = (el: HTMLElement, wait: number) => {
      clearTimeout(timer.current);
      timer.current = window.setTimeout(() => { if (el.isConnected) setOpen({ ...c, box: el.getBoundingClientRect() }); }, wait);
    };
    return {
      onMouseEnter: (e: React.MouseEvent<HTMLElement>) => show(e.currentTarget, 140),
      onMouseLeave: hide,
      onMouseDown: hide,
      onFocus: (e: React.FocusEvent<HTMLElement>) => { if (e.currentTarget.matches(":focus-visible")) show(e.currentTarget, 0); },
      onBlur: hide,
    };
  }, [hide]);
  return { tip, tooltip: open && <Tooltip {...open} job={job} gear={gearFor(open.rowId)} partyBonusPct={partyBonusPct} /> };
}

function Tooltip({ action: a, problem, fill = [], hint, lateMs, result, hits = [], dealt, box, job, gear, partyBonusPct }: Open & { job: JobData; gear: GearSet; partyBonusPct: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<{ left: number; top: number } | null>(null);
  useLayoutEffect(() => {
    const { offsetWidth: w, offsetHeight: h } = ref.current!;
    const above = box.top - h - 10;
    setAt({ left: Math.max(8, Math.min(window.innerWidth - w - 8, box.left + box.width / 2 - w / 2)), top: above >= 8 ? above : Math.min(window.innerHeight - h - 8, box.bottom + 10) });
  }, [box]);
  const model = useMemo(() => damageModel(gear, job, partyBonusPct), [gear, job, partyBonusPct]);
  const icon = iconFor(a);
  const type = a.limitBreak ? "Limit break" : a.ninjutsu ? "Ninjutsu" : a.category === "weaponskill" ? "Weaponskill" : a.category === "spell" ? "Spell" : a.kind === "item" ? "Item" : "Ability";
  const landed = hits.filter((h) => !h.ghosted);
  const damage = landed.reduce((n, h) => n + h.damage, 0);
  const plain = a.potency ? (a.hits ?? 1) * model.hit(fullPotency(a), a.petHit ? "pet" : "direct", a.sureHit === true ? { sureCrit: true, sureDirect: true } : {}) : 0;
  const issue = result?.problem ?? problem;
  return (
    <div ref={ref} role="tooltip" className="tip" style={at ?? { left: 0, top: 0, visibility: "hidden" }}>
      <header>
        {icon ? <img src={icon} alt="" /> : <b className={`tip-initials t-${a.tone}`}>{a.short}</b>}
        <div><strong>{a.name}</strong><span>{type}, {a.kind === "gcd" ? "on the GCD" : "off the GCD"}</span></div>
      </header>
      {issue && <p className="bad">{issue.text}</p>}
      {!result && problem?.code === "combo" && <p>Click it for the option to break the combo</p>}
      {hint && <p className="lit-text">{hint}</p>}
      {fill.length > 0 && <p>{alsoAdds(fill)}</p>}
      {result && !result.problem && (
        <dl className="tip-here">
          <dt>Used at</dt><dd>{formatTime(result.pressMs, 2)}</dd>
          {result.castMs > 0 && <><dt>Cast ends</dt><dd>{formatTime(result.pressMs + result.castMs, 2)}</dd></>}
          {result.castMs > 0 && !a.limitBreak && <><dt>Free to move</dt><dd>{formatTime(result.pressMs + Math.max(0, result.castMs - SLIDECAST_MS), 2)}</dd></>}
          {a.limitBreak && <><dt>Locked until</dt><dd>{formatTime(result.freeMs, 2)}</dd></>}
          {dealt && <><dt>Lands at</dt><dd>{formatTime(result.pressMs + dealt.afterMs, 2)}</dd><dt>Damage in the log</dt><dd>{Math.round(dealt.amount).toLocaleString()}</dd></>}
          {result.instantFrom && <><dt>Instant from</dt><dd>{statusLabel(result.instantFrom)}</dd></>}
          {hits.length > 0 && <><dt>{hits.length > 1 ? "Last hit" : "Lands at"}</dt><dd>{formatTime(hits.at(-1)!.impactMs, 2)}</dd></>}
          {hits.length > 0 && <><dt>Potency here</dt><dd>{Math.round(landed.reduce((n, h) => n + h.potency, 0)).toLocaleString()}{landed.length < hits.length ? `, ${hits.length - landed.length} ${a.ticks ? "ticks lost" : "ghosted"}` : ""}</dd></>}
          {damage > 0 && <><dt>Average damage</dt><dd>{Math.round(damage).toLocaleString()}</dd></>}
        </dl>
      )}
      {result && [...(lateMs ? [`Was ready ${(lateMs / 1000).toFixed(1)}s sooner`] : []), ...result.warnings, ...(result.clipMs ? [`Clips the GCD by ${(result.clipMs / 1000).toFixed(2)}s`] : [])].map((w) => <p key={w} className="warn-text">{w}</p>)}
      <dl>
        {stats(a).map(([k, v]) => <div key={k + v}><dt>{k}</dt><dd>{v}</dd></div>)}
        {!result && plain > 0 && <div><dt>Average damage</dt><dd>{Math.round(plain).toLocaleString()} with your gear</dd></div>}
        {(a.potency || a.ticks) && <div><dt>Hit delay</dt><dd>{a.applicationDelayMs === null ? "Not known yet, using 0.6s" : `${a.applicationDelayMs / 1000}s`}</dd></div>}
      </dl>
      {lines(a, job).length > 0 && <ul>{lines(a, job).map((l) => <li key={l}>{l}</li>)}</ul>}
      {a.note && !result && <p className="note">{a.note}</p>}
    </div>
  );
}
