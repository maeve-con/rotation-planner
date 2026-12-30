import { fullPotency, gaugeLabel, statusLabel } from "../engine/simulate";
import type { ActionDef, Effect, JobData } from "../engine/types";

const s = (ms: number) => `${+(ms / 1000).toFixed(2)}s`;

/** The facts at the top of a tooltip. */
export function stats(a: ActionDef): [string, string][] {
  const out: [string, string][] = [];
  if (a.potency) out.push(["Potency", fullPotency(a).toLocaleString()]);
  if (a.ticks) out.push(["Potency", `${a.ticks.potency} per tick, ${a.ticks.potency * (a.ticks.count + (a.ticks.immediate ? 1 : 0))} in total`]);
  if (a.summon) {
    const hits = a.summon.actions.filter((x) => x.potency);
    out.push(["Potency", `${hits.reduce((n, h) => n + h.potency, 0).toLocaleString()} over ${hits.length} hits`]);
  }
  out.push(["Cast", a.castMs ? s(a.castMs) : "Instant"], ["Recast", s(a.recastMs) + (a.charges > 1 ? `, ${a.charges} charges` : "")]);
  for (const c of a.costs) out.push(["Cost", `${c.amount.toLocaleString()} ${gaugeLabel(c.gauge)}`]);
  if (a.potency || a.ticks || a.needsTarget) out.push(["Range", [a.rangeYalms ? `${a.rangeYalms}y` : "Around you", a.radiusYalms ? `${a.radiusYalms}y area` : ""].filter(Boolean).join(", ")]);
  return out;
}

/** What it does, in short lines. Written from the data, so it always matches the engine. */
export function lines(a: ActionDef, job: JobData): string[] {
  const name = (id: string) => job.actions.find((x) => x.id === id)?.name ?? id;
  const out: string[] = [];
  if (a.combo) out.push(`Must follow ${name(a.combo)}`);
  for (const r of a.requires) out.push(`Needs ${statusLabel(r.status)}`);
  if (a.falloff) out.push(`${a.falloff * 100}% less damage to other enemies`);
  const effect = (e: Effect) => {
    if (e.type === "changeGauge") out.push(`Gives ${e.amount} ${gaugeLabel(e.gauge)}${e.onCombo ? " in combo" : ""}`);
    if (e.type === "grantStatus") {
      const def = job.statuses.find((x) => x.id === e.status);
      const buff = def?.damageMultiplier ? ` (+${Math.round((def.damageMultiplier - 1) * 100)}% damage)` : "";
      out.push(`Grants ${e.stacks ? `${e.stacks} stacks of ` : ""}${statusLabel(e.status)}${buff}${e.durationMs ? ` for ${s(e.durationMs)}` : ""}${e.extendToMaxMs ? `, up to ${s(e.extendToMaxMs)}` : ""}${e.ifShieldBreaks ? " if the shield breaks" : ""}`);
    }
  };
  a.effects.forEach(effect);
  for (const c of a.costs) if (c.freeWith) out.push(`Free with ${statusLabel(c.freeWith)}`);
  const shares = job.actions.filter((x) => a.recastGroup && x.recastGroup === a.recastGroup && x.id !== a.id);
  if (shares.length) out.push(`Shares its cooldown with ${shares.map((x) => x.name).join(", ")}`);
  if (a.kind === "gcd" && a.potency && !a.needsTarget) out.push("Can be used with no target");
  return out;
}
