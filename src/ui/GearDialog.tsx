import { useState } from "react";
import { damageModel, statEffects, usualGcdMs } from "../engine/damage";
import { clanBonus, CLANS, MAIN_STAT, syncedSet, usesTenacity, withTotals, type GearLibrary } from "../engine/gear";
import { GearSetSchema, type Build, type Fight, type GearSet, type JobData, type Row } from "../engine/types";
import { canUseLinks, fetchGear, parseGearLink, type FoundSet, type GearLink } from "../gearLinks";
import { newId } from "../state";
import { Dialog } from "./Dialog";
import { GearBuilder, statLabel, type Rating } from "./GearBuilder";

const STATS = [["main", ""], ["crit", "Critical hit"], ["determination", "Determination"], ["directHit", "Direct hit"], ["skillSpeed", "Skill speed"], ["tenacity", "Tenacity"]] as const;
const pageOf = (l: GearLink) => (l.kind === "etro" ? `https://etro.gg/gearset/${l.id}` : l.kind === "xivgear" ? `https://xivgear.app/?page=sl|${l.id}` : `https://xivgear.app/?page=bis|${l.id.replaceAll("/", "|")}`);

export function GearDialog({ job, lib, fight, syncTo, sets, planSetId, row, rate, onPick, onAllRows, onSave, onDelete, onClose }: {
  job: JobData; lib: GearLibrary; fight: Fight; /** The item level the fight lowers gear to. */ syncTo?: number; sets: GearSet[]; planSetId: string; row: Row | null; rate: (g: GearSet) => Rating | null;
  onPick: (id: string | null) => void; onAllRows: (id: string) => void;
  onSave: (g: GearSet) => Promise<boolean>; onDelete: (g: GearSet) => Promise<void>; onClose: () => void;
}) {
  /** The set being edited. With a build it opens the item picker, without one a form for the stats. */
  const [draft, setDraft] = useState<GearSet | null>(null);
  const [notes, setNotes] = useState<string[]>([]);
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [found, setFound] = useState<{ link: GearLink; sets: FoundSet[] } | null>(null);
  const planSet = sets.find((s) => s.id === planSetId) ?? sets[0]!;
  const current = row ? row.gearSetId : planSetId;
  const inUse = sets.find((s) => s.id === current) ?? planSet;
  const clan = inUse.build?.clan ?? CLANS.find(([n]) => clanBonus(n, job) === inUse.racialBonus)?.[0] ?? "Midlander";
  const line = (set: GearSet) => {
    const g = syncedSet(lib, job, set, syncTo);
    return `${(usualGcdMs(job, g.stats.skillSpeed) / 1000).toFixed(2)} GCD, ${Math.round(damageModel(g, job, 5).hit(100, "direct")).toLocaleString()} damage per 100 potency${syncTo && !g.build ? ", not synced" : ""}`;
  };
  /** Presets for another fight stay out of the way, unless one is in use. */
  const isFor = (g: GearSet) => g.fight === fight.id;
  const groups = [sets.filter(isFor), sets.filter((g) => !isFor(g) && (!g.fight || g.id === current || g.id === planSetId))];

  const edit = (g: GearSet | null, why: string[] = []) => { setNotes(why); setDraft(g); };
  const fresh = (name: string, build: Build, origin: GearSet["origin"], sourceUrl?: string): GearSet =>
    withTotals(lib, job, { schemaVersion: 1, id: newId(), name: name.slice(0, 120), job: job.job, origin, sourceUrl, weaponDamage: 0, weaponDelayMs: 3000, racialBonus: 0, stats: inUse.stats }, build);
  const useFound = (l: GearLink, s: FoundSet) => { setFound(null); setLink(""); edit(fresh(s.name, s.build, "link", pageOf(l)), s.notes); };
  const importLink = async () => {
    const l = parseGearLink(link);
    if (!l) return setError("Paste a link to a gear set on xivgear.app or etro.gg");
    setBusy(true); setError(null);
    try {
      const all = await fetchGear(l, lib, clan);
      if (all.length === 1) useFound(l, all[0]!); else setFound({ link: l, sets: all });
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    setBusy(false);
  };

  const isNew = draft !== null && !sets.some((s) => s.id === draft.id);
  if (draft?.build) {
    return (
      <GearBuilder key={draft.id} job={job} lib={lib} syncTo={syncTo} start={draft as GearSet & { build: Build }} was={isNew ? inUse : sets.find((s) => s.id === draft.id)!} isNew={isNew} notes={notes} rate={rate}
        onTypeStats={(g) => edit(g)} onClose={() => edit(null)}
        onSave={async (g, how) => {
          const s = how.copy ? { ...g, id: newId(), name: sets.some((x) => x.name === g.name) ? `${g.name} (copy)`.slice(0, 120) : g.name } : g;
          if (!(await onSave(s))) return;
          edit(null);
          if (how.use) onPick(s.id);
        }} />
    );
  }
  if (draft) {
    const valid = GearSetSchema.safeParse(draft).success, effects = statEffects(job, draft.stats);
    return (
      <Dialog title={isNew ? "New gear set" : "Edit gear set"} onClose={() => edit(null)}>
        <div className="fields">
          <label className="full">Name<input value={draft.name} maxLength={120} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></label>
          {STATS.filter(([k]) => k !== "tenacity" || usesTenacity(lib)).map(([k, label]) => <label key={k}>{label || `${statLabel(MAIN_STAT[job.gearClass]!)} (no party bonus)`}<input type="number" value={draft.stats[k]} onChange={(e) => setDraft({ ...draft, stats: { ...draft.stats, [k]: Math.round(+e.target.value) } })} /><small>{valid && effects[k]}</small></label>)}
          <label>Weapon damage<input type="number" value={draft.weaponDamage} onChange={(e) => setDraft({ ...draft, weaponDamage: Math.round(+e.target.value) })} /></label>
        </div>
        {syncTo && <p className="note warn-text">This fight lowers gear to item level {syncTo}. That can't be worked out from typed stats, so enter the ones you see inside the fight.</p>}
        <p className="note">{valid ? line(draft) : "Fill in every field with a whole number."}</p>
        <footer>
          <button onClick={() => edit(null)}>Cancel</button><button className="primary" disabled={!valid} onClick={async () => { if (await onSave(draft)) edit(null); }}>Save set</button>
        </footer>
      </Dialog>
    );
  }
  if (found) {
    return (
      <Dialog title="Which set?" onClose={() => setFound(null)}>
        <p className="note">That link has {found.sets.length} sets.</p>
        {found.sets.map((s) => {
          const g = fresh(s.name, s.build, "link");
          return <button key={s.index} className="choice" onClick={() => useFound(found.link, s)}><strong>{s.name}</strong><small>{g.weaponDamage ? line(g) : "No weapon"}</small></button>;
        })}
      </Dialog>
    );
  }
  return (
    <Dialog title={row ? `Gear for ${row.label}` : "Gear for this plan"} onClose={onClose}>
      {row && (
        <button className={current === null ? "choice on" : "choice"} onClick={() => onPick(null)}><strong>Follow the plan</strong><small>Currently {planSet.name}</small></button>
      )}
      {syncTo && <p className="note">{fight.name} lowers gear to item level {syncTo}. Newer gear loses its materia there, and its stats are cut. The numbers below include that.</p>}
      {groups.map((group, i) => group.length > 0 && <section key={i} className="choices">{groups[0]!.length > 0 && <h3>{i ? "Other sets" : `For ${fight.name}`}</h3>}{group.map((g) => (
        <div key={g.id} className="choice-row">
          <button className={current === g.id ? "choice on" : "choice"} onClick={() => onPick(g.id)}><strong>{g.name}</strong><small>{line(g)}</small></button>
          {row && <button onClick={() => onAllRows(g.id)} title="Use this set for the plan and every row">All rows</button>}
          {g.origin === "default"
            ? <button onClick={() => edit({ ...g, id: newId(), origin: "custom", name: `${g.name} (custom)`, sourceUrl: undefined, note: undefined, fight: undefined })}>Copy and edit</button>
            : <><button onClick={() => edit(g)}>Edit</button><button aria-label={`Delete ${g.name}`} onClick={() => void onDelete(g)}>✕</button></>}
        </div>
      ))}</section>)}
      <div className="gear-add">
        <form onSubmit={(e) => { e.preventDefault(); void importLink(); }}>
          <input value={link} maxLength={500} disabled={!canUseLinks || busy} aria-label="Gear set link" placeholder="Paste an Xivgear or Etro link" onChange={(e) => { setLink(e.target.value); setError(null); }} />
          <button disabled={!canUseLinks || busy || !link.trim()}>{busy ? "Loading…" : "Import"}</button>
          <button type="button" onClick={() => edit(fresh("New set", inUse.build ?? { clan, food: null, items: {} }, "custom"))}>Build a set</button>
        </form>
        {error && <p className="bad" role="alert">{error}</p>}
        <p className="note">{canUseLinks ? "" : "Links only work in the desktop app. "}Only level 100 gear is included so far.</p>
      </div>
    </Dialog>
  );
}
