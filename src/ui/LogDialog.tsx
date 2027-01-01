import { useState, type FormEvent } from "react";
import { canUseLogs, forgetKey, importLog, isOneFight, reportFights, saveKey, type LogImport, type ReportFight } from "../fflogs";
import { saveReport } from "../storage";
import { JOBS } from "../data";
import type { Fight } from "../engine/types";
import { Dialog } from "./Dialog";
import { JobIcon } from "./JobPicker";
import { FightPicker, jobTitle } from "./FightPicker";

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Asks first, because the secret can't be shown again to copy it back. */
export function ForgetKeyDialog({ onForgotten, onClose }: { onForgotten: () => void; onClose: () => void }) {
  const [error, setError] = useState<string | null>(null);
  const forget = async () => {
    try { await forgetKey(); onForgotten(); } catch (e) { setError(`Couldn't remove the key: ${errorText(e)}`); }
  };
  return (
    <Dialog title="Forget your FF Logs key?" onClose={onClose}>
      <p>The client ID and secret will be removed from this PC. To import another log, you'll need to enter both again.</p>
      <p className="note">Fights you've already imported stay. The key also keeps working on FF Logs until you delete it there.</p>
      <footer>
        {error && <span className="bad" role="alert">{error}</span>}
        <button autoFocus onClick={onClose}>Keep it</button>
        <button className="danger" onClick={() => void forget()}>Forget my key</button>
      </footer>
    </Dialog>
  );
}

