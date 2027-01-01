import { useEffect, useRef, useState } from "react";
import { formatTime } from "../engine/simulate";
import { fightLink, importLog, type ReportFight } from "../fflogs";
import { saveReport } from "../storage";

/** "DarkKnight" -> "Dark Knight" */
export const jobTitle = (id: string) => id.replace(/([a-z])([A-Z])/g, "$1 $2");

/** "2027-01-01 1542" */
const stamp = () => { const d = new Date(), two = (n: number) => String(n).padStart(2, "0"); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}${two(d.getMinutes())}${two(d.getSeconds())}`; };
const result = (f: ReportFight) => (f.boss ? (f.kill ? "Kill" : "Wipe") : "");

/** Every fight of a report: search, tick, then save all their timing reports in one file. */
export function FightPicker({ code, fights: all, job, jobs, onImport, onBack }: { code: string; fights: ReportFight[]; job: string; jobs: string[]; onImport: (link: string) => Promise<void>; onBack: () => void }) {
  const [search, setSearch] = useState("");
  const [picked, setPicked] = useState<ReadonlySet<number>>(new Set());
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<{ text: string; skipped: string[]; poor: string[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const stop = useRef(false), open = useRef(true);
  useEffect(() => { open.current = true; return () => { open.current = false; stop.current = true; }; }, []);

  // Classes without a job stone, healers and the like can't be planned here, so fights with only those aren't shown.
  const fights = all.map((f) => ({ ...f, jobs: [...new Set(f.jobs.filter((j) => jobs.includes(j)))] })).filter((f) => f.jobs.length), hidden = all.length - fights.length;
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = fights.filter((f) => { const text = `${f.id} ${f.name} ${f.jobs.map(jobTitle).join(" ")} ${result(f)}`.toLowerCase(); return words.every((w) => text.includes(w)); });
  const allOn = shown.length > 0 && shown.every((f) => picked.has(f.id));
  const chosen = fights.filter((f) => picked.has(f.id));
  const set = (ids: number[], on: boolean) => { const next = new Set(picked); ids.forEach((id) => (on ? next.add(id) : next.delete(id))); setPicked(next); setNote(null); };

  const save = async () => {
    stop.current = false; setError(null); setNote(null);
    const reports: unknown[] = [], measured = new Set<string>(), poor: string[] = [], skipped: string[] = [], left = new Set(picked);
    for (const [i, f] of chosen.entries()) {
      if (stop.current) break;
      const where = `Fight ${i + 1} of ${chosen.length}`;
      setBusy(where);
      try {
        const r = await importLog(fightLink(code, f.id), job, (text) => open.current && setBusy(`${where}: ${text}`), jobs);
        left.delete(f.id);
        if (!r.reports.length) { skipped.push(`${f.id}. ${f.name}: no damage from a job PPDP supports`); continue; }
        r.notes.filter((n) => n.includes("landing time")).forEach((n) => poor.push(`${f.id}. ${n}`));
        reports.push({ fight: r.fight, jobs: r.reports }); r.reports.forEach((x) => measured.add(jobTitle(x.job)));
      } catch (e) {
        const why = e instanceof Error ? e.message : String(e);
        skipped.push(`${f.id}. ${f.name}: ${why}`);
        // The rest would fail for the same reason.
        if (/hourly limit|refused the key/.test(why)) break;
      }
    }
    // Closed halfway: nobody is waiting for the file anymore.
    if (!open.current) return;
    // Its own name each time, so a second save from the same report never replaces the first.
    let where = "";
    if (reports.length) try { where = await saveReport(`${reports.length} timing reports ${code} ${stamp()}`, { reports }); }
    catch (e) { setBusy(null); setError(`Couldn't save: ${e instanceof Error ? e.message : String(e)}`); return; }
    setPicked(left); setBusy(null);
    setNote({ text: reports.length ? `Saved ${reports.length} fight${reports.length > 1 ? "s" : ""} in one file, ${where}. Jobs: ${[...measured].sort().join(", ")}.` : "Nothing was saved.", skipped, poor });
  };
  const importOne = async () => {
    setBusy("Starting"); setError(null);
    try { await onImport(fightLink(code, chosen[0]!.id)); } catch (e) { setError(e instanceof Error ? e.message : String(e)); } finally { if (open.current) setBusy(null); }
  };

  return (
    <>
      <div className="fields"><label className="full">Search by name, job, kill or wipe<input type="search" autoFocus value={search} disabled={!!busy} maxLength={100} onChange={(e) => setSearch(e.target.value)} /></label></div>
      <label className="fight-row all"><input type="checkbox" checked={allOn} disabled={!!busy || !shown.length} onChange={(e) => set(shown.map((f) => f.id), e.target.checked)} />{search ? `All ${shown.length} found` : `All ${shown.length} fights`}</label>
      <div className="fight-list">
        {shown.map((f) => {
          const who = f.jobs.map(jobTitle);
          return (
            <label key={f.id} className="fight-row" title={who.length > 1 ? who.join(", ") : undefined}>
              <input type="checkbox" checked={picked.has(f.id)} disabled={!!busy} onChange={(e) => set([f.id], e.target.checked)} />
              <span className="num">{f.id}</span><span className="name">{f.name}</span><span>{result(f)}</span><span>{who.length > 1 ? `${who.length} jobs` : who[0]}</span><span className="num">{formatTime(Math.round(f.durationMs / 1000) * 1000)}</span>
            </label>
          );
        })}
        {!shown.length && <p className="note">{fights.length ? `No fights match "${search}".` : "No fight here has a job PPDP supports."}</p>}
      </div>
      <p className="note">Measures every job in a fight that PPDP supports.{hidden > 0 && ` ${hidden} fight${hidden > 1 ? "s" : ""} without one ${hidden > 1 ? "aren't" : "isn't"} shown.`}</p>
      {note && note.skipped.length > 0 && <p className="note">These weren't saved. Any that are still ticked can be tried again:</p>}
      {note && note.skipped.length > 0 && <ul className="log-notes">{note.skipped.map((s) => <li key={s}>{s}</li>)}</ul>}
      {note && note.poor.length > 0 && <><p className="note">Saved, but not much use:</p><ul className="log-notes">{note.poor.map((s) => <li key={s}>{s}</li>)}</ul></>}
      <footer>
        {busy ? <span role="status">{busy}…</span> : error ? <span className="bad" role="alert">{error}</span> : note && <span role="status">{note.text}</span>}
        {busy ? <button onClick={() => { stop.current = true; }}>Stop after this one</button> : <button onClick={onBack}>Another report</button>}
        <button disabled={!!busy || chosen.length !== 1} title="Uses it as the fight for this plan. Tick exactly one" onClick={() => void importOne()}>Import as a fight</button>
        <button className="primary" disabled={!!busy || !chosen.length} onClick={() => void save()}>{chosen.length > 1 ? `Save ${chosen.length} timing reports` : "Save timing report"}</button>
      </footer>
    </>
  );
}
