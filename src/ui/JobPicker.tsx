import { useRef, useState } from "react";
import { JOBS } from "../data";
import type { JobData, Plan } from "../engine/types";
import { ContextMenu } from "./ContextMenu";
import { Icon } from "./Icon";
import { iconFor } from "./icons";

const ROLES: [string, string[]][] = [["Tanks", ["fending"]], ["Melee", ["maiming", "striking", "scouting"]], ["Ranged", ["aiming"]], ["Casters", ["casting"]], ["Healers", ["healing"]]];

/** Nothing at all until the icons have been downloaded. */
export const JobIcon = ({ job }: { job?: { iconId: number } }) => {
  const url = job && iconFor(job);
  return url ? <img className="job-icon" src={url} alt="" width={22} height={22} /> : null;
};

export function JobPicker({ job, pulls, hasPull, plans, planId, onPick, onPull, onOpen }: {
  job: JobData; onPick: (job: string) => void;
  /** Jobs with a real pull in the log this plan is for. Empty for other fights. `hasPull`: this plan already shows its own. */
  pulls: string[]; hasPull: boolean; onPull: (job: string) => void;
  /** Saved plans for this fight, newest first. */
  plans: Plan[]; planId: string; onOpen: (p: Plan) => void;
}) {
  const ref = useRef<HTMLButtonElement>(null);
  /** `to`: the job that was picked, if there's more than one way to open it. */
  const [at, setAt] = useState<{ x: number; y: number; to?: JobData } | null>(null);
  const close = () => { setAt(null); ref.current?.focus(); };
  const saved = (j: JobData) => plans.filter((p) => p.job === j.job && p.id !== planId).slice(0, 5);
  const canPull = (j: JobData) => pulls.includes(j.job) && !(j.job === job.job && hasPull);
  const jobs = ROLES.flatMap(([role, classes]) => Object.values(JOBS).filter((j) => classes.includes(j.gearClass)).map((j, i) => ({
    heading: i ? undefined : role, on: j.job === job.job,
    label: <><JobIcon job={j} />{j.name}{pulls.includes(j.job) && <small className="in-log">In this log</small>}</>,
    run: () => {
      if (canPull(j) || saved(j).length) setAt({ ...at!, to: j });
      else if (j.job !== job.job) onPick(j.job);
    },
  })));
  const ways = (j: JobData) => [
    ...(canPull(j) ? [{ label: j.job === job.job ? "Add the real pull from this log" : "Load the real pull from this log", run: () => onPull(j.job) }] : []),
    ...saved(j).map((p) => ({ label: `Open "${p.name}"`, run: () => onOpen(p) })),
    ...(j.job === job.job ? [] : [{ label: "Start a blank plan", run: () => onPick(j.job) }]),
  ].map((x, i) => ({ ...x, heading: i ? undefined : j.name }));
  return (
    <>
      <button ref={ref} className="job-picker" aria-label={`Job: ${job.name}`} aria-haspopup="menu" aria-expanded={!!at} title={pulls.length ? "The job this plan is for. Jobs in this log are marked, and you can load their real pull" : "The job this plan is for"}
        onClick={() => { const b = ref.current!.getBoundingClientRect(); setAt(at ? null : { x: b.left, y: b.bottom + 4 }); }}>
        <JobIcon job={job} />{job.name}<Icon name="chevron" />
      </button>
      {at && <ContextMenu key={at.to?.job ?? "jobs"} x={at.x} y={at.y} items={at.to ? ways(at.to) : jobs} label={at.to ? at.to.name : "Job"} opener={ref.current} onClose={close} />}
    </>
  );
}
