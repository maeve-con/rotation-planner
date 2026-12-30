import { useMemo, useState } from "react";
import { damageModel, recastWithSpeed } from "../engine/damage";
import { allowed, CLANS, fits, gearTotals, itemTotals, slotsOf, usesTenacity, socketsOf, SUBSTATS, syncedSet, wear, withTotals, type GearItem, type GearLibrary, type Slot, type Substat } from "../engine/gear";
import { GearSetSchema, type Build, type BuildItem, type GearSet, type JobData } from "../engine/types";
import { Dialog } from "./Dialog";
import { iconFor } from "./icons";
import { RelicStats } from "./RelicStats";

const SLOT_LABELS: Record<Slot, string> = { weapon: "Weapon", offhand: "Shield", head: "Head", body: "Body", hands: "Hands", legs: "Legs", feet: "Feet", ears: "Ears", neck: "Neck", wrists: "Wrists", ringLeft: "Left ring", ringRight: "Right ring" };
const SHORT: Record<Substat, string> = { crit: "Crit", determination: "Det", directHit: "DH", skillSpeed: "Speed", tenacity: "Ten" };
const TOTALS = [["strength", "Strength"], ["crit", "Critical hit"], ["determination", "Determination"], ["directHit", "Direct hit"], ["skillSpeed", "Skill speed"], ["tenacity", "Tenacity"]] as const;
const statText = (stats: Partial<Record<string, number>>) => SUBSTATS.filter((s) => stats[s]).map((s) => `${SHORT[s]} ${stats[s]}`).join(", ");

/** What the open rotation does with a set. problems: actions that no longer fit. */
export interface Rating { dps: number; problems: number }

function Change({ now, was, digits = 0, unit = "" }: { now: number; was: number; digits?: number; unit?: string }) {
  const d = now - was;
  return Math.abs(d) < 0.5 / 10 ** digits ? null : <em className={d > 0 ? "up" : "down"}>{d > 0 ? "+" : "−"}{Math.abs(d).toLocaleString(undefined, { minimumFractionDigits: digits, maximumFractionDigits: digits })}{unit}</em>;
}

const GearIcon = ({ item }: { item?: GearItem }) => {
  const url = item && iconFor(item);
  return url ? <img className="gear-icon" src={url} alt="" width={36} height={36} loading="lazy" /> : <i className="gear-icon" />;
};

/** What's in each materia slot, at a glance. */
function Melds({ lib, worn, item, off }: { lib: GearLibrary; worn: BuildItem; item: GearItem; /** Synced down, so materia does nothing. */ off: boolean }) {
  return (
    <span className={off ? "melds off" : "melds"} title={off ? "Materia does nothing in this fight" : undefined}>
      {Array.from({ length: socketsOf(item) }, (_, i) => {
        const m = lib.materia.find((x) => x.id === worn.materia[i]);
        return m ? <span key={i} className="meld" title={off ? undefined : m.name}>{SHORT[m.stat]} {m.value}</span> : <span key={i} className={off ? "meld" : "meld empty"} title={off ? undefined : "Empty materia slot"}>{off ? "–" : "Empty"}</span>;
      })}
    </span>
  );
}

