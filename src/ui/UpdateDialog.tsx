import { useState } from "react";
import type { Update } from "../updates";
import { Dialog } from "./Dialog";

/** onInstall only comes back if it failed. Otherwise the app closes and the new one opens. */
export function UpdateDialog({ update, onInstall, onClose }: { update: Update; onInstall: () => Promise<void>; onClose: () => void }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null);
  const go = async () => {
    setBusy(true); setError(null);
    try { await onInstall(); } catch (e) { setError(`Couldn't update: ${e instanceof Error ? e.message : String(e)}`); setBusy(false); }
  };
  return (
    <Dialog title={`PPDP ${update.version} is out`} onClose={onClose}>
      <p className="update-notes">{update.notes.replace(/\*\*|`/g, "")}</p>
      <p className="note">PPDP closes, updates and opens again. Your plans, gear and logs stay, and so does the plan you have open.</p>
      <footer>
        {busy ? <span role="status">Downloading the update…</span> : error && <span className="bad" role="alert">{error}</span>}
        <button disabled={busy} onClick={onClose}>Later</button>
        <button className="primary" autoFocus disabled={busy} onClick={() => void go()}>Update and restart</button>
      </footer>
    </Dialog>
  );
}
