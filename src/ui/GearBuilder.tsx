import { useMemo, useState } from "react";
import { damageModel, statEffects } from "../engine/damage";
import { allowed, bestFirst, clanBonus, CLANS, CURRENT_FROM, fits, isOffered, MAIN_STAT, gearTotals, itemTotals, slotsOf, usesTenacity, socketsOf, SUBSTATS, statNames, subLimit, syncedSet, wear, withTotals, type Food, type GearItem, type GearLibrary, type Slot, type Substat } from "../engine/gear";
import { GearSetSchema, type Build, type BuildItem, type GearSet, type JobData } from "../engine/types";
import { Dialog } from "./Dialog";
import { iconFor } from "./icons";
import { RelicStats } from "./RelicStats";
import { Select } from "./Select";

const SLOT_LABELS: Record<Slot, string> = { weapon: "Weapon", offhand: "Shield", head: "Head", body: "Body", hands: "Hands", legs: "Legs", feet: "Feet", ears: "Ears", neck: "Neck", wrists: "Wrists", ringLeft: "Left ring", ringRight: "Right ring" };
type Pick = Slot | "food";
const SHORT: Record<Substat, string> = { crit: "Crit", determination: "Det", directHit: "DH", skillSpeed: "Speed", tenacity: "Ten" };
export const statLabel = (s: string) => s[0]!.toUpperCase() + s.slice(1);
const foodText = (f: Food) => f.bonus.map((b) => `${SHORT[b.stat]} up to ${b.max}`).join(", ");
const statText = (stats: Partial<Record<string, number>>) => SUBSTATS.filter((s) => stats[s]).map((s) => `${SHORT[s]} ${stats[s]}`).join(", ");

/** What the open rotation does with a set. problems: actions that no longer fit. */
export interface Rating { dps: number; problems: number }

function Change({ now, was, digits = 0, unit = "" }: { now: number; was: number; digits?: number; unit?: string }) {
  const d = now - was;
  return Math.abs(d) < 0.5 / 10 ** digits ? null : <em className={d > 0 ? "up" : "down"}>{d > 0 ? "+" : "−"}{Math.abs(d).toLocaleString(undefined, { minimumFractionDigits: digits, maximumFractionDigits: digits })}{unit}</em>;
}

