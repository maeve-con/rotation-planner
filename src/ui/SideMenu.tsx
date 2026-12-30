import { useRef } from "react";
import type { Settings } from "../engine/simulate";
import type { Fight, Plan } from "../engine/types";
import { Icon } from "./Icon";

export function SideMenu(p: {
  open: boolean;
  fights: Fight[]; fight: Fight; plans: Plan[]; planId: string; settings: Settings; onSettings: (s: Settings) => void;
  onFight: (id: string) => void; onOpen: (p: Plan) => void; onNew: () => void; onSaveCopy: () => void;
  onExport: (p: Plan) => void; onImport: (f: File) => void; onLog: () => void; hasKey: boolean; onForgetKey: () => void; onDelete: (p: Plan) => void;
}) {
  const file = useRef<HTMLInputElement>(null);
  const fightName = (id: string) => p.fights.find((f) => f.id === id)?.name ?? "Missing fight";
  return (
    <nav id="menu" className={p.open ? "menu open" : "menu"} aria-label="Fights and plans" inert={!p.open}>
      <div className="menu-inner">
      <h2>Fights</h2>
      <ul>
        {p.fights.map((f) => (
          <li key={f.id}><button className={f.id === p.fight.id ? "item on" : "item"} onClick={() => p.onFight(f.id)}>{f.name}<small>{f.source === "log" ? "From a log" : `${f.phases.length > 1 ? `${f.phases.length} phases` : "Practice"}`}</small></button></li>
        ))}
      </ul>
      {p.fight.note && <p className={p.fight.provisional ? "note warn-text" : "note"}>{p.fight.note}</p>}
      <button className="wide" onClick={p.onLog}>Import from FF Logs</button>
      <button className="wide" onClick={() => file.current!.click()}>Import a file</button>
      <input ref={file} type="file" accept=".json,application/json" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) p.onImport(f); e.target.value = ""; }} />

      <h2>Saved plans</h2>
      {p.plans.length === 0 && <p className="note">Plans you save appear here.</p>}
      <ul>
        {[...p.plans].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).map((x) => (
          <li key={x.id} className="plan">
            <button className={x.id === p.planId ? "item on" : "item"} onClick={() => p.onOpen(x)}>{x.name}<small>{fightName(x.fightId)}, {x.rows.length} row{x.rows.length > 1 ? "s" : ""}{x.focus ? ", focused" : ""}</small></button>
            <button className="icon small" aria-label={`Export ${x.name}`} title="Export to a file" onClick={() => p.onExport(x)}><Icon name="export" /></button>
            <button className="icon small" aria-label={`Delete ${x.name}`} title="Delete" onClick={() => p.onDelete(x)}><Icon name="close" /></button>
          </li>
        ))}
      </ul>
      <div className="pair"><button onClick={p.onNew}>New plan</button><button onClick={p.onSaveCopy}>Save a copy</button></div>

      <h2>Timing</h2>
      <label className="setting">Ping added to each action
        <span><input type="number" min={0} max={500} step={10} value={p.settings.extraLockMs} onChange={(e) => p.onSettings({ ...p.settings, extraLockMs: Math.max(0, Math.min(500, Math.round(+e.target.value))) })} />ms</span>
      </label>
      <label className="setting"><span><input type="checkbox" checked={p.settings.partyBonusPct > 0} onChange={(e) => p.onSettings({ ...p.settings, partyBonusPct: e.target.checked ? 5 : 0 })} />5% party stat bonus</span></label>
      {p.hasKey && (
        <>
          <h2>FF Logs key</h2>
          <button className="wide danger" onClick={p.onForgetKey}>Forget my key</button>
        </>
      )}
      <p className="note legal">FINAL FANTASY XIV © SQUARE ENIX CO., LTD. All Rights Reserved. PPDP (PuPu Damage Planner) is an unofficial fan tool.</p>
      </div>
    </nav>
  );
}
