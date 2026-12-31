// Gives each job the one potion that raises its own main stat.
import data from "../data/potions.json";
import type { ActionDef, JobData, StatusDef } from "./engine/types";

type MainStat = keyof typeof data.potions;
/** By armour, because every job that shares it shares a main stat. */
export const MAIN_STAT: Record<string, MainStat> = {
  fending: "strength", maiming: "strength", striking: "strength", scouting: "dexterity", aiming: "dexterity", casting: "intelligence", healing: "mind",
};

export function withPotion(job: JobData): JobData {
  const stat = MAIN_STAT[job.gearClass];
  if (!stat) throw new Error(`${job.job}: no main stat for ${job.gearClass}`);
  const p = data.potions[stat];
  const potion: ActionDef = {
    id: "potion", gameId: null, iconId: p.iconId, name: p.name, short: "Pot", tone: "utility", kind: "item", learnedAt: 1,
    castMs: 0, recastMs: p.recastMs, recastScalesWithSpeed: false, charges: 1, animationLockMs: 650, applicationDelayMs: 625,
    needsTarget: false, shape: "self", rangeYalms: 0, radiusYalms: 0, potency: null, preservesCombo: true, costs: [], requires: [],
    effects: [{ type: "grantStatus", at: "press", status: "medicated", durationMs: p.durationMs }],
    panel: "ogcd", panelOrder: 999, unverified: ["animationLockMs", "applicationDelayMs"],
  };
  const medicated: StatusDef = { id: "medicated", mainStat: { name: stat, percent: p.percent, max: p.max }, color: "#d7d0c0", iconId: data.buffIconId };
  return { ...job, statuses: [...job.statuses, medicated], actions: [...job.actions, potion] };
}
