// Saving and loading. In the desktop app each item is one JSON file written by
// Rust (src-tauri/src/lib.rs). In a plain browser, localStorage stands in.
import { invoke, isTauri } from "@tauri-apps/api/core";
import type { z } from "zod";
import { FightSchema, GearSetSchema, PlanSchema, PullsSchema, type Fight, type Plan, type Pulls } from "./engine/types";
import { repairFight, repairPlan } from "./repair";

const SCHEMAS = { plans: PlanSchema, fights: FightSchema, gear: GearSetSchema, draft: PlanSchema };
export type Kind = keyof typeof SCHEMAS;
type Item<K extends Kind> = z.infer<(typeof SCHEMAS)[K]>;
const repair = (kind: Kind, item: unknown) => (kind === "fights" ? repairFight(item as Fight) : kind === "plans" || kind === "draft" ? repairPlan(item as Plan) : item);

const lsPrefix = (kind: Kind) => `rotation-planner:${kind}:`;

const backend = isTauri()
  ? {
      list: (kind: Kind) => invoke<string[]>("store_list", { kind }),
      save: (kind: Kind, id: string, body: string) => invoke<void>("store_save", { kind, id, body }),
      remove: (kind: Kind, id: string) => invoke<void>("store_delete", { kind, id }),
      pulls: (id: string) => invoke<string | null>("store_read", { kind: "pulls", id }),
      savePulls: (id: string, body: string) => invoke<void>("store_save", { kind: "pulls", id, body }),
      removePulls: (id: string) => invoke<void>("store_delete", { kind: "pulls", id }),
    }
  : {
      list: async (kind: Kind) => Object.keys(localStorage).filter((k) => k.startsWith(lsPrefix(kind))).map((k) => localStorage.getItem(k)!),
      save: async (kind: Kind, id: string, body: string) => localStorage.setItem(lsPrefix(kind) + id, body),
      remove: async (kind: Kind, id: string) => localStorage.removeItem(lsPrefix(kind) + id),
      // Too big for localStorage, and the browser can't import logs anyway.
      pulls: async (_id: string): Promise<string | null> => null,
      savePulls: async () => {},
      removePulls: async () => {},
    };

/** Reads every item of a kind. Files that fail the check are skipped and counted. */
export async function loadAll<K extends Kind>(kind: K): Promise<{ items: Item<K>[]; bad: number }> {
  const items: Item<K>[] = [];
  let bad = 0;
  for (const text of await backend.list(kind)) {
    try {
      const item = SCHEMAS[kind].parse(JSON.parse(text)) as Item<K>;
      items.push(repair(kind, item) as Item<K>);
    } catch { bad++; }
  }
  return { items, bad };
}
export const save = <K extends Kind>(kind: K, item: Item<K>) => backend.save(kind, item.id, JSON.stringify(item, null, 1));
/** Every job's pull in an imported log. Read only when needed, because they're big. */
export async function loadPulls(id: string): Promise<Pulls | null> {
  const text = await backend.pulls(id);
  return text === null ? null : PullsSchema.parse(JSON.parse(text));
}
export const savePulls = (pulls: Pulls) => backend.savePulls(pulls.id, JSON.stringify(PullsSchema.parse(pulls)));
export const removePulls = (id: string) => backend.removePulls(id);
export const remove = (kind: Kind, id: string) => backend.remove(kind, id);

const MAX_IMPORT_BYTES = 5_000_000;
export async function readImport(file: File): Promise<{ kind: "plans" | "fights" | "gear"; item: Item<"plans"> | Item<"fights"> | Item<"gear"> }> {
  if (file.size > MAX_IMPORT_BYTES) throw new Error("That file is too large to be a plan or fight");
  let data: unknown;
  try { data = JSON.parse(await file.text()); } catch { throw new Error("That file isn't valid JSON"); }
  for (const kind of ["plans", "fights", "gear"] as const) {
    const r = SCHEMAS[kind].safeParse(data);
    if (r.success) return { kind, item: repair(kind, r.data) as Item<typeof kind> };
  }
  throw new Error("That file isn't a PPDP plan, fight or gear set");
}

/** Puts a timing report in the project's data/logs. An installed app has no project, so it goes to your downloads. Gives back where it went, in words. */
export async function saveReport(name: string, item: unknown): Promise<string> {
  const body = JSON.stringify(item), plain = name.replace(/[^A-Za-z0-9 ._-]/g, "").trim().slice(0, 110);
  if (isTauri() && (await invoke<boolean>("report_save", { name: plain, body }))) return "in the project's data/logs folder";
  download(plain, item, true);
  return "in your downloads";
}

/** `small`: without line breaks, for big files nobody reads. */
export function download(name: string, item: unknown, small = false) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(item, null, small ? 0 : 2)], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `${name.replace(/[^\p{L}\p{N} ._-]/gu, "").trim() || "plan"}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
