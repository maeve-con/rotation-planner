import { follows, fullPotency, gaugeLabel, statusLabel } from "../engine/simulate";
import type { ActionDef, Effect, JobData } from "../engine/types";

const s = (ms: number) => `${+(ms / 1000).toFixed(2)}s`;

/** The facts at the top of a tooltip. */
export function stats(a: ActionDef): [string, string][] {
  const out: [string, string][] = [];
  if (a.potency) out.push(["Potency", fullPotency(a).toLocaleString()]);
  for (const v of a.variants ?? []) out.push([`With ${statusLabel(v.status)}`, `${v.potency.toLocaleString()}${v.instant ? ", instant" : ""}`]);
  if (a.ticks) out.push([a.potency ? "Over time" : "Potency", `${a.ticks.potency} per tick, ${a.ticks.potency * (a.ticks.count + (a.ticks.immediate ? 1 : 0))} in total`]);
  if (a.summon) {
    const hits = a.summon.actions.filter((x) => x.potency);
    out.push(["Potency", `${hits.reduce((n, h) => n + h.potency, 0).toLocaleString()} over ${hits.length} hits`]);
  }
  out.push(["Cast", a.castMs ? s(a.castMs) : "Instant"], ["Recast", s(a.cooldownMs ?? a.recastMs) + (a.charges > 1 ? `, ${a.charges} charges` : "")]);
  for (const c of a.costs) out.push(["Cost", `${c.amount.toLocaleString()} ${gaugeLabel(c.gauge)}`]);
  if (a.potency || a.ticks || a.needsTarget) out.push(["Range", [a.rangeYalms ? `${a.rangeYalms}y` : "Around you", a.radiusYalms ? `${a.radiusYalms}y area` : ""].filter(Boolean).join(", ")]);
  return out;
}

/** What it does, in short lines. Written from the data, so it always matches the engine. */
export function lines(a: ActionDef, job: JobData): string[] {
  const name = (id: string) => job.actions.find((x) => x.id === id)?.name ?? id;
  const out: string[] = [];
  if (a.combo) out.push(`Must follow ${follows(a).map(name).join(" or ")}`);
  if (a.positional) out.push(`Use it from the ${a.positional}. PPDP assumes you do`);
  for (const r of a.requires) out.push(`Needs ${statusLabel(r.status)}`);
  if (a.sureCrit) out.push("Always a critical hit");
  if (a.uses) out.push(a.uses.gives ? `Turns each ${a.uses.name} into ${a.uses.gives.each} ${gaugeLabel(a.uses.gives.gauge)}` : `Needs exactly ${a.uses.count} ${a.uses.name}, and uses all of it`);
  if (a.channel) out.push(`Gives ${Object.entries(a.channel.gauges).map(([g, n]) => `${n} ${gaugeLabel(g)}`).join(" and ")} every ${s(a.channel.everyMs)}, up to ${a.channel.count} times. Your next action ends it`);
  if (a.sureHit) out.push(`Always a critical direct hit${a.sureHit === true ? "" : ` during ${statusLabel(a.sureHit.during)}`}`);
  if (a.falloff) out.push(`${a.falloff * 100}% less damage to other enemies`);
  const effect = (e: Effect) => {
    if (e.type === "changeGauge") out.push(`Gives ${e.amount} ${gaugeLabel(e.gauge)}${e.onCombo ? " in combo" : ""}${e.ifHit ? " if you're hit" : ""}`);
    if (e.type === "reduceCooldown") out.push(`Takes ${s(e.ms)} off ${name(e.action)}'s cooldown${e.during ? ` with ${statusLabel(e.during)}` : ""}`);
    if (e.type === "grantStatus" && e.addsStacks) out.push(`Adds a stack of ${statusLabel(e.status)}${e.during ? ` during ${statusLabel(e.during)}` : ""}. ${e.addsStacks.max} stacks become ${statusLabel(e.addsStacks.becomes)}`);
    else if (e.type === "grantStatus" && e.onlyExtends) out.push(`Makes ${statusLabel(e.status)} last ${s(e.durationMs!)} longer, up to ${s(e.extendToMaxMs!)}`);
    else if (e.type === "grantStatus") {
      const def = job.statuses.find((x) => x.id === e.status);
      const crit = def?.critRate ? ` (+${Math.round(def.critRate * 100)}% critical hit rate)` : def?.nextWeaponskillCrits ? " (your next weaponskill is a critical hit)" : "";
      if (def?.mainStat) { out.push(`+${def.mainStat.percent}% ${statusLabel(def.mainStat.name)} for ${s(e.durationMs!)}, up to ${def.mainStat.max}. High quality`); if (job.actions.some((x) => x.summon)) out.push("Helps your pet too"); return; }
      if (def?.haste) { out.push(`Grants ${statusLabel(e.status)} (casts, recasts and auto-attacks are ${def.haste}% shorter) for ${s(e.durationMs!)}`); return; }
      if (def?.freeCombos) { out.push(`Your next ${e.stacks} combo weaponskills work without the ones before them, for ${s(e.durationMs!)}`); return; }
      const buff = crit || !def?.damageMultiplier ? crit : ` (+${Math.round((def.damageMultiplier - 1) * 100)}% damage)`;
      out.push(`Grants ${e.stacks ? `${e.stacks} stacks of ` : ""}${statusLabel(e.status)}${buff}${e.durationMs ? ` for ${s(e.durationMs)}` : ""}${e.extendToMaxMs ? `, up to ${s(e.extendToMaxMs)}` : ""}${e.endsWith ? `, or until ${statusLabel(e.endsWith)} ends` : ""}${e.during ? ` during ${statusLabel(e.during)}` : ""}${e.ifShieldBreaks ? " if the shield breaks" : ""}`);
    }
  };
  a.effects.forEach(effect);
  for (const c of a.costs) if (c.freeWith) out.push(`Free with ${statusLabel(c.freeWith)}`);
  const shares = job.actions.filter((x) => a.recastGroup && x.recastGroup === a.recastGroup && x.id !== a.id);
  if (shares.length) out.push(`Shares its cooldown with ${shares.map((x) => x.name).join(", ")}`);
  if (a.kind === "gcd" && a.potency && !a.needsTarget) out.push("Can be used with no target");
  return out;
}
