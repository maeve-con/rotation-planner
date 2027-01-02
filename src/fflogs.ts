// FF Logs from inside the desktop app. The key and every request live in Rust
// (src-tauri/src/fflogs.rs). This page can only save, forget or use the key, never read it.
import { invoke, isTauri } from "@tauri-apps/api/core";
import { downloadFight, fightLink, listFights, listPulls, parseReport } from "../tools/download-fight.mjs";
import { FightSchema, type Fight } from "./engine/types";
import type { Pull } from "./engine/guessKills";
import type { LogReport } from "./logRow";

export const canUseLogs = isTauri();
export const hasKey = () => invoke<boolean>("fflogs_has_key");
export const saveKey = (id: string, secret: string) => invoke<void>("fflogs_save_key", { id, secret });
export const forgetKey = () => invoke<void>("fflogs_forget_key");

export interface LogImport { fight: Fight; report: { job: string | null } & LogReport; reports: ({ job: string } & LogReport)[]; notes: string[] }

export interface ReportFight { id: number; name: string; boss: boolean; kill: boolean; durationMs: number; jobs: string[] }
export { fightLink };
/** Whether a link points at one fight or a whole report. */
export const isOneFight = (link: string) => parseReport(link).fightId !== null;
export const reportFights = (link: string): Promise<{ code: string; fights: ReportFight[] }> =>
  listFights({ link, query: (query: string, variables: object) => invoke("fflogs_query", { query, variables }) });

/** Every boss pull in a report, to guess kill times from. */
export const reportPulls = (link: string): Promise<(Pull & { fight: string })[]> =>
  listPulls({ link, query: (query: string, variables: object) => invoke("fflogs_query", { query, variables }) });

/** Downloads a fight and checks it like any other outside file. `jobs`: measure one of each of these, not only `job`. */
export async function importLog(link: string, job: string, onProgress: (text: string) => void, jobs: string[] | null = null): Promise<LogImport> {
  const r = await downloadFight({
    link, job, jobs,
    query: (query: string, variables: object) => invoke("fflogs_query", { query, variables }),
    onProgress: (label: string, n?: number) => onProgress(n === undefined ? label : `${label}: ${n.toLocaleString()} events`),
  });
  return { fight: FightSchema.parse(r.fight), report: r.report, reports: r.reports as LogImport["reports"], notes: r.notes };
}
