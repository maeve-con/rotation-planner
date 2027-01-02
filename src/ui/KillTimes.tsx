import { useEffect, useState, type FormEvent } from "react";
import { guessKills, sameFight, type Guess, type Pull } from "../engine/guessKills";
import { killablePhases, type KillTimes as Times } from "../engine/killTimes";
import { formatTime } from "../engine/simulate";
import type { Fight } from "../engine/types";
import { reportPulls } from "../fflogs";
import { parseTime } from "./parseTime";
import { TopPanel } from "./TopPanel";

const PULLS_KEY = "rotation-planner:pulls";
/** Kept on this PC, so the guesses are still there next time. Only times and percentages. */
function loadPulls(fightId: string): Pull[] {
  try {
    const all = (JSON.parse(localStorage.getItem(PULLS_KEY) ?? "{}") as Record<string, unknown>)[fightId];
    const num = (v: unknown) => typeof v === "number" && Number.isFinite(v);
    return Array.isArray(all) ? (all as Pull[]).filter((p) => p && typeof p.key === "string" && num(p.durationMs) && (p.bossPercent === null || num(p.bossPercent)) && Array.isArray(p.phases) && p.phases.every((x) => x && typeof x.name === "string" && num(x.startMs))).slice(0, MAX_PULLS) : [];
  } catch { return []; }
}
function keepPulls(fightId: string, pulls: Pull[]) {
  try {
    const { [fightId]: _, ...rest } = JSON.parse(localStorage.getItem(PULLS_KEY) ?? "{}") as Record<string, unknown>;
    localStorage.setItem(PULLS_KEY, JSON.stringify(pulls.length ? { ...rest, [fightId]: pulls } : rest));
  } catch { /* only a convenience */ }
}
const MAX_PULLS = 2000;

/** `logs`: whether FF Logs can be used here. "no-key": once a key is added. */
export function KillTimes({ fight, times, logs, onSet, onSetAll, onKey }: { fight: Fight; times: Times; logs: "yes" | "no-key" | "no"; onSet: (phaseId: string, killMs: number | null) => void; /** Several at once, as one step to undo. */ onSetAll: (times: Times) => void; onKey: () => void }) {
  const phases = killablePhases(fight);
  const [pulls, setPulls] = useState<{ id: string; list: Pull[] }>({ id: "", list: [] });
  const mine = pulls.id === fight.id ? pulls.list : loadPulls(fight.id);
  const usePulls = (list: Pull[]) => { setPulls({ id: fight.id, list }); keepPulls(fight.id, list); };
  const guesses = mine.length && phases.length ? guessKills(fight, mine) : {};
  if (!phases.length) return null;
  const changed = phases.filter((p) => times[p.id] !== undefined).length;
  return (
    <TopPanel name="Kill times" title="When you expect each boss to die" on={Object.keys(times).length > 0}
      value={phases.length > 4 ? `${phases.length} phases${changed ? `, ${changed} changed` : ""}` : phases.map((p) => `${p.name.split(":")[0]} ${shown(times[p.id] ?? p.usualMs)}`).join(", ")}>
      {phases.map((p) => <KillTime key={`${fight.id}${p.id}`} name={p.name} longestMs={p.longestMs} usualMs={p.usualMs} earliestMs={p.earliestMs} killMs={times[p.id] ?? p.usualMs} guess={guesses[p.id]} asked={mine.length > 0} onSet={(v) => onSet(p.id, v)} />)}
      <FromPulls fight={fight} pulls={mine} guesses={guesses} logs={logs} onKey={onKey} onPulls={usePulls} onAll={(which) => onSetAll(Object.fromEntries(Object.entries(guesses).map(([id, g]) => [id, g[which]])))} />
      <p className="note">Counted from the start of the phase. {fight.note}</p>
    </TopPanel>
  );
}

