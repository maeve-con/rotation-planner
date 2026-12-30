import { useEffect, useState } from "react";
import { raiseRelic, type GearItem, type RelicStats as Stats, type Substat } from "../engine/gear";
import { Icon } from "./Icon";

const NAMES: Record<Substat, string> = { crit: "Critical hit", determination: "Determination", directHit: "Direct hit", skillSpeed: "Skill speed", tenacity: "Tenacity" };

/** Picks a relic weapon's stats the way the game does: an arrow on each side of a meter. */
export function RelicStats({ rule, value, onChange }: { rule: NonNullable<GearItem["relic"]>; value: Stats; onChange: (s: Stats) => void }) {
  const [error, setError] = useState<{ stat: Substat; text: string } | null>(null);
  useEffect(() => {
    if (!error) return;
    const t = setTimeout(() => setError(null), 4500);
    return () => clearTimeout(t);
  }, [error]);
  const change = (s: Stats) => { setError(null); onChange(s); };
  const raise = (stat: Substat) => { const r = raiseRelic(rule, value, stat); if (typeof r === "string") setError({ stat, text: r }); else change(r); };
  return (
    <div className="relic">
      {rule.stats.map((s) => {
        const now = value[s] ?? 0;
        return (
          <div key={s} className="relic-row" role="group" aria-label={NAMES[s]}>
            <span>{NAMES[s]}</span>
            <button aria-label={`Set ${NAMES[s]} to 0`} onClick={() => (now ? change({ ...value, [s]: 0 }) : setError({ stat: s, text: `${NAMES[s]} is already at 0` }))}><span className="flip"><Icon name="chevron" /></span></button>
            <div className="relic-meter"><i style={{ width: `${(now / rule.large) * 100}%` }} /></div>
            <button aria-label={`Raise ${NAMES[s]}`} onClick={() => raise(s)}><Icon name="chevron" /></button>
            <output>{now}</output>
            {error?.stat === s && <div className="relic-error" role="alert">{error.text}</div>}
          </div>
        );
      })}
    </div>
  );
}
