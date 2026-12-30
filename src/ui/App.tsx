import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { DEFAULT_GEAR, JOBS, PRESET_FIGHTS } from "../data";
import { DEFAULT_SETTINGS, formatTime, secondsLeft, simulate, totals, tryPlace, type Settings, type SimInput } from "../engine/simulate";
import type { ActionDef, Fight, GearSet, Plan, Row, Step } from "../engine/types";
import { MAX_ROWS } from "../engine/types";
import { addRow, editRow, editStep, insertSteps, moveSteps, newId, newPlan, reducer, removeSteps } from "../state";
import { canUseLogs, hasKey } from "../fflogs";
import { download, loadAll, readImport, remove, save } from "../storage";
import { FocusDialog } from "./FocusDialog";
import { GearDialog } from "./GearDialog";
import { ForgetKeyDialog, LogDialog } from "./LogDialog";
import { Inspector } from "./Inspector";
import { Icon } from "./Icon";
import { SideMenu } from "./SideMenu";
import { SkillPanel } from "./SkillPanel";
import { useTooltip } from "./Tooltip";
import { Timeline } from "./Timeline";

const JOB = JOBS.DRK!;
export interface Selection { rowId: string; ids: Set<string>; caret: number }
export interface Toast { text: string; tone: "info" | "bad"; action?: { label: string; run: () => void } }
type Dialog = { kind: "gear"; rowId: string | null } | { kind: "focus" } | { kind: "log" } | { kind: "forget-key" } | null;

