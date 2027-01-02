import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { DEFAULT_GEAR, defaultGear, fitToLevel, GEAR_LIBRARY, gearFor, jobAt, JOBS, PRESET_FIGHTS, withRealLevel } from "../data";
import { syncedSet, syncLevel } from "../engine/gear";
import { DEFAULT_SETTINGS, MAX_PULL_HIT_MS, formatTime, secondsLeft, simulate, totals, tryInsert, tryPlace, tryPlaces, type Settings, type SimInput, type SimResult } from "../engine/simulate";
import { cooldownCheck, effectsOf, indexAtTime, moveSlot, slotFor } from "../engine/checks";
import { hints } from "../engine/hints";
import { wasteOf } from "../engine/waste";
import { setKillTime, withKillTimes } from "../engine/killTimes";
import type { ActionDef, Fight, GearSet, JobData, PartyUse, Plan, Row, Step } from "../engine/types";
import { MAX_ROWS } from "../engine/types";
import { levelOf, recastWithSpeed } from "../engine/damage";
import { addRow, blankFor, copyParty, dropParty, editRow, editStep, moveSteps, placeAt, snapBack, newId, newPlan, newRow, planFromLog, putParty, reducer, removeRow, removeSteps, rollProcs } from "../state";
import { canUseLogs, hasKey, type LogImport } from "../fflogs";
import { gcdFromLog, partyFromLog, playLog, type LogReport } from "../logRow";
import { download, loadAll, loadPulls, readImport, remove, removePulls, save, savePulls } from "../storage";
import { DeleteLogDialog, DeleteRowDialog, UnsavedDialog } from "./ConfirmDialogs";
import { FocusDialog } from "./FocusDialog";
import { CreditsDialog } from "./CreditsDialog";
import { JobPicker } from "./JobPicker";
import { GearDialog } from "./GearDialog";
import { DeletePlanDialog } from "./DeletePlanDialog";
import { appVersion, findUpdate, installUpdate, type Update } from "../updates";
import { UpdateDialog } from "./UpdateDialog";
import { ForgetKeyDialog, LogDialog } from "./LogDialog";
import { Inspector } from "./Inspector";
import { Icon } from "./Icon";
import { ContextMenu } from "./ContextMenu";
import { KillTimes } from "./KillTimes";
import { Luck } from "./Luck";
import { SpreadDialog } from "./SpreadDialog";
import { ClipsDialog, LostDialog, WasteDialog } from "./WasteDialog";
import { LockIcon } from "./LockIcon";
import { jobsIn, SideMenu } from "./SideMenu";
import { ZoomControl } from "./ZoomControl";
import { SkillPanel } from "./SkillPanel";
import { useTooltip } from "./Tooltip";
import { buffsFor, movedUse, partyWindows, repeats, type PartyBuff } from "../engine/partyBuffs";
import { caretTime, Timeline } from "./Timeline";

/** The default gear set of a job. */
export interface Selection { rowId: string; ids: Set<string>; caret: number }
export interface Toast { text: string; tone: "info" | "bad"; action?: { label: string; run: () => void } }
type Dialog = { kind: "gear"; rowId: string | null } | { kind: "focus" } | { kind: "spread"; rowId: string } | { kind: "waste"; rowId: string } | { kind: "clips"; rowId: string } | { kind: "lost"; rowId: string } | { kind: "log" } | { kind: "credits" } | { kind: "update" } | { kind: "forget-key" } | { kind: "delete-plan"; plan: Plan } | { kind: "delete-log"; fight: Fight } | { kind: "delete-row"; row: Row } | { kind: "unsaved"; title: string; note: string; go: string; /** Saving first would only bring back the same plan. */ noSave?: boolean; run: () => void } | null;