/** hasKey is null while that's being checked. */
export function LogDialog({ job, jobs, hasKey, fightId, onKeySaved, onImported, onUse, onRow, onLoadAs, onClose }: { job: string; /** What FF Logs calls every job PPDP supports. */ jobs: string[]; hasKey: boolean | null; onKeySaved: () => void; /** The plan's fight now. */ fightId: string; /** Saves it. Gives back whether the plan uses it now. */ onImported: (r: LogImport) => Promise<boolean>; onUse: (f: Fight) => void; onLoadAs: (f: Fight, job: string) => void; /** Draws the pull as a row, and says how that went. */ onRow: (r: LogImport) => string; onClose: () => void }) {
  const [id, setId] = useState("");
  const [secret, setSecret] = useState("");
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [list, setList] = useState<{ code: string; fights: ReportFight[] } | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [done, setDone] = useState<LogImport | null>(null);
  const [row, setRow] = useState<string | null>(null);
  const addRow = (r: LogImport) => { setError(null); try { setRow(onRow(r)); } catch (e) { setError(errorText(e)); } };

  const work = async (text: string, job: () => Promise<void>) => {
    setBusy(text); setError(null);
    try { await job(); } catch (e) { setError(errorText(e)); } finally { setBusy(null); }
  };
  const submitKey = (e: FormEvent) => {
    e.preventDefault();
    void work("Checking the key with FF Logs", async () => { await saveKey(id, secret); setSecret(""); setId(""); onKeySaved(); });
  };
  const importOne = async (from: string) => { const r = await importLog(from, job, setBusy, jobs); await onImported(r); setDone(r); };
  const openList = async () => {
    setSaved(null); setBusy("Reading the report");
    const found = await reportFights(link);
    if (!found.fights.length) throw new Error("That report has no fights yet");
    setList(found);
  };
  const submitLink = (e: FormEvent) => {
    e.preventDefault();
    void work("Starting", async () => {
      if (!isOneFight(link)) { await openList(); return; }
      await importOne(link);
    });
  };
  const putReport = (r: LogImport, reports: { job: string | null }[]) => saveReport(`${reports.length === 1 ? reports[0]!.job ?? "no-job" : `${reports.length} jobs`} ${r.fight.id}.report`, { reports: [{ fight: r.fight, jobs: reports }] });
  const onlyReport = () => void work("Starting", async () => {
    if (!isOneFight(link)) { await openList(); return; }
    setSaved(null);
    const r = await importLog(link, job, setBusy, jobs);
    if (!r.reports.length) throw new Error(r.notes[0]);
    const where = await putReport(r, r.reports); setLink("");
    setSaved(`Saved the report for ${r.reports.map((x) => jobTitle(x.job)).join(", ")} ${where}. Paste the next link, or close this.`);
  });
  const status = <>{busy && <span role="status">{busy}…</span>}{error && <span className="bad" role="alert">{error}</span>}</>;

  return (
    <Dialog title={list && !done ? "Choose fights" : "Import from FF Logs"} onClose={onClose}>
      {!canUseLogs ? <p className="note">This only works in the desktop app, because that's where your FF Logs key can be kept safely.</p>
      : hasKey === null ? <p className="note">Checking for a saved key…</p>
      : done ? (
        <>
          <p>Imported <b>{done.fight.name}</b>. {fightId === done.fight.id ? "It's now the fight for this plan." : <>Your plan has unsaved changes, so it keeps its own fight. <button className="link" onClick={() => onUse(done.fight)}>Use this one instead</button></>}</p>
          {done.notes.length > 0 && <ul className="log-notes">{done.notes.map((n) => <li key={n}>{n}</li>)}</ul>}
          {row && <p role="status">{row}</p>}
          {done.reports.length > 0 && (
            <div className="load-as"><span>Load it as</span>
              {Object.values(JOBS).filter((j) => done.reports.some((r) => r.job === j.logName && r.casts.length)).map((j) => <button key={j.job} onClick={() => onLoadAs(done.fight, j.logName)}><JobIcon job={j} />{j.name}</button>)}
            </div>
          )}
          <p className="note">You can also do this later: right-click the log under Fights. Nothing saved has player names in it.</p>
          <footer>
            {error ? <span className="bad" role="alert">{error}</span> : saved && <span role="status">{saved}</span>}
            <button disabled={!!busy} onClick={() => void work("Saving", async () => setSaved(`Saved ${await putReport(done, done.reports.length ? done.reports : [done.report])}.`))}>Save timing report</button>
            <button onClick={() => { setDone(null); setRow(null); setError(null); setLink(""); setSaved(null); }}>Import another</button>
            {done.report.job === job && !row && <button className="primary" onClick={() => addRow(done)}>{fightId === done.fight.id ? "Add this pull as a row" : "Use this fight and add the pull as a row"}</button>}
            <button className={done.report.job === job && !row ? undefined : "primary"} onClick={onClose}>Done</button>
          </footer>
        </>
      ) : hasKey && list ? (
        <FightPicker code={list.code} fights={list.fights} job={job} jobs={jobs} onImport={importOne} onBack={() => { setList(null); setLink(""); }} />
      ) : hasKey ? (
        <form onSubmit={submitLink}>
          <div className="fields"><label className="full">Link to a report, or to one fight in it
            <input autoFocus value={link} disabled={!!busy} maxLength={500} spellCheck={false} placeholder="https://www.fflogs.com/reports/…" onChange={(e) => { setLink(e.target.value); setError(null); setSaved(null); }} /></label></div>
          <p className="note">The report must be public or unlisted. With a whole report you choose the fights next. "Only save the timing report" leaves your plan and fights alone, and measures every job in the fight that PPDP supports.</p>
          <footer>{status}{saved && !busy && !error && <span role="status">{saved}</span>}
            <button type="button" disabled={!!busy || !link.trim()} onClick={onlyReport}>Only save the timing report</button>
            <button className="primary" disabled={!!busy || !link.trim()}>Import</button>
          </footer>
        </form>
      ) : (
        <form onSubmit={submitKey} autoComplete="off">
          <p>You only need to do this once. Create a client at fflogs.com/api/clients, with "Public Client" unticked, then paste both values here.</p>
          <div className="fields">
            <label className="full">Client ID<input autoFocus value={id} disabled={!!busy} maxLength={200} spellCheck={false} onChange={(e) => setId(e.target.value)} /></label>
            <label className="full">Client secret<input type="password" value={secret} disabled={!!busy} maxLength={200} autoComplete="new-password" onChange={(e) => setSecret(e.target.value)} /></label>
          </div>
          <p className="note">Kept in Windows Credential Manager and only ever sent to fflogs.com. You can remove it at the bottom of the side menu.</p>
          <footer>{status}<button className="primary" disabled={!!busy || !id.trim() || !secret.trim()}>Save key</button></footer>
        </form>
      )}
    </Dialog>
  );
}
