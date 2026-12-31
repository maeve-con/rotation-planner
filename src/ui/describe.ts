import { follows, fullPotency, gaugeCount, gaugeLabel, statusLabel } from "../engine/simulate";
import type { ActionDef, Effect, JobData } from "../engine/types";

const s = (ms: number) => `${+(ms / 1000).toFixed(2)}s`;

/** The facts at the top of a tooltip. */
export function stats(a: ActionDef): [string, string][] {
  const out: [string, string][] = [];
  if (a.potency) out.push(["Potency", fullPotency(a).toLocaleString() + (a.hits ? `, ${a.hits} times` : "")]);
  for (const v of a.variants ?? []) out.push([`With ${statusLabel(v.status)}`, v.tick ? `${v.tick} per tick` : `${v.potency.toLocaleString()}${v.instant ? ", instant" : ""}`]);
  if (a.ticks) out.push([a.potency ? "Over time" : "Potency", `${a.ticks.potency} per tick, ${a.ticks.potency * (a.ticks.count + (a.ticks.immediate ? 1 : 0))} in total`]);
  if (a.summon) {
    const hits = a.summon.actions.filter((x) => x.potency);
    out.push(["Potency", `${hits.reduce((n, h) => n + h.potency, 0).toLocaleString()} over ${hits.length} hits`]);
  }
  if (a.ninjutsu) out.push(["Mudra", `${a.ninjutsu.steps}, ${s(a.ninjutsu.steps * 500)} in all, then a 1.5s GCD`]);
  out.push(["Cast", a.castMs ? s(a.castMs) : "Instant"], ["Recast", s(a.cooldownMs ?? a.recastMs) + (a.charges > 1 ? `, ${a.charges} charges` : "")]);
  for (const c of a.costs) out.push(["Cost", gaugeCount(c.amount, c.gauge)]);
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
  if (a.requiresAny) out.push(`Must come ${a.requiresAny.map((x) => statusLabel(x).replace(/^After/, "after")).join(" or ")}`);
  if (a.petHit) out.push("Your shadow does the damage, with its own stats");
  if (a.ninjutsu) out.push(`The mudra are included. Shares ${a.charges} charges with every other ninjutsu. Free with ${statusLabel(job.ninjutsu!.free)}`);
  if (a.alsoHits) out.push(`Also hits everyone in your ${statusLabel(a.alsoHits.during)} for ${a.alsoHits.potency}${a.combo ? " in combo" : ""}`);
  if (a.sureCrit) out.push("Always a critical hit");
  if (a.form) {
    const own = statusLabel(a.form.in);
    if (a.form.must) out.push(`Needs ${own}`);
    if (a.form.sureCrit) out.push(`Always a critical hit in ${own}`);
    out.push(`Changes you to ${statusLabel(a.form.next)}`, `Opens ${/^A/.test(gaugeLabel(a.form.chakra)) || /^O/.test(gaugeLabel(a.form.chakra)) ? "an" : "a"} ${gaugeLabel(a.form.chakra)} during ${statusLabel(job.forms!.balance)}`);
  }
  if (a.fury) out.push(`+${a.fury.potency} potency with ${gaugeLabel(a.fury.gauge)}, and uses one`);
  if (a.perGauge) out.push(`+${a.perGauge.potency} potency for each ${gaugeLabel(a.perGauge.gauge)}, and uses all of it`);
  if (a.blitz) out.push(`Needs 3 Beast Chakra${a.blitz === "nadi" ? " and both Nadi" : a.blitz === 1 ? " of the same kind" : `, ${a.blitz === 3 ? "all different" : "of 2 kinds"}`}`);
  if (a.needsEmpty) out.push(`Can't be used while you have ${a.needsEmpty.name}`);
  if (a.onlyBelow) out.push(`Needs less than ${a.onlyBelow.amount} ${gaugeLabel(a.onlyBelow.gauge)}`);
  if (job.critGauge && a.potency && a.category === "weaponskill") out.push(a.noCritGauge ? `Critical hits don't give ${gaugeLabel(job.critGauge.gauge)}` : `Critical hits give 1 ${gaugeLabel(job.critGauge.gauge)}. PPDP counts the average`);
  if (a.uses) out.push(a.uses.gives ? `Turns each ${a.uses.name} into ${a.uses.gives.each} ${gaugeLabel(a.uses.gives.gauge)}` : `Needs exactly ${a.uses.count} ${a.uses.name}, and uses all of it`);
  if (a.channel) out.push(`Gives ${Object.entries(a.channel.gauges).map(([g, n]) => `${n} ${gaugeLabel(g)}`).join(" and ")} every ${s(a.channel.everyMs)}, up to ${a.channel.count} times. Your next action ends it`);
  if (a.sureHit) out.push(`Always a critical direct hit${a.sureHit === true ? "" : ` during ${statusLabel(a.sureHit.during)}`}`);
  if (a.falloff) out.push(`${a.falloff * 100}% less damage to other enemies`);
  const effect = (e: Effect) => {
    if (e.type === "changeGauge") out.push(`Gives ${gaugeCount(e.amount, e.gauge)}${e.orElse ? `, or ${gaugeLabel(e.orElse)} if you already have it` : ""}${e.prepull ? `, or ${e.prepull} before the pull` : ""}${e.onCombo ? (a.form ? ` in ${statusLabel(a.form.in)}` : " in combo") : ""}${e.ifHit ? " if you're hit" : ""}`);
    if (e.type === "reduceCooldown") out.push(`Takes ${s(e.ms)} off ${name(e.action)}'s cooldown${e.during ? ` with ${statusLabel(e.during)}` : ""}`);
    if (e.type === "grantStatus" && e.addsStacks) out.push(`Adds a stack of ${statusLabel(e.status)}${e.during ? ` during ${statusLabel(e.during)}` : ""}. ${e.addsStacks.max} stacks become ${statusLabel(e.addsStacks.becomes)}`);
    // Only there so the follow-ups know what came before them.
    else if (e.type === "grantStatus" && e.status.startsWith("after_")) return;
    else if (e.type === "grantStatus" && e.onlyExtends) out.push(`Makes ${statusLabel(e.status)} last ${s(e.durationMs!)} longer, up to ${s(e.extendToMaxMs!)}`);
    else if (e.type === "grantStatus") {
      const def = job.statuses.find((x) => x.id === e.status);
      const crit = def?.critRate ? ` (+${Math.round(def.critRate * 100)}% critical hit rate)` : def?.nextWeaponskillCrits ? " (your next weaponskill is a critical hit)" : "";
      if (def?.mainStat) { out.push(`+${def.mainStat.percent}% ${statusLabel(def.mainStat.name)} for ${s(e.durationMs!)}, up to ${def.mainStat.max}. High quality`); if (job.actions.some((x) => x.summon)) out.push("Helps your pet too"); return; }
      if (def?.haste) { out.push(`Grants ${statusLabel(e.status)} (casts, recasts and auto-attacks are ${def.haste}% shorter) for ${s(e.durationMs!)}`); return; }
      if (def?.autoHaste) { out.push(`Grants ${statusLabel(e.status)} (the time between auto-attacks is ${def.autoHaste}% shorter) for ${s(e.durationMs!)}`); return; }
      if (def?.freeCombos) { out.push(`Your next ${e.stacks} combo weaponskills work without the ones before them, for ${s(e.durationMs!)}`); return; }
      if (def?.id === job.ninjutsu?.chain) { out.push("Your next three GCDs are ninjutsu with one, two, then three mudra. They cost no charge, and nothing else works until they're done"); return; }
      if (def?.id === job.ninjutsu?.free) { out.push(`Your next ninjutsu costs no charge and does 30% more damage, for ${s(e.durationMs!)}`); return; }
      if (def?.onHit?.pet) out.push(`Your next ${e.stacks} weaponskills also make your shadow attack for ${def.onHit.pet.potency}, or ${def.onHit.pet.aoe} with AoE, and give ${Object.entries(def.onHit.gauges).map(([g, n]) => `${n} ${gaugeLabel(g)}`).join(" and ")} each`);
      if (e.stacksTo) { out.push(`Adds a stack of ${statusLabel(e.status)}, up to ${e.stacksTo}, for ${s(e.durationMs!)}`); return; }
      const buff = crit || !def?.damageMultiplier ? crit : ` (+${Math.round((def.damageMultiplier - 1) * 100)}% damage)`;
      if (def?.raisesMax) { const more = Object.entries(def.raisesMax)[0]!; if (def.onHit?.gauges[more[0]]) out.push(`During it you can have ${more[1]} ${gaugeLabel(more[0])}, and each weaponskill gives ${def.onHit.gauges[more[0]]} more`); }
      if (def?.partyGauge) out.push(`Your party gives you about ${Math.round((def.partyGauge.triesPerSecond * job.chances!.find((c) => c.id === def.partyGauge!.chance)!.percent! * e.durationMs!) / 100_000)} ${gaugeLabel(def.partyGauge.gauge)} over that time, if the party stat bonus is on`);
      out.push(`Grants ${e.stacks ? `${e.stacks} stacks of ` : ""}${statusLabel(e.status)}${buff}${e.durationMs ? ` for ${s(e.durationMs)}` : ""}${e.extendToMaxMs ? `, up to ${s(e.extendToMaxMs)}` : ""}${e.endsWith ? `, or until ${statusLabel(e.endsWith)} ends` : ""}${e.during ? (e.during.startsWith("after_") ? ` ${statusLabel(e.during).replace("After", "after")}` : ` during ${statusLabel(e.during)}`) : ""}${e.ifShieldBreaks ? " if the shield breaks" : ""}`);
    }
  };
  a.effects.forEach(effect);
  for (const c of a.costs) if (c.freeWith) out.push(`Free with ${statusLabel(c.freeWith)}`);
  const shares = job.actions.filter((x) => a.recastGroup && x.recastGroup === a.recastGroup && x.id !== a.id);
  if (shares.length && !a.ninjutsu) out.push(`Shares its cooldown with ${shares.map((x) => x.name).join(", ")}`);
  if (a.kind === "gcd" && a.potency && !a.needsTarget) out.push("Can be used with no target");
  return out;
}