const SETTINGS_KEY = "rotation-planner:settings";
function loadSettings(): Settings {
  try {
    const s = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? "{}") as Partial<Settings> & { v?: number };
    // 100 was the default before, so a saved 100 from then was never a choice.
    if (!s.v && s.extraLockMs === 100) delete s.extraLockMs;
    const num = (v: unknown, max: number, d: number) => (typeof v === "number" && v >= 0 && v <= max ? v : d);
    return { extraLockMs: num(s.extraLockMs, 500, DEFAULT_SETTINGS.extraLockMs), partyBonusPct: num(s.partyBonusPct, 5, DEFAULT_SETTINGS.partyBonusPct), pullHitMs: num(s.pullHitMs, MAX_PULL_HIT_MS, DEFAULT_SETTINGS.pullHitMs!), partyBuffs: s.partyBuffs === true };
  } catch { return DEFAULT_SETTINGS; }
}

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function App() {
  const [h, dispatch] = useReducer(reducer, null, () => {
    const plan = newPlan(PRESET_FIGHTS[0]!.id, defaultGear("DRK", PRESET_FIGHTS[0]!.id), JOBS.DRK!.patch);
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
  /** Where the right-click menu is open. */
  const [menu, setMenu] = useState<{ x: number; y: number; spot?: { rowId: string; index: number; ms: number; free: boolean } } | null>(null);
  const closeMenu = useCallback(() => setMenu(null), []);
  /** What was copied, and how long after the first one each was used. */
  const clipboard = useRef<{ step: Step; afterMs: number }[]>([]);
  const ready = useRef(false);

  const say = useCallback((text: string, tone: Toast["tone"] = "info", action?: Toast["action"]) => setToast({ text, tone, action }), []);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), Math.max(toast.action ? 8000 : 4500, toast.text.length * 60));
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    if (canUseLogs) hasKey().then(setLogKey, (e) => { setLogKey(false); say(`Couldn't check for a saved FF Logs key: ${errorText(e)}`, "bad"); });
  }, [say]);

  const [update, setUpdate] = useState<Update | null>(null), [version, setVersion] = useState<string | null>(null);
  useEffect(() => {
    void appVersion().then(setVersion, () => {});
    // Being offline is no reason to bother anyone. The button in the side menu does say what went wrong.
    void findUpdate().then(setUpdate, () => {});
  }, []);
  const lookForUpdate = async () => {
    try {
      const found = await findUpdate();
      setUpdate(found);
      if (found) setDialog({ kind: "update" }); else say("You have the newest version");
    } catch (e) { say(`Couldn't look for updates: ${errorText(e)}`, "bad"); }
  };

  // ── Load once, then keep a draft so a crash never loses work ──
  useEffect(() => {
    void (async () => {
      try {
        const [p, f, g, d] = await Promise.all([loadAll("plans"), loadAll("fights"), loadAll("gear"), loadAll("draft")]);
        setPlans(p.items); setMyFights(f.items.map(withRealLevel)); setMyGear(g.items);
        const draft = d.items[0];
        const at = (draft && [...PRESET_FIGHTS, ...f.items.map(withRealLevel)].find((x) => x.id === draft.fightId)?.levelSync) ?? 100;
        if (draft && (draft.killTimes || draft.rows.some((r) => r.steps.length))) dispatch({ do: "load", plan: fitToLevel(draft, at), saved: false });
        const bad = p.bad + f.bad + g.bad + d.bad;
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
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify({ ...settings, v: 1 })); } catch { /* only a convenience */ }
  }, [settings]);

  // ── Derived ──
  const fights = useMemo(() => [...PRESET_FIGHTS, ...myFights], [myFights]);
  const gearSets = useMemo(() => [...DEFAULT_GEAR, ...myGear].filter((g) => g.job === plan.job), [myGear, plan.job]);
  const fullFight = fights.find((f) => f.id === plan.fightId) ?? PRESET_FIGHTS[0]!;
  const fight = useMemo(() => withKillTimes(fullFight, plan.killTimes), [fullFight, plan.killTimes]);
  /** The job as it is at this fight's level. */
  const JOB = jobAt(JOBS[plan.job] ? plan.job : "DRK", fight.levelSync);
  const gearOf = useCallback((id: string | null) => gearSets.find((g) => g.id === (id ?? plan.gearSetId)) ?? gearSets[0]!, [gearSets, plan.gearSetId]);
  /** The item level this fight lowers gear to. Saved sets always keep their full stats. */
  const syncTo = syncLevel(GEAR_LIBRARY[JOB.job]!, fight);
  const inFight = useCallback((g: GearSet) => syncedSet(GEAR_LIBRARY[JOB.job]!, JOB, g, syncTo), [JOB, syncTo]);
  const inputOf = useCallback((r: Row): SimInput => ({
    job: JOB, fight, gear: inFight(gearOf(r.gearSetId)), steps: r.steps, prepullMs: r.prepullMs, focus: plan.focus, settings, procs: plan.procRates, happened: !!r.log,
    party: settings.partyBuffs ? partyWindows(r.party, JOB, fight) : undefined,
  }), [JOB, fight, gearOf, inFight, plan.focus, plan.procRates, settings]);
  // Each row is only worked out again when it changes, and a change that was tried first is already there.
  const known = useMemo(() => { void inputOf; return new WeakMap<Step[], { row: Row; sim: SimResult }>(); }, [inputOf]);
  const simOf = useCallback((r: Row): SimResult => {
    const was = known.get(r.steps);
    if (was && was.row.gearSetId === r.gearSetId && was.row.prepullMs === r.prepullMs && was.row.party === r.party && !was.row.log === !r.log) return was.sim;
    const sim = simulate(inputOf(r));
    known.set(r.steps, { row: r, sim });
    return sim;
  }, [known, inputOf]);
  const sims = useMemo(() => plan.rows.map(simOf), [plan.rows, simOf]);
  // Every row is measured up to the same moment: the end of the longest one.
  const untilMs = Math.max(...sims.map((s) => s.lastActionEndMs));
  const sums = useMemo(() => sims.map((s) => totals(s, fight, untilMs)), [sims, fight, untilMs]);

  const waste = useMemo(() => sims.map((s) => wasteOf(JOB, fight, s, plan.focus?.initialState)), [JOB, fight, sims, plan.focus]);

  /** What the row the gear window is open for (or the selected one) does with another set. */
  const gearRowId = dialog?.kind === "gear" ? dialog.rowId ?? sel.rowId : null;
  const rateGear = useCallback((g: GearSet) => {
    const r = plan.rows.find((x) => x.id === gearRowId);
    if (!r?.steps.length) return null;
    const sim = simulate({ ...inputOf(r), gear: inFight(g) }), t = totals(sim, fight, sim.lastActionEndMs);
    return { dps: t.dps, problems: t.problems };
  }, [plan.rows, gearRowId, inputOf, inFight, fight]);

  const rowIndex = Math.max(0, plan.rows.findIndex((r) => r.id === sel.rowId));
  const row = plan.rows[rowIndex]!;
  const caret = Math.min(sel.caret, row.steps.length);
  /** The first selected action. Unsnapping and dragging act on it, and the others follow. */
  const lead = row.steps.find((s) => sel.ids.has(s.id));
  const availability = useMemo(() => {
    // A real pull can't be changed, so there's nothing to try.
    if (row.log) return new Map();
    const places = tryPlaces(inputOf(row), JOB.actions.map((a) => ({ index: slotFor(JOB, row.steps, sims[rowIndex]!, caret, a.id), step: { id: "probe", actionId: a.id } })));
    return new Map(JOB.actions.map((a, i) => [a.id, places[i]!]));
  }, [JOB, inputOf, row, rowIndex, sims, caret]);
  const lit = useMemo(() => (row.log ? new Map() : hints(JOB, sims[rowIndex]!, (a) => slotFor(JOB, row.steps, sims[rowIndex]!, caret, a.id), availability, plan.focus?.initialState)), [JOB, row, sims, rowIndex, caret, availability, plan.focus]);

  // ── Edits ──
  // Any edit clears the message, so its button can't act on a row that has changed since.
  const edit = (change: (p: Plan) => Plan) => { setToast(null); dispatch({ do: "edit", change }); };
  const full = plan.rows.length >= MAX_ROWS;
  const duplicate = (r: Row) => {
    if (full) return say(`A plan can have ${MAX_ROWS} rows`);
    const sim = sims[plan.rows.findIndex((x) => x.id === r.id)]!;
    edit(r.log ? (p) => ({ ...p, rows: [...p.rows, planFromLog(r, sim, (steps) => simulate({ ...inputOf(r), steps, happened: false }))] }) : addRow(r));
  };
  // ── Party buffs. A row from a log can have them too: they change its damage, not what you pressed. ──
  /** Where the right-click menu of a party buff is open. */
  const [partyMenu, setPartyMenu] = useState<{ x: number; y: number; rowId: string; id: string } | null>(null);
  const addParty = (r: Row, buff: string, ms: number) => void (fromLog(r) || edit(putParty(r.id, [{ id: newId(), buff, atMs: Math.round(ms) }])));
  const addPartyHere = (b: PartyBuff) => { const s = sims[rowIndex]!; addParty(row, b.id, Math.min(s.windowEndMs - 1000, caretTime(s, caret, s.windowStartMs))); };
  const moveParty = (r: Row, id: string, atMs: number) => { const u = r.party?.find((y) => y.id === id); if (u) edit(putParty(r.id, [movedUse(u, atMs)])); };
  /** Party buffs that were copied, to paste on any row, in this plan or the next one that's opened. */
  const [copied, setCopied] = useState<PartyUse[]>([]);
  /** Only the buffs, at exactly the same times. */
  const copyItems = (r: Row) => {
    const uses = r.party ?? [], can = plan.rows.filter((y) => y !== r && !y.log);
    if (!settings.partyBuffs || !uses.length) return [];
    return [
      { label: `Copy only the party buffs (${uses.length})`, run: () => { setCopied(uses); say(`Copied ${uses.length} party buffs. Right-click an empty part of another row to paste them`); } },
      ...can.map((y) => ({ label: `Put only the party buffs on ${y.label}`, run: () => edit(copyParty(uses, (z) => z.id === y.id)) })),
      ...(can.length > 1 ? [{ label: "Put only the party buffs on every row", run: () => edit(copyParty(uses, (z) => z.id !== r.id)) }] : []),
    ];
  };
  const pasteItems = (r: Row) => (settings.partyBuffs && copied.length && !r.log ? [{ label: `Paste ${copied.length} party buffs${r.party?.length ? " in place of these" : ""}`, run: () => edit(copyParty(copied, (z) => z.id === r.id)) }] : []);
  const partyItems = () => {
    const r = plan.rows.find((y) => y.id === partyMenu?.rowId), i = plan.rows.indexOf(r!), w = sims[i]?.party.find((y) => y.id === partyMenu?.id), use = r?.party?.find((y) => y.id === w?.id);
    if (!r || !w || !use) return [];
    const times = repeats(w.buff, w.startMs, sims[i]!.windowEndMs), count = r.party!.filter((u) => u.buff === use.buff).length;
    if (r.log) return copyItems(r);
    return [
      ...(w.buff.strengths ?? []).map((s, n) => ({ label: s.label, heading: n ? undefined : w.buff.name, on: w.strength === n, run: () => edit(putParty(r.id, [{ ...use, strength: n }])) })),
      { label: `Repeat every ${(w.buff.repeatMs ?? w.buff.cooldownMs) / 1000}s until the end`, disabled: !times.length,
        // Later uses are replaced, so doing it again after moving one doesn't pile them up.
        run: () => edit((p) => putParty(r.id, times.map((atMs) => ({ id: newId(), buff: use.buff, atMs })))(dropParty(r.id, (u) => u.buff === use.buff && u.atMs > use.atMs)(p))) },
      ...copyItems(r),
      { label: "Remove", keys: "Delete", run: () => edit(dropParty(r.id, (u) => u.id === use.id)) },
      ...(count > 1 ? [{ label: `Remove all ${count} in this row`, run: () => edit(dropParty(r.id, (u) => u.buff === use.buff)) }] : []),
    ];
  };
  /** A row from a log shows what really happened, so it can't be changed. */
  const fromLog = (r: Row) => {
    if (r.log) say("This row is a real pull, so it can't be changed", "info", full ? undefined : { label: "Make a copy I can edit", run: () => duplicate(r) });
    return !!r.log;
  };
  const pullRow = (job: JobData, logFight: Fight, gear: GearSet, report: LogReport, others: LogReport[]) => {
    const { log } = playLog({ job, fight: logFight, gear, settings, procs: plan.procRates }, report);
    if (!log.steps.length) throw new Error("That log has no skills PPDP knows");
    const { party, complete } = partyFromLog(report, others), can = new Set(buffsFor(job).map((b) => b.id)), got = party.filter((u) => can.has(u.buff)).length;
    const about = [
      got && !settings.partyBuffs ? `It has ${got} party buffs. Turn on "Party buffs" under Fights and plans to see and count them.` : "",
      complete ? "" : "This log was imported before PPDP saved party buffs, so healers' ones, cards and dance partner ones are missing. Import it again to get them.",
    ].filter(Boolean).join(" ");
    const row: Row = { ...newRow("Real pull", log.steps), ...(party.length ? { party } : {}), prepullMs: Math.min(30_000, Math.ceil(Math.max(0, -log.steps[0]!.atMs!) / 500) * 500), log: true };
    return { row, log, about };
  };
  /** Draws an imported pull of the plan's own fight as a row. Returns what's worth knowing about it. */
  const addLogRow = (imported: Fight, report: LogReport, others: LogReport[]): string => {
    const logFight = withRealLevel(imported);
    if (full) throw new Error(`A plan can have ${MAX_ROWS} rows. Remove one first`);
    const job = jobAt(plan.job, logFight.levelSync), lib = GEAR_LIBRARY[plan.job]!, gear = syncedSet(lib, job, gearOf(null), syncLevel(lib, logFight)), { row: added, log, about } = pullRow(job, logFight, gear, report, others), gcd = gcdFromLog(job, report), mine = recastWithSpeed(2500, gear.stats.skillSpeed, 0, levelOf(job));
    edit((p) => ({ ...p, rows: [...p.rows, added] }));
    setSel({ rowId: added.id, ids: new Set(), caret: 0 });
    return [`Added ${log.steps.length} skills as a row.`, log.before.length ? `Logs start at the pull, so PPDP worked out what came before it: ${log.before.join(", ")}.` : "", gcd && !job.haste && Math.abs(gcd - mine) > 25 ? `Your GCD was about ${(gcd / 1000).toFixed(2)}s, and this plan's gear gives ${(mine / 1000).toFixed(2)}s.` : "", about].filter(Boolean).join(" ");
  };
  /**
   * Makes a change to a row if it works. Refuses when a changed action can't be used there, or
   * when it leaves a later use of the same skill on cooldown. Other later problems only get a warning.
   */
  const attempt = (r: Row, steps: Step[], changed: Set<string>, opts: { select: Set<string>; anyway?: string; fix?: (() => Toast["action"]) | undefined; reorder?: boolean }) => {
    if (fromLog(r)) return;
    const before = simOf(r), after = simOf({ ...r, steps });
    const { own, tooSoon, broken } = effectsOf(JOB, before, after, changed);
    const commit = () => {
      edit(editRow(r.id, (x) => ({ ...x, steps })));
      setSel({ rowId: r.id, ids: opts.select, caret: steps.findLastIndex((s) => opts.select.has(s.id)) + 1 });
    };
    const anyway = opts.anyway ? { label: opts.anyway, run: () => { commit(); setToast(null); } } : undefined;
    // Reordering may break a combo on the way to something better, so only cooldowns stop it.
    if (own && !(opts.reorder && own.problem!.code !== "cooldown")) { say(own.problem!.text, "bad", opts.fix?.() ?? (opts.reorder ? anyway : undefined)); return; }
    if (tooSoon) {
      const name = JOB.actions.find((a) => a.id === tooSoon.actionId)!.name;
      say(`${name} is used again at ${formatTime(tooSoon.pressMs, 1)}. It wouldn't be off cooldown by then`, "bad",
        opts.fix?.() ?? anyway);
      return;
    }
    commit();
    const bad = broken + (own ? 1 : 0);
    if (bad) say(`${bad} action${bad > 1 ? "s" : ""} no longer work${bad > 1 ? ". They're" : "s. It's"} marked in red.`, "bad", { label: "Undo", run: () => dispatch({ do: "undo" }) });
    else setToast(null);
  };
  const place = (target: Row, at: number, a: ActionDef, waitMs = 0, breakCombo = false) => {
    if (fromLog(target)) return;
    const index = slotFor(JOB, target.steps, simOf(target), at, a.id);
    const step: Step = { id: newId(), actionId: a.id, ...(waitMs ? { waitMs } : {}) };
    const r = tryPlace(inputOf(target), index, step, breakCombo);
    if (r.problem) {
      const wait = r.waitMs;
      say(r.problem.text, "bad", wait > 0 ? { label: `Place it ${secondsLeft(wait)}s later`, run: () => place(target, index, a, wait, breakCombo) }
        : !breakCombo && canBreakFor(target, index, a) ? { label: "Break the combo", run: () => place(target, index, a, waitMs, true) } : undefined);
      return;
    }
    const added: Step[] = [...r.fill.map((f) => ({ id: newId(), actionId: f.id })), step];
    if (breakCombo) added[0] = { ...added[0]!, breaksCombo: true };
    attempt(target, [...target.steps.slice(0, index), ...added, ...target.steps.slice(index)], new Set(added.map((s) => s.id)), { select: new Set([step.id]), anyway: "Place it anyway" });
  };
  /** Would it work here if the combo under way were dropped? */
  const canBreakFor = (target: Row, index: number, a: ActionDef) => {
    const input = inputOf(target), probe = { id: "probe", actionId: a.id };
    return tryPlace(input, index, probe).problem?.code === "combo" && !tryPlace(input, index, probe, true).problem;
  };
  /** For a toast: offers the closest time that isn't on cooldown. */
  const offerNearest = (r: Row, a: ActionDef | undefined, ignore: Set<string>, ms: number, go: (ms: number) => void) => (): Toast["action"] => {
    const near = a && cooldownCheck(JOB, simOf(r), a, ignore, plan.focus?.initialState).nearest(ms);
    return near === undefined || near === null || near === ms ? undefined : { label: `Put it at ${formatTime(near, 1)}`, run: () => go(near) };
  };
  /** The earliest time an unsnapped action can have: where the row starts. */
  const floorOf = (r: Row) => plan.focus?.startMs ?? -r.prepullMs;
  /** Drops a skill from the panel at a time, unsnapped. A later combo skill brings the ones before it. */
  const placeFree = (target: Row, a: ActionDef, ms: number, breakCombo = false) => {
    if (fromLog(target)) return;
    const input = inputOf(target), sim = simOf(target);
    const at = Math.max(floorOf(target), Math.round(ms)), index = indexAtTime(target.steps, sim, at);
    const alone: Step = { id: newId(), actionId: a.id, atMs: at };
    const combo = tryInsert(input, index, alone, sim).problem?.code === "combo";
    const fill = combo ? tryPlace(input, index, { id: alone.id, actionId: a.id }, breakCombo).fill : [];
    const added: Step[] = fill.length ? [...fill.map((f, i) => ({ id: newId(), actionId: f.id, ...(i ? {} : { atMs: at }) })), { id: alone.id, actionId: a.id }] : [alone];
    if (breakCombo) added[0] = { ...added[0]!, breaksCombo: true };
    const offerBreak = combo && !fill.length && !breakCombo && canBreakFor(target, index, a) ? (): Toast["action"] => ({ label: "Break the combo", run: () => placeFree(target, a, ms, true) }) : undefined;
    attempt(target, [...target.steps.slice(0, index), ...added, ...target.steps.slice(index)], new Set(added.map((s) => s.id)),
      { select: new Set([alone.id]), fix: offerBreak ?? offerNearest(target, a, new Set(), at, (t) => placeFree(target, a, t, breakCombo)) });
  };
  const deleteSelected = () => {
    if (!sel.ids.size || fromLog(row)) return;
    const first = row.steps.findIndex((s) => sel.ids.has(s.id));
    edit(removeSteps(row.id, sel.ids, sims[rowIndex]!));
    setSel({ rowId: row.id, ids: new Set(), caret: Math.max(0, first) });
  };
  /** Puts the chosen actions at a time. If the ones before run into it, its time becomes the first one that works. */
  const putAt = (r: Row, ids: Set<string>, ms: number) => {
    if (fromLog(r)) return;
    const sim = sims[plan.rows.findIndex((y) => y.id === r.id)]!;
    const lead = r.steps.find((s) => ids.has(s.id));
    if (!lead) return;
    const at = Math.max(floorOf(r), Math.min(sim.windowEndMs - 1000, Math.round(ms)));
    const tried = placeAt(r.id, ids, at, sim)(plan).rows.find((y) => y.id === r.id)!;
    const real = simOf(tried).steps.find((s) => s.stepId === lead.id)!.pressMs;
    const steps = tried.steps.map((s) => (s.id === lead.id ? { ...s, atMs: Math.max(at, real) } : s));
    attempt(r, steps, ids, { select: ids, fix: offerNearest(r, JOB.actions.find((x) => x.id === lead.actionId), ids, at, (t) => putAt(r, ids, t)) });
  };
  const moveInChain = (r: Row, ids: Set<string>, index: number) => attempt(r, moveSteps(r.id, ids, moveSlot(JOB, r.steps, simOf(r), ids, index))(plan).rows.find((x) => x.id === r.id)!.steps, ids, { select: ids, anyway: "Move it anyway", reorder: true });
  const toggleSnap = () => {
    if (!lead) return;
    if (lead.atMs === undefined) putAt(row, sel.ids, sims[rowIndex]!.steps.find((s) => s.stepId === lead.id)!.pressMs);
    else attempt(row, snapBack(row.id, sel.ids)(plan).rows[rowIndex]!.steps, sel.ids, { select: sel.ids, anyway: "Snap it anyway", reorder: true });
  };
  const plural = (n: number) => `${n} action${n > 1 ? "s" : ""}`;
  /** Pastes into the chain, or, given a time, unsnapped at that time with any gaps inside the copy kept. */
  const paste = (target: Row, index: number, atMs?: number) => {
    const copied = clipboard.current;
    if (!copied.length) return say("Nothing copied yet. Select some actions and press Ctrl+C");
    const at = atMs === undefined ? undefined : Math.round(atMs);
    const steps = copied.map(({ step, afterMs }, i): Step => ({ ...step, id: newId(), ...(i ? {} : { waitMs: undefined }), atMs: at === undefined || (i && step.atMs === undefined) ? undefined : at + afterMs }));
    const where = at === undefined ? slotFor(JOB, target.steps, simOf(target), index, steps[0]!.actionId) : indexAtTime(target.steps, simOf(target), at);
    const ids = new Set(steps.map((s) => s.id));
    attempt(target, [...target.steps.slice(0, where), ...steps, ...target.steps.slice(where)], ids, { select: ids, anyway: "Paste anyway", reorder: true });
  };
  const copy = () => {
    const chosen = row.steps.map((step, i) => ({ step, pressMs: sims[rowIndex]!.steps[i]!.pressMs })).filter((x) => sel.ids.has(x.step.id));
    if (!chosen.length) return;
    clipboard.current = chosen.map(({ step, pressMs }) => ({ step, afterMs: pressMs - chosen[0]!.pressMs }));
    say(`Copied ${plural(chosen.length)}. Right-click where you want ${chosen.length > 1 ? "them" : "it"}, or press Ctrl+V to paste at the line`);
  };
  const openPlan = (p: Plan, saved: boolean) => {
    setToast(null);
    dispatch({ do: "load", plan: fitToLevel(p, fights.find((f) => f.id === p.fightId)?.levelSync ?? 100), saved });
    setSel({ rowId: p.rows[0]!.id, ids: new Set(), caret: p.rows[0]!.log ? 0 : p.rows[0]!.steps.length });
  };
  /** Work that would be missed: unsaved, and more than an empty plan. */
  const atRisk = h.saved !== plan && (plan.rows.some((r) => r.steps.length > 0) || !!plan.killTimes || !!plan.focus);
  /** Asks first if that would take unsaved work away. */
  const guard = (ask: { title: string; note: string; go: string; noSave?: boolean }, run: () => void) => (atRisk ? setDialog({ kind: "unsaved", ...ask, run }) : run());
  /** Opens one job's pull from an imported log, without downloading it again. Next to your plan if it's for the same job and fight, or else as a new one. */
  const loadAs = async (imported: Fight, logName: string) => {
    const logFight = withRealLevel(imported);
    const job = jobAt(Object.values(JOBS).find((j) => j.logName === logName)!.job, logFight.levelSync);
    try {
      const pulls = (await loadPulls(logFight.id))?.jobs ?? [], report = pulls.find((x) => x.job === logName);
      if (!report) throw new Error("That pull isn't saved on this PC. Import the log again to get it back");
      if (job.job === plan.job && logFight.id === plan.fightId && !full && plan.rows.some((r) => r.steps.length) && !plan.rows.some((r) => r.log)) { const text = addLogRow(logFight, report, pulls); setDialog(null); say(text); return; }
      guard({ title: `Load the log as ${job.name}?`, note: "It opens as a new plan, in place of this one.", go: "Load" }, () => {
        try {
          const set = [...DEFAULT_GEAR, ...myGear].find((g) => g.id === gearFor(job.job, logFight))!, lib = GEAR_LIBRARY[job.job]!;
          const { row, about } = pullRow(job, logFight, syncedSet(lib, job, set, syncLevel(lib, logFight)), report, pulls);
          openPlan({ ...newPlan(logFight.id, set.id, job.patch, job.job), name: `${logFight.name}, ${job.name}`.slice(0, 120), rows: [row] }, true);
          setDialog(null);
          if (about) say(about);
        } catch (e) { setDialog(null); say(errorText(e), "bad"); }
      });
    } catch (e) { setDialog(null); say(errorText(e), "bad"); }
  };
  const openSaved = (p: Plan) => { if (p.id === plan.id && !dirty) return; if (!fights.some((f) => f.id === p.fightId)) { say(`"${p.name}" needs a log that was deleted. Import the log again to open it`, "bad"); return; } guard({ title: `Open "${p.name}"?`, note: p.id === plan.id ? "This goes back to how you last saved it." : "It opens in place of this plan.", go: "Open", noSave: p.id === plan.id }, () => { openPlan(p, true); if (dirty) say(`Opened "${p.name}"`, "info", { label: "Go back", run: () => dispatch({ do: "undo" }) }); }); };
  /** Skills don't carry over to another job, so a plan with any in it is left alone and a new one starts. */
  const switchJob = (job: string) => guard({ title: `Switch to ${JOBS[job]!.name}?`, note: "Skills don't carry over to another job, so this starts a new plan in place of this one.", go: "Switch" }, () => {
    clipboard.current = [];
    const next = newPlan(plan.fightId, gearFor(job, fullFight), JOBS[job]!.patch, job);
    if (!plan.rows.some((r) => r.steps.length)) { openPlan({ ...next, id: plan.id, name: plan.name, killTimes: plan.killTimes }, false); return; }
    openPlan({ ...next, killTimes: plan.killTimes }, true);
    say(`Started a new ${JOBS[job]!.name} plan`, "info", { label: "Go back", run: () => dispatch({ do: "undo" }) });
  });
  /**
   * Starts a blank plan for another fight. Nothing in the rows carries over, because it was planned
   * around the old fight. A built-in set follows the fight if the new fight has its own preset, or
   * the old one's preset is in use. Your own sets stay.
   */
  const openFight = (to: Fight) => {
    const g = gearOf(null), best = gearFor(plan.job, to), forNew = gearSets.find((x) => x.id === best)!;
    const swap = g.origin === "default" && g.fight !== forNew.fight, had = plan.rows.some((r) => r.steps.length);
    openPlan(blankFor(plan, to.id, swap ? best : plan.gearSetId, plans.some((p) => p.id === plan.id)), true);
    if (had) say(`Started a blank plan for ${to.name}`, "info", { label: "Go back", run: () => dispatch({ do: "undo" }) });
    else if (swap) say(`Gear changed to ${forNew.name}`, "info", { label: "Keep the old gear", run: () => edit((p) => ({ ...p, gearSetId: g.id })) });
  };
  const switchFight = (id: string) => {
    const to = fights.find((f) => f.id === id);
    if (to && id !== plan.fightId) guard({ title: `Change the fight to ${to.name}?`, note: "This starts a blank plan for the new fight, in place of this one.", go: "Change" }, () => openFight(to));
  };
  const savePlan = async (asNew: boolean) => {
    const p = { ...plan, id: asNew ? newId() : plan.id === "current" ? newId() : plan.id, name: asNew ? `${plan.name} (copy)`.slice(0, 120) : plan.name, updatedAt: new Date().toISOString() };
    try {
      await save("plans", p);
      dispatch({ do: "saved", plan: p });
      setPlans((all) => [p, ...all.filter((x) => x.id !== p.id)]);
      say(`Saved "${p.name}"`);
      return true;
    } catch (e) { say(`Couldn't save: ${errorText(e)}`, "bad"); return false; }
  };
  /** Renames the saved copy only. Unsaved changes to an open plan stay unsaved. */
  const renamePlan = async (p: Plan, name: string) => {
    const next = { ...p, name };
    try { await save("plans", next); } catch (e) { return say(`Couldn't rename: ${errorText(e)}`, "bad"); }
    setPlans((all) => all.map((x) => (x.id === p.id ? next : x)));
    if (plan.id !== p.id) return;
    if (h.saved === plan) dispatch({ do: "saved", plan: { ...plan, name } }); else edit((x) => ({ ...x, name }));
  };
  const deletePlan = async (p: Plan) => {
    setDialog(null);
    try { await remove("plans", p.id); } catch (e) { return say(`Couldn't delete: ${errorText(e)}`, "bad"); }
    setPlans((all) => all.filter((x) => x.id !== p.id));
    say(`Deleted "${p.name}"`, "info", { label: "Undo", run: () => { void save("plans", p).then(() => setPlans((all) => [p, ...all]), (e) => say(`Couldn't bring it back: ${errorText(e)}`, "bad")); } });
  };
  const deleteLog = async (f: Fight) => {
    setDialog(null);
    const open = plan.fightId === f.id, was = { plan, saved: h.saved === plan };
    // Read first, so Undo can bring them back. If they can't be read, there's nothing to bring back.
    const pulls = await loadPulls(f.id).catch(() => null);
    try { await remove("fights", f.id); await removePulls(f.id); } catch (e) { return say(`Couldn't delete: ${errorText(e)}`, "bad"); }
    const home = PRESET_FIGHTS[0]!.id, next = newPlan(home, defaultGear(plan.job, home), JOB.patch, plan.job);
    dispatch({ do: "drop-fight", fightId: f.id, next });
    if (open) setSel({ rowId: next.rows[0]!.id, ids: new Set(), caret: 0 });
    setMyFights((all) => all.filter((x) => x.id !== f.id));
    say(`Deleted "${f.name}"`, "info", { label: "Undo", run: () => void (async () => {
      try {
        if (pulls) await savePulls(pulls);
        await save("fights", f);
        setMyFights((all) => [...all.filter((x) => x.id !== f.id), f]);
        if (open) openPlan(was.plan, was.saved);
      } catch (e) { say(`Couldn't bring it back: ${errorText(e)}`, "bad"); }
    })() });
  };
  /** Importing the plan's own fight again keeps the plan, and the section you were working on if it still fits. */
  const refreshFight = (f: Fight) => edit((p) => ({ ...p, killTimes: undefined, focus: p.focus && p.focus.endMs <= f.durationMs ? p.focus : null }));
  /** Saves an imported fight. It only opens by itself if no unsaved work is in the way. */
  const addFight = async (added: Fight): Promise<boolean> => {
    const f = withRealLevel(added);
    if (PRESET_FIGHTS.some((x) => x.id === f.id)) throw new Error("A built-in fight already uses that ID");
    await save("fights", f);
    setMyFights((all) => [...all.filter((x) => x.id !== f.id), f]);
    if (atRisk) return false;
    if (f.id === plan.fightId) refreshFight(f); else openFight(f);
    return true;
  };
  const importLogFight = async (r: LogImport) => {
    const jobs = r.reports.filter((x) => x.casts.length);
    if (jobs.length) await savePulls({ id: r.fight.id, jobs });
    return addFight({ ...r.fight, logJobs: jobs.map((x) => x.job) });
  };
  const importFile = async (file: File) => {
    try {
      const { kind, item } = await readImport(file);
      if (kind === "fights") {
        if (!(await addFight(item as Fight))) { say(`Imported "${item.name}". It's under Fights, so your plan stays as it is`); return; }
      } else if (kind === "gear") {
        const g = { ...(item as GearSet), id: newId(), origin: "custom" as const };
        await save("gear", g);
        setMyGear((all) => [...all, g]);
      } else {
        const p = { ...(item as Plan), id: newId() };
        if (!JOBS[p.job]) throw new Error(`That plan is for ${p.job}, which PPDP doesn't have yet`);
        await save("plans", p);
        setPlans((all) => [p, ...all]);
        guard({ title: `Open "${p.name}"?`, note: "It opens in place of this plan. It's under Saved plans too, so you can also open it later.", go: "Open" }, () => openPlan(p, true));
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
        // The action that was clicked still has the keyboard's focus, and its outline looks like a selection.
        const focused = document.activeElement?.closest<HTMLElement>(".block");
        focused?.blur();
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

  const { tip, tooltip } = useTooltip(JOB, (rowId) => inFight(gearOf(plan.rows.find((r) => r.id === rowId)?.gearSetId ?? null)), settings.partyBonusPct);
  const dirty = h.saved !== plan;
  const picked = sel.ids.size === 1 ? row.steps.findIndex((s) => sel.ids.has(s.id)) : -1;
  return (
    <div className="app">
      <header className="top">
        <h1 title="PuPu Damage Planner">PPDP</h1>
        <input className="plan-name" aria-label="Plan name" value={plan.name} maxLength={120}
          onChange={(e) => edit((p) => ({ ...p, name: e.target.value || " " }))} />
        <button className={dirty ? "primary" : ""} onClick={() => void savePlan(false)} title="Save (Ctrl+S)">{dirty ? "Save" : "Saved"}</button>
        {update && <button className="primary" onClick={() => setDialog({ kind: "update" })}>Update to {update.version}</button>}
        <span className="grow" />
        <JobPicker job={JOB} onPick={switchJob} pulls={jobsIn(fullFight).map((j) => j.job)} hasPull={plan.rows.some((r) => r.log)} onPull={(job) => void loadAs(fullFight, JOBS[job]!.logName)}
          plans={plans.filter((p) => p.fightId === plan.fightId).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))} planId={plan.id} onOpen={openSaved} />
        <button className="gear-name" onClick={() => setDialog({ kind: "gear", rowId: null })} title="Gear used by every row that follows the plan"><small className="roomy">Gear</small>{gearOf(null).name}</button>
        <button className={plan.focus ? "on" : ""} onClick={() => setDialog({ kind: "focus" })} title="Plan only part of the fight">
          <small>Showing</small>{plan.focus ? `${formatTime(plan.focus.startMs)} to ${formatTime(plan.focus.endMs)}` : "Whole fight"}
        </button>
        <KillTimes fight={fullFight} times={plan.killTimes ?? {}} onSet={(phase, ms) => edit((p) => setKillTime(p, fullFight, phase, ms))}
          logs={!canUseLogs ? "no" : logKey ? "yes" : "no-key"} onKey={() => setDialog({ kind: "log" })}
          onSetAll={(times) => edit((p) => Object.entries(times).reduce((q, [phase, ms]) => setKillTime(q, fullFight, phase, ms), p))} />
        <Luck job={JOB} rates={plan.procRates ?? {}} sim={sims[rowIndex]!} row={row} crit={inFight(gearOf(row.gearSetId)).stats.crit}
          onRate={(id, v) => edit((p) => { const rates = { ...p.procRates }; if (v === undefined) delete rates[id]; else rates[id] = v; return { ...p, procRates: Object.keys(rates).length ? rates : undefined }; })}
          onRoll={(roll) => edit(rollProcs(row.id, sims[rowIndex]!, roll))} />
        <ZoomControl zoom={zoom} onZoom={setZoom} />
        <span className="group">
          <button className="icon" onClick={() => dispatch({ do: "undo" })} disabled={!h.past.length} aria-label="Undo" title="Undo (Ctrl+Z)"><Icon name="undo" /></button>
          <button className="icon" onClick={() => dispatch({ do: "redo" })} disabled={!h.future.length} aria-label="Redo" title="Redo (Ctrl+Y)"><Icon name="redo" /></button>
        </span>
        <button className={menuOpen ? "on" : ""} aria-expanded={menuOpen} aria-controls="menu" onClick={() => setMenuOpen(!menuOpen)}><Icon name="menu" />Fights and plans</button>
      </header>
      <div className="middle">
        <main>
          <Timeline
            job={JOB} plan={plan} fight={fight} sims={sims} sums={sums} waste={waste} untilMs={untilMs} zoom={zoom} tip={tip} sel={{ ...sel, rowId: row.id, caret }}
            onZoom={setZoom} onSelect={setSel} gearName={(r) => gearOf(r.gearSetId).name}
            onDropSkill={(r, i, id) => { const a = JOB.actions.find((x) => x.id === id); if (a) place(r, i, a); }}
            onDropSkillAt={(r, ms, id) => { const a = JOB.actions.find((x) => x.id === id); if (a) placeFree(r, a, ms); }}
            onMove={moveInChain}
            onMenu={(r, id, x, y) => { if (sel.rowId !== r.id || !sel.ids.has(id)) setSel({ rowId: r.id, ids: new Set([id]), caret: r.steps.findIndex((s) => s.id === id) + 1 }); setMenu({ x, y }); }}
            onLaneMenu={(r, spot, x, y) => { setSel({ rowId: r.id, ids: new Set(), caret: spot.index }); setMenu({ x, y, spot: { rowId: r.id, ...spot } }); }}
            onPutAt={putAt}
            onGear={(r) => setDialog({ kind: "gear", rowId: r.id })}
            onSpread={(r) => setDialog({ kind: "spread", rowId: r.id })}
            onWaste={(r) => setDialog({ kind: "waste", rowId: r.id })}
            onClips={(r) => setDialog({ kind: "clips", rowId: r.id })}
            onLost={(r) => setDialog({ kind: "lost", rowId: r.id })}
            onRename={(r, label) => edit(editRow(r.id, (x) => ({ ...x, label })))}
            onPrepull={(r, prepullMs) => edit(editRow(r.id, (x) => ({ ...x, prepullMs })))}
            onDuplicate={duplicate}
            onRemoveRow={(r) => (r.steps.length || (settings.partyBuffs && r.party?.length) ? setDialog({ kind: "delete-row", row: r }) : edit(removeRow(r.id)))}
            onAddRow={() => edit(addRow())}
            onPartyAt={addParty} onPartyMove={moveParty} onPartyRemove={(r, id) => edit(dropParty(r.id, (u) => u.id === id))} onPartyMenu={(r, id, x, y) => setPartyMenu({ rowId: r.id, id, x, y })}
          />
          <Inspector
            job={JOB} step={picked >= 0 ? row.steps[picked]! : null} result={picked >= 0 ? sims[rowIndex]!.steps[picked]! : null}
            hits={sims[rowIndex]!.hits} pet={picked >= 0 ? sims[rowIndex]!.pets.find((x) => x.stepId === row.steps[picked]!.id) : undefined} last={sims[rowIndex]!.steps[caret - 1] ?? null} count={sel.ids.size}
            onChange={(patch) => picked >= 0 && !fromLog(row) && edit(editStep(row.id, row.steps[picked]!.id, patch))} onDelete={deleteSelected}
            unsnapped={lead?.atMs !== undefined} onTime={(ms) => putAt(row, sel.ids, ms)}
            onUnsnap={toggleSnap} onSnap={toggleSnap}
          />
        </main>
        <SideMenu onLog={() => setDialog({ kind: "log" })} hasKey={logKey === true} onForgetKey={() => setDialog({ kind: "forget-key" })}
          open={menuOpen}
          fights={fights} fight={fullFight} plans={plans} planId={plan.id} settings={settings} onSettings={setSettings}
          onFight={switchFight} onDeleteLog={(f) => setDialog({ kind: "delete-log", fight: f })} onCopyLink={(link) => void navigator.clipboard.writeText(link).then(() => say("Copied the log's link"), () => say(`Couldn't copy the link. Here it is: ${link}`, "bad"))} onLoadAs={(f, job) => void loadAs(f, job)} gear={gearOf(null)} syncTo={syncTo} version={version} onUpdate={() => void lookForUpdate()} onCredits={() => setDialog({ kind: "credits" })}
          onOpen={openSaved}
          onNew={() => guard({ title: "Start a new plan?", note: "It opens in place of this one.", go: "Start" }, () => openPlan(newPlan(fight.id, plan.gearSetId, JOB.patch, plan.job), true))}
          onSaveCopy={() => void savePlan(true)}
          onExport={(p) => download(p.name, p)}
          onImport={(f) => void importFile(f)}
          onRename={(p, name) => void renamePlan(p, name)}
          onDelete={(p) => setDialog({ kind: "delete-plan", plan: p })}
        />
      </div>
      <SkillPanel job={JOB} tip={tip} rowId={row.id} availability={availability} hints={lit} rowLabel={row.label} onPlace={(a) => place(row, caret, a)} party={settings.partyBuffs ? buffsFor(JOB) : null} onParty={addPartyHere} />
      {!menu && tooltip}
      {partyMenu && <ContextMenu x={partyMenu.x} y={partyMenu.y} onClose={() => setPartyMenu(null)} items={partyItems()} />}
      {menu?.spot && (
        <ContextMenu x={menu.x} y={menu.y} onClose={closeMenu} items={[{
          label: clipboard.current.length ? `Paste ${plural(clipboard.current.length)}${menu.spot.free ? ` at ${formatTime(menu.spot.ms, 1)}` : ""}` : "Nothing to paste", keys: menu.spot.free ? undefined : "Ctrl+V", disabled: !clipboard.current.length,
          run: () => { const { rowId, index, ms, free } = menu.spot!; const r = plan.rows.find((x) => x.id === rowId); if (r) paste(r, index, free ? ms : undefined); },
        }, ...((r) => (r ? [...copyItems(r), ...pasteItems(r)] : []))(plan.rows.find((x) => x.id === menu.spot!.rowId))]} />
      )}
      {menu && !menu.spot && lead && (
        <ContextMenu x={menu.x} y={menu.y} onClose={closeMenu} items={[
          { label: <><LockIcon open={lead.atMs !== undefined} />{lead.atMs === undefined ? "Unsnap" : "Snap back"}</>, run: toggleSnap },
          { label: "Copy", keys: "Ctrl+C", run: copy },
          { label: clipboard.current.length ? `Paste ${plural(clipboard.current.length)} after ${sel.ids.size > 1 ? "them" : "it"}` : "Nothing to paste", disabled: !clipboard.current.length, run: () => paste(row, row.steps.findLastIndex((s) => sel.ids.has(s.id)) + 1) },
          { label: "Remove", keys: "Delete", run: deleteSelected },
        ]} />
      )}
      {toast && (
        <div className={`toast ${toast.tone}`} role="status">
          {toast.text}
          {toast.action && <button onClick={() => { setToast(null); toast.action!.run(); }}>{toast.action.label}</button>}
        </div>
      )}
      {dialog?.kind === "log" && <LogDialog job={JOB.logName} jobs={Object.values(JOBS).map((j) => j.logName)} hasKey={logKey} onKeySaved={() => setLogKey(true)} fightId={plan.fightId} onImported={importLogFight} onUse={(f) => switchFight(f.id)} onRow={(r) => addLogRow(r.fight, r.report, r.reports)} onLoadAs={(f, job) => void loadAs(f, job)} onClose={() => setDialog(null)} />}
      {dialog?.kind === "spread" && <SpreadDialog rows={plan.rows.map((r, i) => ({ id: r.id, label: r.label, sim: sims[i]! }))} rowId={dialog.rowId} untilMs={untilMs} procs={!!JOB.chances} onClose={() => setDialog(null)} />}
      {(dialog?.kind === "waste" || dialog?.kind === "clips" || dialog?.kind === "lost") && (() => {
        const i = plan.rows.findIndex((r) => r.id === dialog.rowId), r = plan.rows[i];
        if (!r) return null;
        const show = (id: string) => { setSel({ rowId: r.id, ids: new Set([id]), caret: r.steps.findIndex((s) => s.id === id) + 1 }); setDialog(null); };
        if (dialog.kind === "lost") return <LostDialog job={JOB} row={r} sim={sims[i]!} fight={fight} onClose={() => setDialog(null)} onShow={show} />;
        return dialog.kind === "clips" ? <ClipsDialog job={JOB} row={r} sim={sims[i]!} onClose={() => setDialog(null)} onShow={show} />
          : <WasteDialog row={r} sim={sims[i]!} waste={waste[i]!} onClose={() => setDialog(null)} onShow={show} />;
      })()}
      {dialog?.kind === "credits" && <CreditsDialog onClose={() => setDialog(null)} />}
      {dialog?.kind === "forget-key" && <ForgetKeyDialog onClose={() => setDialog(null)} onForgotten={() => { setLogKey(false); setDialog(null); say("Your FF Logs key was removed from this PC"); }} />}
      {dialog?.kind === "update" && update && <UpdateDialog update={update} onClose={() => setDialog(null)} onInstall={async () => { await save("draft", { ...plan, id: "current" }); await installUpdate(); }} />}
      {dialog?.kind === "delete-log" && <DeleteLogDialog fight={dialog.fight} open={dialog.fight.id === plan.fightId} plans={plans.filter((x) => x.fightId === dialog.fight.id)} onClose={() => setDialog(null)} onDelete={() => void deleteLog(dialog.fight)} />}
      {dialog?.kind === "delete-plan" && <DeletePlanDialog plan={dialog.plan} open={dialog.plan.id === plan.id} onClose={() => setDialog(null)} onDelete={() => void deletePlan(dialog.plan)} />}
      {dialog?.kind === "delete-row" && <DeleteRowDialog row={dialog.row} last={plan.rows.length === 1} onClose={() => setDialog(null)} onDelete={() => { edit(removeRow(dialog.row.id)); setDialog(null); }} />}
      {dialog?.kind === "unsaved" && <UnsavedDialog plan={plan} title={dialog.title} note={dialog.note} go={dialog.go} onSave={dialog.noSave ? undefined : () => savePlan(false)} onClose={(goOn) => { setDialog(null); if (goOn) dialog.run(); }} />}
      {dialog?.kind === "focus" && (
        <FocusDialog job={JOB} fight={fight} focus={plan.focus} onClose={() => setDialog(null)}
          onApply={(focus) => { edit((p) => ({ ...p, focus })); setDialog(null); }} />
      )}
      {dialog?.kind === "gear" && (
        <GearDialog
          job={JOB} lib={GEAR_LIBRARY[JOB.job]!} fight={fight} syncTo={syncTo} rate={rateGear} sets={gearSets} planSetId={plan.gearSetId} row={plan.rows.find((r) => r.id === dialog.rowId) ?? null} onClose={() => setDialog(null)}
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
