import { useState, type FormEvent } from "react";
import { canUseLogs, forgetKey, importLog, saveKey, type LogImport } from "../fflogs";
import { download } from "../storage";
import { Dialog } from "./Dialog";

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
export function LogDialog({ job, hasKey, onKeySaved, onImported, onClose }: { job: string; hasKey: boolean | null; onKeySaved: () => void; onImported: (r: LogImport) => Promise<void>; onClose: () => void }) {
  const [id, setId] = useState("");
  const [secret, setSecret] = useState("");
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<LogImport | null>(null);

  const work = async (text: string, job: () => Promise<void>) => {
    setBusy(text); setError(null);
    try { await job(); } catch (e) { setError(errorText(e)); } finally { setBusy(null); }
  };
  const submitKey = (e: FormEvent) => {
    e.preventDefault();
    void work("Checking the key with FF Logs", async () => { await saveKey(id, secret); setSecret(""); setId(""); onKeySaved(); });
  };
  const submitLink = (e: FormEvent) => {
    e.preventDefault();
    void work("Starting", async () => { const r = await importLog(link, job, setBusy); await onImported(r); setDone(r); });
  };
  const status = <>{busy && <span role="status">{busy}…</span>}{error && <span className="bad" role="alert">{error}</span>}</>;

  return (
    <Dialog title="Import from FF Logs" onClose={onClose}>
      {!canUseLogs ? <p className="note">This only works in the desktop app, because that's where your FF Logs key can be kept safely.</p>
      : hasKey === null ? <p className="note">Checking for a saved key…</p>
      : done ? (
        <>
          <p>Imported <b>{done.fight.name}</b>. It's now the fight for this plan.</p>
          {done.notes.length > 0 && <ul className="log-notes">{done.notes.map((n) => <li key={n}>{n}</li>)}</ul>}
          <p className="note">The timing report has measured hit delays and your job's casts. It has no player names.</p>
          <footer>
            <button onClick={() => download(`${done.fight.id}.report`, { fight: done.fight, report: done.report })}>Save timing report</button>
            <button onClick={() => { setDone(null); setLink(""); }}>Import another</button>
            <button className="primary" onClick={onClose}>Done</button>
          </footer>
        </>
      ) : hasKey ? (
        <form onSubmit={submitLink}>
          <div className="fields"><label className="full">Link to one fight
            <input autoFocus value={link} disabled={!!busy} maxLength={500} spellCheck={false} placeholder="https://www.fflogs.com/reports/…?fight=8" onChange={(e) => { setLink(e.target.value); setError(null); }} /></label></div>
          <p className="note">The report must be public or unlisted.</p>
          <footer>{status}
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
