import { follows, secondsLeft, type Placement } from "../engine/simulate";
import type { Hint } from "../engine/hints";
import type { ActionDef, JobData } from "../engine/types";
import { iconFor } from "./icons";
import { SKILL_MIME, skillType } from "./Timeline";
import { alsoAdds, type TipContent } from "./Tooltip";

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

export function SkillPanel({ job, availability, hints, rowId, rowLabel, tip, onPlace }: {
  job: JobData; rowId: string; rowLabel: string; tip: (c: TipContent) => object; onPlace: (a: ActionDef) => void;
  availability: Map<string, Placement>;
  /** Skills to outline, as the game does for combos and procs. */
  hints: Map<string, Hint>;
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
    </footer>
  );
}