/** Guesses for every phase from a report of your own pulls. */
function FromPulls({ fight, pulls, guesses, logs, onKey, onPulls, onAll }: { fight: Fight; pulls: Pull[]; guesses: Record<string, Guess>; logs: "yes" | "no-key" | "no"; onKey: () => void; onPulls: (p: Pull[]) => void; onAll: (which: "fastMs" | "expectedMs" | "slowMs") => void }) {
  const [link, setLink] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null);
  const read = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setError(null);
    try {
      const all = await reportPulls(link), found = all.filter((p) => sameFight(p.fight, fight.name));
      if (!found.length) { const there = [...new Set(all.map((p) => p.fight))]; throw new Error(there.length ? `No pulls of ${fight.name} in that report. It has ${there.slice(0, 3).join(", ")}` : "That report has no boss pulls yet"); }
      const known = new Set(found.map((p) => p.key));
      onPulls([...pulls.filter((p) => !known.has(p.key)), ...found.map(({ fight: _, ...p }) => p)].slice(-MAX_PULLS));
      setLink("");
    } catch (x) { setError(x instanceof Error ? x.message : String(x)); } finally { setBusy(false); }
  };
  const reports = new Set(pulls.map((p) => p.key.split("#")[0])).size;
  return (
    <div className="from-pulls">
      <h3>Guess from your group's pulls</h3>
      {pulls.length > 0 && <>
        <p>{pulls.length} pull{pulls.length > 1 ? "s" : ""} from {reports} report{reports > 1 ? "s" : ""}<button className="link" onClick={() => onPulls([])}>Clear</button></p>
        {Object.keys(guesses).length > 0
          ? <p className="set-all">Set all to <button onClick={() => onAll("fastMs")}>Fast</button><button onClick={() => onAll("expectedMs")}>Expected</button><button onClick={() => onAll("slowMs")}>Slow</button></p>
          : <p>None of them got far enough to say when a boss dies.</p>}
      </>}
      {logs === "no" ? <p>Only in the desktop app, because that's where your FF Logs key can be kept safely.</p>
      : logs === "no-key" ? <button onClick={onKey}>Add your FF Logs key first</button>
      : (
        <form onSubmit={(e) => void read(e)}>
          <input aria-label="Link to a report" value={link} disabled={busy} maxLength={500} spellCheck={false} placeholder={pulls.length ? "Add another report" : "Link to a report"} onChange={(e) => { setLink(e.target.value); setError(null); }} />
          <button disabled={busy || !link.trim()}>{busy ? "Reading…" : pulls.length ? "Add" : "Read"}</button>
        </form>
      )}
      {error && <p className="bad" role="alert">{error}</p>}
    </div>
  );
}

/** Rounded down, so 5:01.5 reads 5:01 like the guides. */
const shown = (ms: number) => formatTime(Math.floor(ms / 1000) * 1000);

function KillTime({ name, longestMs, usualMs, earliestMs, killMs, guess, asked, onSet }: { name: string; longestMs: number; usualMs: number; earliestMs: number; killMs: number; guess?: Guess; /** There are pulls to guess from. */ asked: boolean; onSet: (killMs: number) => void }) {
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
    <div className="slide">
      <label>{name}<input value={text} aria-label={`${name} kill time`} onChange={(e) => setText(e.target.value)} onBlur={typed} onKeyDown={(e) => { if (e.key === "Enter") typed(); }} /></label>
      <input type="range" min={Math.floor(earliestMs / 1000)} max={slide} value={Math.ceil(draft / 1000)} aria-label={`${name} kill time slider`} aria-valuetext={shown(draft)}
        onChange={(e) => { const ms = Math.max(earliestMs, Math.min(longestMs, +e.target.value * 1000)); setDraft(ms); setText(shown(ms)); }}
        onPointerUp={() => commit(draft)} onKeyUp={() => commit(draft)} />
      <small>{draft >= longestMs ? "Latest possible" : `Latest possible: ${shown(longestMs)}`}{killMs !== usualMs && <button className="link" onClick={() => commit(usualMs)}>Reset</button>}</small>
      {guess ? (
        <p className="guess" title={guess.from === "kills" ? "Fast and slow leave out your fastest and slowest fifth, if there are enough pulls" : "Worked out from how much HP the boss had left, so it's rough"}>
          {([["Fast", guess.fastMs], ["Expected", guess.expectedMs], ["Slow", guess.slowMs]] as const).map(([label, ms]) => <button key={label} aria-pressed={shown(ms) === shown(killMs)} className={shown(ms) === shown(killMs) ? "on" : ""} onClick={() => commit(ms)}>{label} <b>{shown(ms)}</b></button>)}
          <small>{guess.from === "kills" ? `from ${guess.count} kill${guess.count > 1 ? "s" : ""}` : `rough, from ${guess.count} pull${guess.count > 1 ? "s" : ""}`}</small>
        </p>
      ) : asked && <p>No pull says when this one dies yet.</p>}
    </div>
  );
}
