// FF Logs from inside the desktop app. The key and every request live in Rust
// (src-tauri/src/fflogs.rs). This page can only save, forget or use the key, never read it.
import { invoke, isTauri } from "@tauri-apps/api/core";
import { downloadFight } from "../tools/download-fight.mjs";
import { FightSchema, type Fight } from "./engine/types";

export const canUseLogs = isTauri();
export const hasKey = () => invoke<boolean>("fflogs_has_key");
export const saveKey = (id: string, secret: string) => invoke<void>("fflogs_save_key", { id, secret });
export const forgetKey = () => invoke<void>("fflogs_forget_key");

export interface LogImport { fight: Fight; report: unknown; notes: string[] }

/** Downloads a fight and checks it like any other outside file. */
export async function importLog(link: string, job: string, onProgress: (text: string) => void): Promise<LogImport> {
  const r = await downloadFight({
    link, job,
    query: (query: string, variables: object) => invoke("fflogs_query", { query, variables }),
    onProgress: (label: string, n?: number) => onProgress(n === undefined ? label : `${label}: ${n.toLocaleString()} events`),
  });
  return { fight: FightSchema.parse(r.fight), report: r.report, notes: r.notes };
}
