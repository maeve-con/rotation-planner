import { follows, secondsLeft, type Placement } from "../engine/simulate";
import type { Hint } from "../engine/hints";
import type { ActionDef, JobData } from "../engine/types";
import { iconFor } from "./icons";
import { buffEffect, type PartyBuff } from "../engine/partyBuffs";
import { useState } from "react";
import { Icon } from "./Icon";
import { PARTY_MIME } from "./PartyBars";
import { SKILL_MIME, skillType } from "./Timeline";
import { alsoAdds, initials, type PartyTip, type TipContent } from "./Tooltip";

const GROUPS = [
  { id: "main", title: "Single target" },
  { id: "ogcd", title: "Off global cooldown" },
  { id: "situational", title: "AoE and situational" },
] as const;

/** Skills that combo into each other sit joined together, in order. */
function chains(actions: ActionDef[]): ActionDef[][] {
  const out: ActionDef[][] = [];
  for (const a of actions) {
    const last = out.at(-1);
    if (last && a.combo && follows(a).includes(last.at(-1)!.id)) last.push(a);
    else out.push([a]);
  }
  return out;
}

const OPEN_KEY = "rotation-planner:party-open";
/** Buffs from other players, to put on the selected row. Closed until you open it. */
function PartyPanel({ job, buffs, tip, onPlace }: { job: JobData; buffs: PartyBuff[]; tip: (c: PartyTip) => object; onPlace: (b: PartyBuff) => void }) {
  const [open, setOpen] = useState(() => { try { return localStorage.getItem(OPEN_KEY) === "1"; } catch { return false; } });
  const toggle = () => { setOpen(!open); try { localStorage.setItem(OPEN_KEY, open ? "0" : "1"); } catch { /* only a convenience */ } };
  return (
    <section className={open ? "skills-party open" : "skills-party"}>
      <h2><button aria-expanded={open} onClick={toggle}><Icon name="chevron" />Party buffs</button></h2>
      {open && (
        <div className="skill-grid">
          {buffs.map((b) => {
            const icon = iconFor(b), text = `${b.name} (${b.jobName}): ${buffEffect(b, job)} for ${b.durationMs / 1000}s`;
            return (
              <button key={b.id} className="skill party" style={{ "--c": b.color } as React.CSSProperties} draggable aria-label={text} {...tip({ buff: b })} onClick={() => onPlace(b)}
                onDragStart={(e) => { e.dataTransfer.setData(PARTY_MIME, b.id); e.dataTransfer.effectAllowed = "copy"; }}>
                {icon ? <img src={icon} alt="" draggable={false} /> : <b>{initials(b.name)}</b>}
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}

export function SkillPanel({ job, availability, hints, rowId, rowLabel, tip, party, onPlace, onParty }: {
  job: JobData; rowId: string; rowLabel: string; tip: (c: TipContent | PartyTip) => object; onPlace: (a: ActionDef) => void;
  availability: Map<string, Placement>;
  /** Skills to outline, as the game does for combos and procs. */
  hints: Map<string, Hint>;
  /** null while party buffs are turned off. */
  party: PartyBuff[] | null; onParty: (b: PartyBuff) => void;
}) {
  return (
    <footer className="skills" aria-label={`Skills, added to ${rowLabel}`}>
      {GROUPS.map((g) => (
        <section key={g.id} className={`skills-${g.id}`}>
          <h2>{g.title}</h2>
          <div className="skill-grid">
            {chains(job.actions.filter((a) => a.panel === g.id).sort((a, b) => a.panelOrder - b.panelOrder)).map((chain) => (
              <div key={chain[0]!.id} className="chain">
                {chain.map((a) => {
                  const { problem = null, waitMs = 0, fill = [], charges } = availability.get(a.id) ?? {};
                  const icon = iconFor(a), hint = hints.get(a.id), left = a.charges > 1 ? charges : undefined;
                  return (
                    <button key={a.id} className={`skill t-${a.tone} ${problem ? "off" : ""} ${hint ? "lit" : ""}`} draggable
                      aria-label={(problem ? `${a.name}. ${problem.text}` : fill.length ? `${a.name}. ${alsoAdds(fill)}` : hint ? `${a.name}. ${hint.text}` : a.name) + (left === undefined ? "" : `. ${left} of ${a.charges} charges`)}
                      {...tip({ action: a, rowId, problem, fill, hint: hint?.text })}
                      onClick={() => onPlace(a)}
                      onDragStart={(e) => { e.dataTransfer.setData(SKILL_MIME, a.id); e.dataTransfer.setData(skillType(a.id), ""); e.dataTransfer.effectAllowed = "copy"; }}
                    >
                      {icon ? <img src={icon} alt="" draggable={false} /> : <b>{a.short}</b>}
                      {problem?.code === "cooldown" && <i>{secondsLeft(waitMs)}</i>}
                      {fill.length > 0 && <em>+{fill.length}</em>}
                      {/* With none left, the countdown says enough. */}
                      {left !== undefined && problem?.code !== "cooldown" && <u aria-hidden="true">{left}</u>}
                      {/* Every limit break has the same icon in the game. */}
                      {icon && a.limitBreak && <em>{a.limitBreak.level}</em>}
                      {hint && <s aria-hidden="true" />}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        </section>
      ))}
      {party && <PartyPanel tip={tip} job={job} buffs={party} onPlace={onParty} />}
    </footer>
  );
}