/** Picks items, materia and food for a set, and shows what each change does. `was` is the set it's compared with. */
export function GearBuilder({ job, lib, syncTo, start, was, isNew, notes, rate, onSave, onTypeStats, onClose }: {
  job: JobData; lib: GearLibrary; /** The item level the open fight lowers gear to. Everything shown includes it, but the full stats are saved. */ syncTo?: number; start: GearSet & { build: Build }; was: GearSet; isNew: boolean; notes: string[];
  rate: (g: GearSet) => Rating | null;
  onSave: (g: GearSet, how: { use: boolean; copy: boolean }) => void; onTypeStats: (g: GearSet) => void; onClose: () => void;
}) {
  const [name, setName] = useState(start.name);
  const [build, setBuild] = useState<Build>(start.build);
  const [slot, setSlot] = useState<Slot>("weapon");
  const [search, setSearch] = useState("");
  const set = useMemo(() => withTotals(lib, job, { ...start, name }, build), [lib, job, start, name, build]);
  const total = gearTotals(lib, job, build, syncTo), shown = useMemo(() => syncedSet(lib, job, set, syncTo), [lib, job, set, syncTo]), wasShown = useMemo(() => syncedSet(lib, job, was, syncTo), [lib, job, was, syncTo]);
  const damage = (g: GearSet) => (g.weaponDamage ? damageModel(g, job, 5).hit(100, "direct") : 0);
  const now = useMemo(() => (total.weaponDamage ? rate(withTotals(lib, job, start, build)) : null), [rate, lib, job, start, build, total.weaponDamage]);
  const before = useMemo(() => rate(was), [rate, was]);
  const worn = build.items[slot], item = lib.items.find((x) => x.id === worn?.id);
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  const list = lib.items.filter((x) => fits(x, slot) && words.every((w) => `${x.name} ${x.ilvl}`.toLowerCase().includes(w)));
  const change = (b: BuildItem) => setBuild({ ...build, items: { ...build.items, [slot]: b } });
  const setMateria = (i: number, id: number) => change({ ...worn!, materia: Array.from({ length: socketsOf(item!) }, (_, n) => (n === i ? id : worn!.materia[n] ?? 0)) });
  /** Damage with this item instead, keeping the materia that still fits. */
  const base = damage(shown);
  const compared = (x: GearItem) => (base ? (damage(withTotals(lib, job, start, wear(lib, build, slot, x), syncTo)) / base - 1) * 100 : 0);
  /** Points a materia would lose to the item's limit in this socket. */
  const lost = (i: number, id: number) => {
    const at = (m: number) => itemTotals(lib, { ...worn!, materia: Array.from({ length: socketsOf(item!) }, (_, n) => (n === i ? m : worn!.materia[n] ?? 0)) })!.wasted;
    return Math.max(0, at(id) - at(0));
  };
  /** A unique ring can only be on one hand, so choosing it here moves it. */
  const otherRing = slot === "ringLeft" ? build.items.ringRight?.id : slot === "ringRight" ? build.items.ringLeft?.id : undefined;
  const valid = GearSetSchema.safeParse(set).success;

  return (
    <Dialog title={isNew ? "New gear set" : "Edit gear set"} wide onClose={onClose}>
      {notes.length > 0 && <ul className="gear-notes warn-text">{notes.map((n) => <li key={n}>{n}</li>)}</ul>}
      <div className="fields">
        <label>Name<input value={name} maxLength={120} onChange={(e) => setName(e.target.value)} /></label>
        <label>Food
          <select value={build.food ?? ""} onChange={(e) => setBuild({ ...build, food: e.target.value ? +e.target.value : null })}>
            <option value="">No food</option>
            {lib.food.map((f) => <option key={f.id} value={f.id}>{f.name} ({f.bonus.map((b) => `${SHORT[b.stat]} up to ${b.max}`).join(", ")})</option>)}
          </select>
        </label>
        <label>Clan
          <select value={build.clan} onChange={(e) => setBuild({ ...build, clan: e.target.value })}>
            {CLANS.map(([n, s]) => <option key={n} value={n}>{n} ({s >= 0 ? "+" : "−"}{Math.abs(s)} strength)</option>)}
          </select>
        </label>
      </div>

      <div className="gear-edit">
        <ul className="gear-slots" aria-label="Equipped">
          {slotsOf(lib).map((s) => {
            const t = build.items[s] && itemTotals(lib, build.items[s], syncTo);
            return (
              <li key={s}>
                <button className={s === slot ? "item on" : "item"} aria-pressed={s === slot} onClick={() => { setSlot(s); setSearch(""); }}>
                  <span className="gear-slot">{SLOT_LABELS[s]}</span>
                  <GearIcon item={t?.item} />
                  {t ? <span className="gear-name" title={t.item.name}>{t.item.name}<small>{statText(t.stats)}{t.wasted > 0 && <span className="warn-text">, {t.wasted} wasted</span>}</small></span> : <span className="muted">Empty</span>}
                  {t && <><Melds lib={lib} worn={build.items[s]!} item={t.item} off={!!t.synced} /><b>{t.item.ilvl}</b></>}
                </button>
              </li>
            );
          })}
        </ul>

        <section className="gear-pick" aria-label={SLOT_LABELS[slot]}>
          {item && worn && (
            <div className="gear-worn">
              <h3>{SLOT_LABELS[slot]}: {item.name}</h3>
              {item.relic && <RelicStats key={item.id} rule={item.relic} value={worn.relic ?? {}} onChange={(relic) => change({ ...worn, relic })} />}
              {syncTo && item.ilvl > syncTo && <p className="note">Lowered to item level {syncTo} in this fight{socketsOf(item) > 0 ? ", so its materia does nothing here" : ""}.</p>}
              {socketsOf(item) > 0 && (
                <div className="gear-materia">
                  {Array.from({ length: socketsOf(item) }, (_, i) => (
                    <label key={i}>{i < item.sockets ? `Materia ${i + 1}` : `Overmeld ${i + 1}`}
                      <select value={worn.materia[i] || ""} onChange={(e) => setMateria(i, +e.target.value)}>
                        <option value="">Empty</option>
                        {lib.materia.filter((m) => allowed(item, i, m)).sort((a, b) => b.value - a.value).map((m) => { const gone = lost(i, m.id); return <option key={m.id} value={m.id}>{SHORT[m.stat]} +{m.value}{gone ? ` (${gone} wasted)` : ""}</option>; })}
                      </select>
                    </label>
                  ))}
                </div>
              )}
            </div>
          )}
          <input type="search" className="full" aria-label={`Search ${SLOT_LABELS[slot].toLowerCase()} items`} placeholder="Search by name or item level" value={search} onChange={(e) => setSearch(e.target.value)} />
          <ul className="gear-list" aria-label="Items">
            {worn && !words.length && <li><button className="item" onClick={() => setBuild(wear(lib, build, slot, null))}><span>Leave empty</span></button></li>}
            {list.map((x) => {
              const on = x.id === worn?.id, d = on ? 0 : compared(x);
              return (
                <li key={x.id}>
                  <button className={on ? "item on" : "item"} aria-pressed={on} onClick={() => !on && setBuild(wear(lib, build, slot, x))}>
                    <GearIcon item={x} /><b>{x.ilvl}</b>
                    <span>{x.name}<small>{x.relic ? "You choose the stats" : statText(itemTotals(lib, { id: x.id, materia: [] }, syncTo)!.stats)}{x.overmeld ? ", can be overmelded" : ""}</small></span>
                    {on ? <em>Equipped</em> : x.unique && x.id === otherRing ? <em>On your other hand</em> : base > 0 && <Change now={d} was={0} digits={2} unit="%" />}
                  </button>
                </li>
              );
            })}
            {!list.length && <li className="note">No item matches that.</li>}
          </ul>
        </section>
      </div>

      <div className="gear-totals" role="status">
        <dl>
          {TOTALS.filter(([k]) => k !== "tenacity" || usesTenacity(lib)).map(([k, label]) => <div key={k}><dt>{label}</dt><dd>{shown.stats[k].toLocaleString()} <Change now={shown.stats[k]} was={wasShown.stats[k]} /></dd></div>)}
          <div><dt>Item level</dt><dd>{total.ilvl}</dd></div>
          <div><dt>GCD</dt><dd>{(recastWithSpeed(2500, shown.stats.skillSpeed) / 1000).toFixed(2)}s</dd></div>
          <div><dt>Damage per 100 potency</dt><dd>{Math.round(base).toLocaleString()} <Change now={(base / damage(wasShown) - 1) * 100} was={0} digits={2} unit="%" /></dd></div>
          {now && before && before.dps > 0 && <div><dt>Your rotation</dt><dd>{Math.round(now.dps).toLocaleString()} DPS <Change now={(now.dps / before.dps - 1) * 100} was={0} digits={2} unit="%" /></dd></div>}
        </dl>
        <p className="note">
          {syncTo && `Stats are at item level ${syncTo}, as in this fight. `}Compared with {isNew ? was.name : `${was.name} as it was saved`}.
          {now && before && now.problems > before.problems && <span className="warn-text"> At this speed, {now.problems - before.problems} more action{now.problems - before.problems > 1 ? "s don't" : " doesn't"} fit in your rotation.</span>}
        </p>
      </div>
      <footer>
        {!valid && <span className="bad">{total.weaponDamage ? "Give the set a name" : "Pick a weapon first"}</span>}
        <button onClick={() => onTypeStats({ ...set, build: undefined })} disabled={!valid} title="Drops the items and lets you type the totals">Type stats instead</button>
        {!isNew && <button disabled={!valid} onClick={() => onSave(set, { use: false, copy: true })}>Save as new</button>}
        <button disabled={!valid} onClick={() => onSave(set, { use: false, copy: false })}>Save</button>
        <button className="primary" disabled={!valid} onClick={() => onSave(set, { use: true, copy: false })}>Save and use</button>
      </footer>
    </Dialog>
  );
}
