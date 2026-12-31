import { useRef, useState } from "react";
import { JOBS } from "../data";
import type { JobData } from "../engine/types";
import { ContextMenu } from "./ContextMenu";
import { Icon } from "./Icon";
import { iconFor } from "./icons";

const ROLES: [string, string[]][] = [["Tanks", ["fending"]], ["Melee", ["maiming", "striking", "scouting"]], ["Ranged", ["aiming"]], ["Casters", ["casting"]], ["Healers", ["healing"]]];

/** Nothing at all until the icons have been downloaded. */
export const JobIcon = ({ job }: { job?: { iconId: number } }) => {
  const url = job && iconFor(job);
  return url ? <img className="job-icon" src={url} alt="" width={22} height={22} /> : null;
};

export function JobPicker({ job, onPick }: { job: JobData; onPick: (job: string) => void }) {
  const ref = useRef<HTMLButtonElement>(null);
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  const close = () => { setAt(null); ref.current?.focus(); };
  const items = ROLES.flatMap(([role, classes]) => Object.values(JOBS).filter((j) => classes.includes(j.gearClass)).map((j, i) => ({
    heading: i ? undefined : role, on: j.job === job.job, label: <><JobIcon job={j} />{j.name}</>, run: () => { if (j.job !== job.job) onPick(j.job); },
  })));
  return (
    <>
      <button ref={ref} className="job-picker" aria-label={`Job: ${job.name}`} aria-haspopup="menu" aria-expanded={!!at} title="The job this plan is for"
        onClick={() => { const b = ref.current!.getBoundingClientRect(); setAt(at ? null : { x: b.left, y: b.bottom + 4 }); }}>
        <JobIcon job={job} />{job.name}<Icon name="chevron" />
      </button>
      {at && <ContextMenu x={at.x} y={at.y} items={items} label="Job" opener={ref.current} onClose={close} />}
    </>
  );
}