const SETTINGS_KEY = "rotation-planner:settings";
function loadSettings(): Settings {
  try {
    const s = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? "{}") as Partial<Settings>;
    const num = (v: unknown, max: number, d: number) => (typeof v === "number" && v >= 0 && v <= max ? v : d);
    return { extraLockMs: num(s.extraLockMs, 500, DEFAULT_SETTINGS.extraLockMs), partyBonusPct: num(s.partyBonusPct, 5, DEFAULT_SETTINGS.partyBonusPct) };
  } catch { return DEFAULT_SETTINGS; }
}

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function App() {
  const [h, dispatch] = useReducer(reducer, null, () => {
    const plan = newPlan(PRESET_FIGHTS[0]!.id, DEFAULT_GEAR[0]!.id, JOB.patch);
    return { past: [], plan, future: [], saved: plan };
  });
  const { plan } = h;
  const [plans, setPlans] = useState<Plan[]>([]);
  const [myFights, setMyFights] = useState<Fight[]>([]);
  const [myGear, setMyGear] = useState<GearSet[]>([]);
  const [menuOpen, setMenuOpen] = useState(true);
  const [zoom, setZoom] = useState(36);
  const [settings, setSettings] = useState(loadSettings);
  const [sel, setSel] = useState<Selection>({ rowId: plan.rows[0]!.id, ids: new Set(), caret: 0 });
  const [dialog, setDialog] = useState<Dialog>(null);
  /** Is an FF Logs key saved? null while checking. */
  const [logKey, setLogKey] = useState<boolean | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);
  const clipboard = useRef<Step[]>([]);
  const ready = useRef(false);

  const say = useCallback((text: string, tone: Toast["tone"] = "info", action?: Toast["action"]) => setToast({ text, tone, action }), []);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), toast.action ? 8000 : 4500);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    if (canUseLogs) hasKey().then(setLogKey, (e) => { setLogKey(false); say(`Couldn't check for a saved FF Logs key: ${errorText(e)}`, "bad"); });
  }, [say]);

  // ── Load once, then keep a draft so a crash never loses work ──
  useEffect(() => {
    void (async () => {
      try {
        const [p, f, g, d] = await Promise.all([loadAll("plans"), loadAll("fights"), loadAll("gear"), loadAll("draft")]);
        setPlans(p.items); setMyFights(f.items); setMyGear(g.items);
        const draft = d.items[0];
        if (draft && draft.rows.some((r) => r.steps.length)) dispatch({ do: "load", plan: draft, saved: false });
        const bad = p.bad + f.bad + g.bad;
        if (bad) say(`${bad} saved file${bad > 1 ? "s" : ""} couldn't be read and ${bad > 1 ? "were" : "was"} skipped`, "bad");
      } catch (e) { say(`Couldn't load your saved plans: ${errorText(e)}`, "bad"); }
      ready.current = true;
    })();
  }, [say]);
  useEffect(() => {
    if (!ready.current) return;
    const t = setTimeout(() => {
      save("draft", { ...plan, id: "current" }).catch((e) => say(`Autosave failed: ${errorText(e)}`, "bad"));
    }, 600);
    return () => clearTimeout(t);
  }, [plan, say]);

  useEffect(() => {
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch { /* only a convenience */ }
  }, [settings]);

  // ── Derived ──
  const fights = useMemo(() => [...PRESET_FIGHTS, ...myFights], [myFights]);
  const gearSets = useMemo(() => [...DEFAULT_GEAR, ...myGear].filter((g) => g.job === plan.job), [myGear, plan.job]);
  const fight = fights.find((f) => f.id === plan.fightId) ?? PRESET_FIGHTS[0]!;
  const gearOf = useCallback((id: string | null) => gearSets.find((g) => g.id === (id ?? plan.gearSetId)) ?? gearSets[0]!, [gearSets, plan.gearSetId]);
  const inputOf = useCallback((r: Row): SimInput => ({
    job: JOB, fight, gear: gearOf(r.gearSetId), steps: r.steps, prepullMs: r.prepullMs, focus: plan.focus, settings,
  }), [fight, gearOf, plan.focus, settings]);
  const sims = useMemo(() => plan.rows.map((r) => simulate(inputOf(r))), [plan.rows, inputOf]);
  // Every row is measured up to the same moment: the end of the longest one.
  const untilMs = Math.max(...sims.map((s) => s.lastActionEndMs));
  const sums = useMemo(() => sims.map((s) => totals(s, fight, untilMs)), [sims, fight, untilMs]);

  const rowIndex = Math.max(0, plan.rows.findIndex((r) => r.id === sel.rowId));
  const row = plan.rows[rowIndex]!;
  const caret = Math.min(sel.caret, row.steps.length);
  const availability = useMemo(() => {
    const input = inputOf(row);
    return new Map(JOB.actions.map((a) => [a.id, tryPlace(input, caret, { id: "probe", actionId: a.id }, sims[rowIndex])]));
  }, [inputOf, row, rowIndex, sims, caret]);

  // ── Edits ──
  const edit = (change: (p: Plan) => Plan) => dispatch({ do: "edit", change });
  const place = (target: Row, index: number, a: ActionDef, waitMs = 0) => {
    const step: Step = { id: newId(), actionId: a.id, ...(waitMs ? { waitMs } : {}) };
    const r = tryPlace(inputOf(target), index, step);
    if (r.problem) {
      const wait = r.waitMs;
      say(r.problem.text, "bad", wait > 0 ? { label: `Place it ${secondsLeft(wait)}s later`, run: () => place(target, index, a, wait) } : undefined);
      return;
    }
    const steps = [...r.fill.map((f) => ({ id: newId(), actionId: f.id })), step];
    edit(insertSteps(target.id, index, steps));
    setSel({ rowId: target.id, ids: new Set([step.id]), caret: index + steps.length });
    if (r.breaks) say(`${r.breaks} later action${r.breaks > 1 ? "s" : ""} no longer work${r.breaks > 1 ? "" : "s"}. They're marked in red.`, "bad", { label: "Undo", run: () => dispatch({ do: "undo" }) });
    else setToast(null);
  };
  const deleteSelected = () => {
    if (!sel.ids.size) return;
    const first = row.steps.findIndex((s) => sel.ids.has(s.id));
    edit(removeSteps(row.id, sel.ids));
    setSel({ rowId: row.id, ids: new Set(), caret: Math.max(0, first) });
  };
  const paste = (target: Row, index: number) => {
    if (!clipboard.current.length) return say("Nothing copied yet. Select some actions and press Ctrl+C");
    const steps = clipboard.current.map((s) => ({ ...s, id: newId() }));
    edit(insertSteps(target.id, index, steps));
    setSel({ rowId: target.id, ids: new Set(steps.map((s) => s.id)), caret: index + steps.length });
  };
  const copy = () => {
    clipboard.current = row.steps.filter((s) => sel.ids.has(s.id));
    if (clipboard.current.length) say(`Copied ${clipboard.current.length} action${clipboard.current.length > 1 ? "s" : ""}. Click a spot in any row and press Ctrl+V`);
  };
  const openPlan = (p: Plan, saved: boolean) => {
    dispatch({ do: "load", plan: p, saved });
    setSel({ rowId: p.rows[0]!.id, ids: new Set(), caret: p.rows[0]!.steps.length });
  };
  const savePlan = async (asNew: boolean) => {
    const p = { ...plan, id: asNew ? newId() : plan.id === "current" ? newId() : plan.id, name: asNew ? `${plan.name} (copy)`.slice(0, 120) : plan.name, updatedAt: new Date().toISOString() };
    try {
      await save("plans", p);
      dispatch({ do: "saved", plan: p });
      setPlans((all) => [p, ...all.filter((x) => x.id !== p.id)]);
      say(`Saved "${p.name}"`);
    } catch (e) { say(`Couldn't save: ${errorText(e)}`, "bad"); }
  };
  const addFight = async (f: Fight) => {
    if (PRESET_FIGHTS.some((x) => x.id === f.id)) throw new Error("A built-in fight already uses that ID");
    await save("fights", f);
    setMyFights((all) => [...all.filter((x) => x.id !== f.id), f]);
    // Importing the same fight again keeps the section you were working on.
    edit((p) => ({ ...p, fightId: f.id, focus: p.fightId === f.id && p.focus && p.focus.endMs <= f.durationMs ? p.focus : null }));
  };
  const importFile = async (file: File) => {
    try {
      const { kind, item } = await readImport(file);
      if (kind === "fights") {
        await addFight(item as Fight);
      } else if (kind === "gear") {
        const g = { ...(item as GearSet), id: newId(), origin: "custom" as const };
        await save("gear", g);
        setMyGear((all) => [...all, g]);
      } else {
        const p = { ...(item as Plan), id: newId() };
        await save("plans", p);
        setPlans((all) => [p, ...all]);
        openPlan(p, true);
      }
      say(`Imported "${item.name}"`);
    } catch (e) { say(errorText(e), "bad"); }
  };

  // ── Keyboard ──
  const keys = useRef<(e: KeyboardEvent) => void>(() => {});
  keys.current = (e) => {
    if (dialog || (e.target as HTMLElement).closest?.("input, select, textarea")) return;
    const ctrl = e.ctrlKey || e.metaKey;
    const k = e.key.toLowerCase();
    const hit = (f: () => void) => { e.preventDefault(); f(); };
    if (ctrl && k === "z") return hit(() => dispatch({ do: e.shiftKey ? "redo" : "undo" }));
    if (ctrl && k === "y") return hit(() => dispatch({ do: "redo" }));
    if (ctrl && k === "s") return hit(() => void savePlan(false));
    if (ctrl && k === "c") return copy();
    if (ctrl && k === "x") return hit(() => { copy(); deleteSelected(); });
    if (ctrl && k === "v") return hit(() => paste(row, caret));
    if (ctrl && k === "a") return hit(() => setSel({ rowId: row.id, ids: new Set(row.steps.map((s) => s.id)), caret: row.steps.length }));
    if (k === "delete" || k === "backspace") return hit(deleteSelected);
    if (k === "escape") return setSel({ ...sel, ids: new Set() });
    if (k === "arrowleft" || k === "arrowright") {
      return hit(() => {
        const to = Math.max(0, Math.min(row.steps.length, caret + (k === "arrowleft" ? -1 : 1)));
        const s = row.steps[to - 1];
        setSel({ rowId: row.id, ids: new Set(s ? [s.id] : []), caret: to });
      });
    }
  };
  useEffect(() => {
    const f = (e: KeyboardEvent) => keys.current(e);
    window.addEventListener("keydown", f);
    return () => window.removeEventListener("keydown", f);
  }, []);

  const { tip, tooltip } = useTooltip(JOB, (rowId) => gearOf(plan.rows.find((r) => r.id === rowId)?.gearSetId ?? null), settings.partyBonusPct);
  const dirty = h.saved !== plan;
  const picked = sel.ids.size === 1 ? row.steps.findIndex((s) => sel.ids.has(s.id)) : -1;
  return (
    <div className="app">
      <header className="top">
        <h1 title="PuPu Damage Planner">PPDP</h1>
        <input className="plan-name" aria-label="Plan name" value={plan.name} maxLength={120}
          onChange={(e) => edit((p) => ({ ...p, name: e.target.value || " " }))} />
        <button className={dirty ? "primary" : ""} onClick={() => void savePlan(false)} title="Save (Ctrl+S)">{dirty ? "Save" : "Saved"}</button>
        <span className="grow" />
        <button onClick={() => setDialog({ kind: "gear", rowId: null })} title="Gear used by every row that follows the plan"><small>Dark Knight</small>{gearOf(null).name}</button>
        <button className={plan.focus ? "on" : ""} onClick={() => setDialog({ kind: "focus" })} title="Plan only part of the fight">
          <small>Showing</small>{plan.focus ? `${formatTime(plan.focus.startMs)} to ${formatTime(plan.focus.endMs)}` : "Whole fight"}
        </button>
        <label className="zoom">Zoom<input type="range" min={3} max={70} value={zoom} onChange={(e) => setZoom(+e.target.value)} /></label>
        <span className="group">
          <button className="icon" onClick={() => dispatch({ do: "undo" })} disabled={!h.past.length} aria-label="Undo" title="Undo (Ctrl+Z)"><Icon name="undo" /></button>
          <button className="icon" onClick={() => dispatch({ do: "redo" })} disabled={!h.future.length} aria-label="Redo" title="Redo (Ctrl+Y)"><Icon name="redo" /></button>
        </span>
        <button className={menuOpen ? "on" : ""} aria-expanded={menuOpen} aria-controls="menu" onClick={() => setMenuOpen(!menuOpen)}><Icon name="menu" />Fights and plans</button>
      </header>
      <div className="middle">
        <main>
          <Timeline
            job={JOB} plan={plan} fight={fight} sims={sims} sums={sums} untilMs={untilMs} zoom={zoom} tip={tip} sel={{ ...sel, rowId: row.id, caret }}
            onZoom={setZoom} onSelect={setSel} gearName={(r) => gearOf(r.gearSetId).name}
            onDropSkill={(r, i, id) => { const a = JOB.actions.find((x) => x.id === id); if (a) place(r, i, a); }}
            onMove={(r, ids, i) => { edit(moveSteps(r.id, ids, i)); setSel({ rowId: r.id, ids, caret: i }); }}
            onGear={(r) => setDialog({ kind: "gear", rowId: r.id })}
            onRename={(r, label) => edit(editRow(r.id, (x) => ({ ...x, label })))}
            onPrepull={(r, prepullMs) => edit(editRow(r.id, (x) => ({ ...x, prepullMs })))}
            onDuplicate={(r) => (plan.rows.length < MAX_ROWS ? edit(addRow(r)) : say(`A plan can have ${MAX_ROWS} rows`))}
            onRemoveRow={(r) => edit((p) => (p.rows.length > 1 ? { ...p, rows: p.rows.filter((x) => x.id !== r.id) } : { ...p, rows: [{ ...r, steps: [] }] }))}
            onAddRow={() => edit(addRow())}
          />
          <Inspector
            job={JOB} step={picked >= 0 ? row.steps[picked]! : null} result={picked >= 0 ? sims[rowIndex]!.steps[picked]! : null}
            hits={sims[rowIndex]!.hits} pet={picked >= 0 ? sims[rowIndex]!.pets.find((x) => x.stepId === row.steps[picked]!.id) : undefined} last={sims[rowIndex]!.steps[caret - 1] ?? null} count={sel.ids.size}
            onChange={(patch) => picked >= 0 && edit(editStep(row.id, row.steps[picked]!.id, patch))} onDelete={deleteSelected}
          />
        </main>
        <SideMenu onLog={() => setDialog({ kind: "log" })} hasKey={logKey === true} onForgetKey={() => setDialog({ kind: "forget-key" })}
          open={menuOpen}
          fights={fights} fight={fight} plans={plans} planId={plan.id} settings={settings} onSettings={setSettings}
          onFight={(id) => edit((p) => ({ ...p, fightId: id, focus: null }))}
          onOpen={(p) => { openPlan(p, true); if (dirty) say(`Opened "${p.name}"`, "info", { label: "Go back", run: () => dispatch({ do: "undo" }) }); }}
          onNew={() => openPlan(newPlan(fight.id, plan.gearSetId, JOB.patch), true)}
          onSaveCopy={() => void savePlan(true)}
          onExport={(p) => download(p.name, p)}
          onImport={(f) => void importFile(f)}
          onDelete={(p) => {
            remove("plans", p.id).then(() => {
              setPlans((all) => all.filter((x) => x.id !== p.id));
              say(`Deleted "${p.name}"`, "info", { label: "Undo", run: () => { void save("plans", p).then(() => setPlans((all) => [p, ...all])); } });
            }).catch((e) => say(`Couldn't delete: ${errorText(e)}`, "bad"));
          }}
        />
      </div>
      <SkillPanel job={JOB} tip={tip} rowId={row.id} availability={availability} rowLabel={row.label} onPlace={(a) => place(row, caret, a)} />
      {tooltip}
      {toast && (
        <div className={`toast ${toast.tone}`} role="status">
          {toast.text}
          {toast.action && <button onClick={() => { setToast(null); toast.action!.run(); }}>{toast.action.label}</button>}
        </div>
      )}
      {dialog?.kind === "log" && <LogDialog job="DarkKnight" hasKey={logKey} onKeySaved={() => setLogKey(true)} onImported={(r) => addFight(r.fight)} onClose={() => setDialog(null)} />}
      {dialog?.kind === "forget-key" && <ForgetKeyDialog onClose={() => setDialog(null)} onForgotten={() => { setLogKey(false); setDialog(null); say("Your FF Logs key was removed from this PC"); }} />}
      {dialog?.kind === "focus" && (
        <FocusDialog job={JOB} fight={fight} focus={plan.focus} onClose={() => setDialog(null)}
          onApply={(focus) => { edit((p) => ({ ...p, focus })); setDialog(null); }} />
      )}
      {dialog?.kind === "gear" && (
        <GearDialog
          job={JOB} sets={gearSets} planSetId={plan.gearSetId} row={plan.rows.find((r) => r.id === dialog.rowId) ?? null} onClose={() => setDialog(null)}
          onPick={(id) => {
            edit((p) => (dialog.rowId ? editRow(dialog.rowId, (r) => ({ ...r, gearSetId: id }))(p) : id ? { ...p, gearSetId: id } : p));
            setDialog(null);
          }}
          onAllRows={(id) => { edit((p) => ({ ...p, gearSetId: id, rows: p.rows.map((r) => ({ ...r, gearSetId: null })) })); setDialog(null); }}
          onSave={async (g) => {
            try { await save("gear", g); setMyGear((all) => [...all.filter((x) => x.id !== g.id), g]); return true; }
            catch (e) { say(`Couldn't save the gear set: ${errorText(e)}`, "bad"); return false; }
          }}
          onDelete={async (g) => { try { await remove("gear", g.id); setMyGear((all) => all.filter((x) => x.id !== g.id)); } catch (e) { say(errorText(e), "bad"); } }}
        />
      )}
    </div>
  );
}
