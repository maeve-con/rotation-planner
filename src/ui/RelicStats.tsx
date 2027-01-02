import { useEffect, useState } from "react";
import { pointsLeft, raiseRelic, spend, statNames, type RelicRule, type RelicStats as Stats, type Substat } from "../engine/gear";
import { Icon } from "./Icon";
import { NumberInput } from "./NumberInput";

/**
 * Picks a relic weapon's stats the way the game does: an arrow on each side of a meter. Relics with points
 * to spread have a number box too. `limit`: the most of one stat that counts in this fight.
 */
export function RelicStats({ rule, gearClass, value, limit, onChange }: { gearClass: string; rule: RelicRule; value: Stats; limit: number; onChange: (s: Stats) => void }) {
  const NAMES = statNames(gearClass), left = rule.total ? pointsLeft(rule, value) : 0;
  const [error, setError] = useState<{ stat: Substat; text: string } | null>(null);
  useEffect(() => {
    if (!error) return;
    const t = setTimeout(() => setError(null), 4500);
    return () => clearTimeout(t);
  }, [error]);
  const change = (s: Stats) => { setError(null); onChange(s); };
  const raise = (stat: Substat) => {
    const now = value[stat] ?? 0, most = now < limit ? limit : rule.large;
    const r = !rule.total ? raiseRelic(rule, value, stat, NAMES) : now >= rule.large ? `${NAMES[stat]} is already at its highest` : left <= 0 ? "No points left. Lower another stat first" : spend(rule, value, stat, most);
    if (typeof r === "string") setError({ stat, text: r }); else change(r);
  };
  const lost = rule.total ? rule.stats.reduce((n, s) => n + Math.max(0, (value[s] ?? 0) - limit), 0) : 0;
  return (
    <div className={rule.total ? "relic points" : "relic"}>
      {rule.stats.map((s) => {
        const now = value[s] ?? 0;
        return (
          <div key={s} className="relic-row" role="group" aria-label={NAMES[s]}>
            <span>{NAMES[s]}</span>
            <button aria-label={`Set ${NAMES[s]} to 0`} onClick={() => (now ? change({ ...value, [s]: 0 }) : setError({ stat: s, text: `${NAMES[s]} is already at 0` }))}><span className="flip"><Icon name="chevron" /></span></button>
            <div className="relic-meter"><i style={{ width: `${(now / rule.large) * 100}%` }} /></div>
            <button aria-label={`Raise ${NAMES[s]}`} onClick={() => raise(s)}><Icon name="chevron" /></button>
            {rule.total ? <NumberInput aria-label={`${NAMES[s]} points`} min={0} max={rule.large} value={now} onChange={(e) => change(spend(rule, value, s, +e.target.value))} /> : <output>{now}</output>}
            {error?.stat === s && <div className="relic-error" role="alert">{error.text}</div>}
          </div>
        );
      })}
      {rule.total && <p className="note">{left} of {rule.total} points left. Up to {limit < rule.large ? `${limit} in one stat counts in this fight` : `${rule.large} in one stat`}.{lost > 0 && <span className="warn-text"> {lost} {lost > 1 ? "are" : "is"} wasted here.</span>}</p>}
    </div>
  );
}
