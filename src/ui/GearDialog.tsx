import { useState } from "react";
import { damageModel, recastWithSpeed } from "../engine/damage";
import { GearSetSchema, type GearSet, type JobData, type Row } from "../engine/types";
import { newId } from "../state";
import { Dialog } from "./Dialog";

const STATS = [["strength", "Strength (no party bonus)"], ["crit", "Critical hit"], ["determination", "Determination"], ["directHit", "Direct hit"], ["skillSpeed", "Skill speed"], ["tenacity", "Tenacity"]] as const;

export function GearDialog({ job, sets, planSetId, row, onPick, onAllRows, onSave, onDelete, onClose }: {
  job: JobData; sets: GearSet[]; planSetId: string; row: Row | null;
  onPick: (id: string | null) => void; onAllRows: (id: string) => void;
  onSave: (g: GearSet) => Promise<boolean>; onDelete: (g: GearSet) => Promise<void>; onClose: () => void;
}) {
  const [draft, setDraft] = useState<GearSet | null>(null);
  const planSet = sets.find((s) => s.id === planSetId) ?? sets[0]!;
  const current = row ? row.gearSetId : planSetId;
  const line = (g: GearSet) => `${(recastWithSpeed(2500, g.stats.skillSpeed) / 1000).toFixed(2)} GCD, ${Math.round(damageModel(g, job, 5).hit(100, "direct")).toLocaleString()} damage per 100 potency`;

  if (draft) {
    const valid = GearSetSchema.safeParse(draft).success;
    return (
      <Dialog title={sets.some((s) => s.id === draft.id) ? "Edit gear set" : "New gear set"} onClose={() => setDraft(null)}>
        <div className="fields">
          <label className="full">Name<input value={draft.name} maxLength={120} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></label>
          {STATS.map(([k, label]) => <label key={k}>{label}<input type="number" value={draft.stats[k]} onChange={(e) => setDraft({ ...draft, stats: { ...draft.stats, [k]: Math.round(+e.target.value) } })} /></label>)}
          <label>Weapon damage<input type="number" value={draft.weaponDamage} onChange={(e) => setDraft({ ...draft, weaponDamage: Math.round(+e.target.value) })} /></label>
        </div>
        <p className="note">{valid ? line(draft) : "Fill in every field with a whole number."}</p>
        <footer><button onClick={() => setDraft(null)}>Cancel</button><button className="primary" disabled={!valid} onClick={async () => { if (await onSave(draft)) setDraft(null); }}>Save set</button></footer>
      </Dialog>
    );
  }
  return (
    <Dialog title={row ? `Gear for ${row.label}` : "Gear for this plan"} onClose={onClose}>
      {row && (
        <button className={current === null ? "choice on" : "choice"} onClick={() => onPick(null)}><strong>Follow the plan</strong><small>Currently {planSet.name}</small></button>
      )}
      {sets.map((g) => (
        <div key={g.id} className="choice-row">
          <button className={current === g.id ? "choice on" : "choice"} onClick={() => onPick(g.id)}><strong>{g.name}</strong><small>{line(g)}</small></button>
          {row && <button onClick={() => onAllRows(g.id)} title="Use this set for the plan and every row">All rows</button>}
          {g.origin === "custom"
            ? <><button onClick={() => setDraft(g)}>Edit</button><button aria-label={`Delete ${g.name}`} onClick={() => void onDelete(g)}>✕</button></>
            : <button onClick={() => setDraft({ ...g, id: newId(), origin: "custom", name: `${g.name} (custom)`, sourceUrl: undefined, note: undefined })}>Copy and edit</button>}
        </div>
      ))}
      <p className="note">Only Dark Knight sets are shown. Loading a set from an Xivgear link comes later; for now, copy the stats in by hand.</p>
    </Dialog>
  );
}