const GearIcon = ({ item }: { item?: { iconId: number } }) => {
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
  const [slot, setSlot] = useState<Pick>("weapon");
  /** Materia and relic stats of everything worn since this opened, so trying something else and going back loses nothing. */
  const [kept, setKept] = useState<Record<string, BuildItem>>(() => Object.fromEntries(Object.entries(start.build.items).map(([s, b]) => [`${s} ${b!.id}`, b!])));
  const [search, setSearch] = useState("");
  const set = useMemo(() => withTotals(lib, job, { ...start, name }, build), [lib, job, start, name, build]);
  const total = gearTotals(lib, job, build, syncTo), shown = useMemo(() => syncedSet(lib, job, set, syncTo), [lib, job, set, syncTo]), wasShown = useMemo(() => syncedSet(lib, job, was, syncTo), [lib, job, was, syncTo]);
  const effects = statEffects(job, shown.stats);
  const damage = (g: GearSet) => (g.weaponDamage ? damageModel(g, job, 5).hit(100, "direct") : 0);
  const now = useMemo(() => (total.weaponDamage ? rate(withTotals(lib, job, start, build)) : null), [rate, lib, job, start, build, total.weaponDamage]);
  const before = useMemo(() => rate(was), [rate, was]);
  const isFood = slot === "food", food = lib.food.find((f) => f.id === build.food);
  const put = (s: Slot, x: GearItem): Build => { const b = wear(lib, build, s, x, syncTo), old = kept[`${s} ${x.id}`]; return old ? { ...b, items: { ...b.items, [s]: old } } : b; };
  const worn = isFood ? undefined : build.items[slot], item = lib.items.find((x) => x.id === worn?.id);
  const slotName = isFood ? "Food" : SLOT_LABELS[slot];
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  const matches = (x: { name: string; ilvl: number }) => words.every((w) => `${x.name} ${x.ilvl}`.toLowerCase().includes(w));
  const change = (b: BuildItem) => { setBuild({ ...build, items: { ...build.items, [slot]: b } }); setKept({ ...kept, [`${slot} ${b.id}`]: b }); };
  const setMateria = (i: number, id: number) => change({ ...worn!, materia: Array.from({ length: socketsOf(item!) }, (_, n) => (n === i ? id : worn!.materia[n] ?? 0)) });
  const base = damage(shown);
  const offered = (x: GearItem) => !isFood && fits(x, slot) && (isOffered(x, syncTo) || x.id === worn?.id);
  /** Damage with this instead, keeping the materia that still fits. */
  const instead = useMemo(() => {
    const at = (b: Build) => damage(withTotals(lib, job, start, b, syncTo));
    return new Map<number, number>(isFood ? lib.food.map((f) => [f.id, at({ ...build, food: f.id })]) : lib.items.filter((x) => offered(x)).map((x) => [x.id, at(put(slot, x))]));
  }, [lib, job, start, build, kept, slot, syncTo]);
  const compared = (id: number) => (base ? (instead.get(id)! / base - 1) * 100 : 0);
  const list = bestFirst(lib.items.filter((x) => offered(x) && matches(x)), (x) => instead.get(x.id)!, socketsOf, /* Item level says little where everything is synced. */ syncTo !== undefined && syncTo < CURRENT_FROM);
  const foods = isFood ? bestFirst(lib.food.filter(matches), (f) => instead.get(f.id)!) : [];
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
        <label>Clan
          <Select value={build.clan} onChange={(clan) => setBuild({ ...build, clan })}
            options={CLANS.map(([n]) => { const s = clanBonus(n, job); return { value: n, label: `${n} (${s >= 0 ? "+" : "−"}${Math.abs(s)} ${MAIN_STAT[job.gearClass]})` }; })} />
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
          <li>
            <button className={isFood ? "item on" : "item"} aria-pressed={isFood} onClick={() => { setSlot("food"); setSearch(""); }}>
              <span className="gear-slot">Food</span>
              <GearIcon item={food} />
              {food ? <><span className="gear-name" title={food.name}>{food.name}<small>{foodText(food)}</small></span><b>{food.ilvl}</b></> : <span className="muted">None</span>}
            </button>
          </li>
        </ul>

        <section className="gear-pick" aria-label={slotName}>
          {item && worn && (
            <div className="gear-worn">
              <h3>{slotName}: {item.name}</h3>
              {item.relic && <RelicStats gearClass={lib.gearClass} key={item.id} rule={item.relic} limit={subLimit(lib, item, syncTo)} value={worn.relic ?? {}} onChange={(relic) => change({ ...worn, relic })} />}
              {syncTo && item.ilvl > syncTo && <p className="note">Lowered to item level {syncTo} in this fight{socketsOf(item) > 0 ? ", so its materia does nothing here" : ""}.</p>}
              {socketsOf(item) > 0 && (
                <div className="gear-materia">
                  {Array.from({ length: socketsOf(item) }, (_, i) => (
                    <label key={i}>{i < item.sockets ? `Materia ${i + 1}` : `Overmeld ${i + 1}`}
                      <Select value={String(worn.materia[i] || "")} onChange={(v) => setMateria(i, +v)} options={[{ value: "", label: "Empty" },
                        ...lib.materia.filter((m) => allowed(item, i, m)).sort((a, b) => b.value - a.value).map((m) => { const gone = lost(i, m.id); return { value: String(m.id), label: `${SHORT[m.stat]} +${m.value}${gone ? ` (${gone} wasted)` : ""}` }; })]} />
                    </label>
                  ))}
                </div>
              )}
            </div>
          )}
          <input type="search" className="full" aria-label={isFood ? "Search food" : `Search ${slotName.toLowerCase()} items`} placeholder="Search by name or item level" value={search} onChange={(e) => setSearch(e.target.value)} />
          <ul className="gear-list" aria-label="Items">
            {worn && !words.length && <li><button className="item" onClick={() => !isFood && setBuild(wear(lib, build, slot, null))}><span>Leave empty</span></button></li>}
            {food && isFood && !words.length && <li><button className="item" onClick={() => setBuild({ ...build, food: null })}><span>No food</span></button></li>}
            {foods.map((f) => {
              const on = f.id === food?.id;
              return (
                <li key={f.id}>
                  <button className={on ? "item on" : "item"} aria-pressed={on} onClick={() => setBuild({ ...build, food: f.id })}>
                    <GearIcon item={f} /><b>{f.ilvl}</b><span>{f.name}<small>{foodText(f)}</small></span>
                    {on ? <em>Equipped</em> : base > 0 && <Change now={compared(f.id)} was={0} digits={2} unit="%" />}
                  </button>
                </li>
              );
            })}
            {list.map((x) => {
              const on = x.id === worn?.id, d = on ? 0 : compared(x.id);
              return (
                <li key={x.id}>
                  <button className={on ? "item on" : "item"} aria-pressed={on} onClick={() => !on && !isFood && setBuild(put(slot, x))}>
                    <GearIcon item={x} /><b>{x.ilvl}</b>
                    <span>{x.name}<small>{x.relic ? "You choose the stats" : statText(itemTotals(lib, { id: x.id, materia: [] }, syncTo)!.stats)}{x.overmeld ? ", can be overmelded" : socketsOf(x) ? `, ${socketsOf(x)} materia slots` : ""}</small></span>
                    {on ? <em>Equipped</em> : x.unique && x.id === otherRing ? <em>On your other hand</em> : base > 0 && <Change now={d} was={0} digits={2} unit="%" />}
                  </button>
                </li>
              );
            })}
            {!list.length && !foods.length && <li className="note">Nothing matches that.</li>}
          </ul>
        </section>
      </div>

      <div className="gear-totals" role="status">
        <dl>
          <div><dt>{statLabel(MAIN_STAT[job.gearClass]!)}</dt><dd>{shown.stats.main.toLocaleString()} <Change now={shown.stats.main} was={wasShown.stats.main} /></dd></div>
          {SUBSTATS.map((k) => [k, statNames(lib.gearClass)[k]] as const).filter(([k]) => k !== "tenacity" || usesTenacity(lib)).map(([k, label]) => <div key={k}><dt>{label}</dt><dd>{shown.stats[k].toLocaleString()} <Change now={shown.stats[k]} was={wasShown.stats[k]} /><small>{effects[k]}</small></dd></div>)}
          <div><dt>Item level</dt><dd>{total.ilvl}</dd></div>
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
