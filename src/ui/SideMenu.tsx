import { useRef, useState, type MouseEvent } from "react";
import { DEFAULT_SETTINGS, MAX_PULL_HIT_MS, type Settings } from "../engine/simulate";
import type { Fight, GearSet, Plan } from "../engine/types";
import { Folder } from "./Folder";
import { ContextMenu } from "./ContextMenu";
import { JobIcon } from "./JobPicker";
import { JOB_LEVELS, JOBS } from "../data";
import { NumberInput } from "./NumberInput";

const FOLDERS = [{ id: "ultimate", name: "Ultimates" }, { id: "savage", name: "Savage" }, { id: "practice", name: "Practice" }, { id: "log", name: "From logs" }] as const;
const folderOf = (f: Fight) => (f.source === "log" ? "log" : f.category ?? "practice");

/** The jobs an imported log can be loaded as. None for one from before PPDP kept them. */
export const jobsIn = (f: Fight) => Object.values(JOBS).filter((j) => f.logJobs?.includes(j.logName));

export function SideMenu(p: {
  open: boolean;
  fights: Fight[]; fight: Fight; plans: Plan[]; planId: string; settings: Settings; onSettings: (s: Settings) => void;
  onFight: (id: string) => void; onDeleteLog: (f: Fight) => void; /** Copies an imported log's link. */ onCopyLink: (link: string) => void; /** Opens another job's pull from an imported log. `job`: what FF Logs calls it. */ onLoadAs: (f: Fight, job: string) => void; onOpen: (p: Plan) => void; onNew: () => void; onSaveCopy: () => void;
  onExport: (p: Plan) => void; onImport: (f: File) => void; onLog: () => void; hasKey: boolean; onForgetKey: () => void; onCredits: () => void; /** null in a browser. */ version: string | null; onUpdate: () => void; gear: GearSet; syncTo?: number; onDelete: (p: Plan) => void; onRename: (p: Plan, name: string) => void;
}) {
  const [menu, setMenu] = useState<{ x: number; y: number; plan: Plan } | null>(null);
  /** The right-click menu of an imported log, and then the jobs in it. */
  const [logMenu, setLogMenu] = useState<{ x: number; y: number; fight: Fight; pick?: boolean } | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  /** Leaving the field saves the name. Esc doesn't. */
  const finishRename = (plan: Plan, name: string | null) => {
    if (renaming !== plan.id) return;
    setRenaming(null);
    const next = name?.trim();
    if (next && next !== plan.name) p.onRename(plan, next);
  };
  const file = useRef<HTMLInputElement>(null);
  const fightName = (id: string) => p.fights.find((f) => f.id === id)?.name ?? (id.startsWith("log-") ? "Deleted log" : "Missing fight");
  return (
    <nav id="menu" className={p.open ? "menu open" : "menu"} aria-label="Fights and plans" inert={!p.open}>
      <div className="menu-inner">
      <h2>Timing</h2>
      <label className="setting">Ping added to each action
        <span><NumberInput min={0} max={500} step={10} value={p.settings.extraLockMs} onChange={(e) => p.onSettings({ ...p.settings, extraLockMs: Math.max(0, Math.min(500, Math.round(+e.target.value))) })} />ms</span>
      </label>
      <label className="setting" title="Your first GCD starts a little before the pull, so its damage lands at this time. From 0 to 0.2s">First hit lands at
        <span><NumberInput min={0} max={MAX_PULL_HIT_MS / 1000} step={0.01} value={(p.settings.pullHitMs ?? DEFAULT_SETTINGS.pullHitMs!) / 1000} onChange={(e) => p.onSettings({ ...p.settings, pullHitMs: Math.max(0, Math.min(MAX_PULL_HIT_MS, Math.round(+e.target.value * 1000))) })} />s</span>
      </label>
      <label className="setting"><span><input type="checkbox" checked={p.settings.partyBonusPct > 0} onChange={(e) => p.onSettings({ ...p.settings, partyBonusPct: e.target.checked ? 5 : 0 })} />5% party stat bonus</span></label>
      <label className="setting" title="Shows other players' buffs on the timeline and counts them in your damage. Pick them under Party buffs at the bottom. Turning this off hides them, but they stay in the plan"><span><input type="checkbox" checked={!!p.settings.partyBuffs} onChange={(e) => p.onSettings({ ...p.settings, partyBuffs: e.target.checked })} />Party buffs</span></label>

      <h2>Fights</h2>
      <ul>
        {FOLDERS.map((c) => {
          const inside = p.fights.filter((f) => folderOf(f) === c.id);
          if (c.id === "log" && !inside.length) return null;
          return (
            <Folder key={c.id} id={`fights-${c.id}`} name={c.name} count={inside.length} startOpen={inside.length > 0} holdsOpenItem={folderOf(p.fight) === c.id}>
              {inside.length ? (
                <ul>
                  {inside.map((f) => (
                    <li key={f.id}><button className={f.id === p.fight.id ? "item on" : "item"} onClick={() => p.onFight(f.id)} {...(f.source === "log" ? { "aria-haspopup": "menu" as const, title: "Right-click to load it as another job, copy its link or delete it", onContextMenu: (e: MouseEvent<HTMLButtonElement>) => { e.preventDefault(); const box = e.currentTarget.getBoundingClientRect(); setLogMenu({ fight: f, x: e.clientX || box.left + 20, y: e.clientY || box.bottom }); } } : {})}>{f.name}</button></li>
                  ))}
                </ul>
              ) : <p className="note">No fights here yet.</p>}
            </Folder>
          );
        })}
      </ul>
      {p.fight.levelSync < 100 && (JOB_LEVELS.includes(p.fight.levelSync) ? <p className="note">This fight syncs you to level {p.fight.levelSync}. Skills and potencies are from that level.</p> : <p className="note warn-text">This fight syncs you to level {p.fight.levelSync}, which PPDP doesn't have. Skills and damage are still level 100.</p>)}
      {p.syncTo && !p.gear.build && <p className="note warn-text">This fight lowers gear to item level {p.syncTo}. "{p.gear.name}" only has typed stats, so PPDP uses them as they are.</p>}
      <button className="wide" onClick={p.onLog}>Import from FF Logs</button>
      <button className="wide" onClick={() => file.current!.click()}>Import a file</button>
      <input ref={file} type="file" accept=".json,application/json" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) p.onImport(f); e.target.value = ""; }} />

      <h2>Saved plans</h2>
      {p.plans.length === 0 && <p className="note">Plans you save appear here, in a folder for each fight. Right-click one to rename, export or delete it.</p>}
      <ul>
        {/* One folder per fight that has plans, in the same order as the fights above */}
        {[...p.fights.map((f) => f.id), ...new Set(p.plans.map((x) => x.fightId).filter((id) => !p.fights.some((f) => f.id === id)))].map((fightId) => {
          const inside = p.plans.filter((x) => x.fightId === fightId).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
          if (!inside.length) return null;
          return (
            <Folder key={fightId} id={`plans-${fightId}`} name={fightName(fightId)} count={inside.length} startOpen={fightId === p.fight.id} holdsOpenItem={inside.some((x) => x.id === p.planId)}>
              <ul>
                {inside.map((x) => (
                  <li key={x.id}>
                    {renaming === x.id
                      ? <input className="rename" autoFocus defaultValue={x.name} maxLength={120} aria-label={`New name for ${x.name}`} onFocus={(e) => e.target.select()} onBlur={(e) => finishRename(x, e.target.value)}
                          onKeyDown={(e) => { if (e.key === "Enter") finishRename(x, e.currentTarget.value); if (e.key === "Escape") finishRename(x, null); }} />
                      : <button className={x.id === p.planId ? "item plan on" : "item plan"} onClick={() => p.onOpen(x)} aria-haspopup="menu"
                          onContextMenu={(e) => { e.preventDefault(); const box = e.currentTarget.getBoundingClientRect(); setMenu({ plan: x, x: e.clientX || box.left + 20, y: e.clientY || box.bottom }); }}>
                          <JobIcon job={JOBS[x.job]} /><span>{x.name}<small>{x.job}, {x.rows.length} row{x.rows.length > 1 ? "s" : ""}{x.focus ? ", focused" : ""}</small></span></button>}
                  </li>
                ))}
              </ul>
            </Folder>
          );
        })}
      </ul>
      <div className="pair"><button onClick={p.onNew}>New plan</button><button onClick={p.onSaveCopy}>Save a copy</button></div>

      {p.hasKey && (
        <>
          <h2>FF Logs key</h2>
          <button className="wide danger" onClick={p.onForgetKey}>Forget my key</button>
        </>
      )}
      <p className="note legal">FINAL FANTASY XIV © SQUARE ENIX CO., LTD. All Rights Reserved. PPDP (PuPu Damage Planner) is an unofficial fan tool.</p>
      {p.version && <button className="wide" onClick={p.onUpdate} title="Look for a newer version">PPDP {p.version}: check for updates</button>}
      <button className="wide" onClick={p.onCredits}>Credits</button>
      </div>
      {logMenu && !logMenu.pick && (
        <ContextMenu x={logMenu.x} y={logMenu.y} onClose={() => setLogMenu((m) => (m?.pick ? m : null))} items={[
          jobsIn(logMenu.fight).length ? { label: "Load as…", run: () => setLogMenu({ ...logMenu, pick: true }) } : { label: "Load as… (import the log again first)", disabled: true, run: () => {} },
          logMenu.fight.logLink ? { label: "Copy log link to clipboard", run: () => p.onCopyLink(logMenu.fight.logLink!) } : { label: "Copy log link (import the log again first)", disabled: true, run: () => {} },
          { label: "Delete", danger: true, run: () => p.onDeleteLog(logMenu.fight) },
        ]} />
      )}
      {logMenu?.pick && (
        <ContextMenu x={logMenu.x} y={logMenu.y} label={`Load ${logMenu.fight.name} as`} onClose={() => setLogMenu(null)} items={jobsIn(logMenu.fight).map((j, i) => ({
          heading: i ? undefined : "Load as", label: <><JobIcon job={j} />{j.name}</>, run: () => p.onLoadAs(logMenu.fight, j.logName),
        }))} />
      )}
      {menu && (
        <ContextMenu x={menu.x} y={menu.y} onClose={() => setMenu(null)} items={[
          { label: "Rename", run: () => setRenaming(menu.plan.id) },
          { label: "Export", run: () => p.onExport(menu.plan) },
          { label: "Delete", danger: true, run: () => p.onDelete(menu.plan) },
        ]} />
      )}
    </nav>
  );
}
