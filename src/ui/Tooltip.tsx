import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { damageModel } from "../engine/damage";
import { formatTime, type Hit, type Problem, type StepResult, fullPotency, SLIDECAST_MS, statusLabel } from "../engine/simulate";
import { buffStats, PARTY_BUFFS, type PartyBuff, type PartyWindow } from "../engine/partyBuffs";
import type { ActionDef, GearSet, JobData } from "../engine/types";
import { lines, stats } from "./describe";
import { iconFor, partyIcon } from "./icons";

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
/** Another player's buff. `use`: one that's on the timeline. */
export interface PartyTip { buff: PartyBuff; use?: PartyWindow }
export const alsoAdds = (fill: ActionDef[]) => `Also adds ${fill.map((a) => a.name).join(" and ")} first`;
type Open = (TipContent | PartyTip) & { box: DOMRect };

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
  const tip = useCallback((c: TipContent | PartyTip) => {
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
  return { tip, tooltip: open && ("buff" in open ? <PartyTooltip {...open} job={job} /> : <Tooltip {...open} job={job} gear={gearFor(open.rowId)} partyBonusPct={partyBonusPct} />) };
}

/** Above what it's for, or below if there's no room. */
function usePlace(box: DOMRect) {
  const ref = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<{ left: number; top: number } | null>(null);
  useLayoutEffect(() => {
    const { offsetWidth: w, offsetHeight: h } = ref.current!;
    const above = box.top - h - 10;
    setAt({ left: Math.max(8, Math.min(window.innerWidth - w - 8, box.left + box.width / 2 - w / 2)), top: above >= 8 ? above : Math.min(window.innerHeight - h - 8, box.bottom + 10) });
  }, [box]);
  return { ref, style: at ?? { left: 0, top: 0, visibility: "hidden" as const } };
}

function PartyTooltip({ buff: b, use: w, box, job }: PartyTip & { box: DOMRect; job: JobData }) {
  const icon = w ? partyIcon(b) : iconFor(b);
  return (
    <div {...usePlace(box)} role="tooltip" className="tip">
      <header>
        {icon ? <img src={icon} alt="" /> : <b className="tip-initials" style={{ background: b.color }}>{initials(b.name)}</b>}
        <div><strong>{b.name}</strong><span>Party buff from {b.jobName}{w?.strength !== undefined && `, ${b.strengths![w.strength]!.label}`}</span></div>
      </header>
      {w?.missed && <p className="bad">There's no boss to put it on</p>}
      {w?.readyMs !== undefined && <p className="warn-text">Too soon: it's ready again at {formatTime(w.readyMs, 1)}</p>}
      {w && <dl className="tip-here"><dt>Starts</dt><dd>{formatTime(w.startMs, 1)}</dd><dt>Ends</dt><dd>{formatTime(w.endMs, 1)}</dd></dl>}
      <dl>{buffStats(b, job, w?.missed ? undefined : w).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      <ul><li>{b.about}</li></ul>
    </div>
  );
}
/** Everything that made a skill's hits stronger, as its icons. Nothing if nothing did. */
function Boosts({ hits, job }: { hits: Hit[]; job: JobData }) {
  const own = new Set(hits.flatMap((h) => h.boosts.own)), party = new Set(hits.flatMap((h) => h.boosts.party));
  const list = [
    ...job.statuses.filter((s) => own.has(s.id)).map((s) => ({ name: statusLabel(s.id), icon: iconFor(s) })),
    ...PARTY_BUFFS.filter((b) => party.has(b.id)).map((b) => ({ name: b.name, icon: partyIcon(b) })),
  ].filter((x, i, all) => all.findIndex((y) => y.name === x.name) === i);
  if (!list.length) return null;
  return <dd className="tip-boosts">{list.map((x) => (x.icon ? <img key={x.name} src={x.icon} alt={x.name} /> : <b key={x.name} aria-label={x.name}>{initials(x.name)}</b>))}</dd>;
}

/** Shown until there's an icon. */
export const initials = (name: string) => name.split(" ").map((w) => w[0]).join("");

function Tooltip({ action: a, problem, fill = [], hint, lateMs, result, hits = [], dealt, box, job, gear, partyBonusPct }: TipContent & { box: DOMRect; job: JobData; gear: GearSet; partyBonusPct: number }) {
  const place = usePlace(box);
  const model = useMemo(() => damageModel(gear, job, partyBonusPct), [gear, job, partyBonusPct]);
  const icon = iconFor(a);
  const type = a.limitBreak ? "Limit break" : a.ninjutsu ? "Ninjutsu" : a.category === "weaponskill" ? "Weaponskill" : a.category === "spell" ? "Spell" : a.kind === "item" ? "Item" : "Ability";
  const landed = hits.filter((h) => !h.ghosted);
  const damage = landed.reduce((n, h) => n + h.damage, 0);
  const plain = a.potency ? (a.hits ?? 1) * model.hit(fullPotency(a), a.petHit ? "pet" : "direct", a.sureHit === true ? { sureCrit: true, sureDirect: true } : {}) : 0;
  const issue = result?.problem ?? problem;
  return (
    <div {...place} role="tooltip" className="tip">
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
          <Boosts hits={landed.length ? landed : hits} job={job} />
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
