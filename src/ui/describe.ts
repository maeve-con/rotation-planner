import { follows, fullPotency, gaugeCount, gaugeLabel, statusLabel } from "../engine/simulate";
import type { ActionDef, Effect, JobData } from "../engine/types";

const s = (ms: number) => `${+(ms / 1000).toFixed(2)}s`;

/** The facts at the top of a tooltip. */
export function stats(a: ActionDef): [string, string][] {
  const out: [string, string][] = [];
  if (a.limitBreak) {
    const { times, than, level } = a.limitBreak;
    return [...(times && times > 1 ? [["Damage", `${times} times ${than}`] as [string, string]] : []), ["Level", `${level}`], ["Cast", a.castMs ? s(a.castMs) : "Instant"], ["Locked after", s(a.animationLockMs!)],
      ...(times ? [["Range", `${a.rangeYalms}y${a.radiusYalms ? `, ${a.radiusYalms}y area` : a.shape === "aoe" ? ", in a line" : ""}`] as [string, string]] : [])];
  }
  const byStack = a.potencyByStacks?.potencies ?? (Array.isArray(a.growsWithCost) ? a.growsWithCost : null);
  if (byStack) out.push(["Potency", `${byStack.map((n) => n.toLocaleString()).join(", ")} with 1, 2 or 3 ${a.potencyByStacks ? "Coda" : gaugeLabel(a.costs[0]!.gauge)}`]);
  else if (a.growsWithCost) out.push(["Potency", `${a.potency!.base} with ${a.costs[0]!.amount} ${gaugeLabel(a.costs[0]!.gauge)}, ${(a.potency!.base * 100) / a.costs[0]!.amount} with 100`]);
  else if (a.potency) out.push(["Potency", fullPotency(a).toLocaleString() + (a.hits ? `, ${a.hits} times` : a.hitsWith ? `, ${a.hitsWith.hits} times with ${statusLabel(a.hitsWith.status)}` : "")]);
  for (const v of a.variants ?? []) out.push([`With ${statusLabel(v.status)}`, v.tick ? `${v.tick} per tick` : `${v.potency.toLocaleString()}${v.instant ? ", instant" : ""}${v.recastMs ? `, ${s(v.recastMs)} recast` : ""}`]);
  if (a.ticks) out.push([a.potency ? "Over time" : "Potency", `${a.ticks.potency} per tick, ${a.ticks.potency * (a.ticks.count + (a.ticks.immediate ? 1 : 0))} in total`]);
  if (a.summon) {
    const hits = a.summon.actions.filter((x) => x.potency), cost = a.costs.find((c) => c.gauge === a.summon!.grows);
    out.push(["Potency", `${hits.reduce((n, h) => n + h.potency, 0).toLocaleString()} over ${hits.length} hits${cost ? `, with ${cost.amount} ${gaugeLabel(cost.gauge)}` : ""}`]);
  }
  if (a.ninjutsu) out.push(["Mudra", `${a.ninjutsu.steps}, ${s(a.ninjutsu.steps * 500)} in all, then a 1.5s GCD`]);
  out.push(["Cast", a.castMs ? s(a.castMs) : "Instant"], ["Recast", s(a.cooldownMs ?? a.recastMs) + (a.charges > 1 ? `, ${a.charges} charges` : "")]);
  if (a.countsHits) out.unshift(["Potency", `${a.countsHits.potency} per weaponskill, up to ${a.countsHits.max}`]);
  if (a.mpCost && !(a.aspect === "ice" && a.needsAspect)) out.push(["Cost", a.mpCost === "all" ? "All MP, at least 800" : !a.aspect ? `${a.mpCost.toLocaleString("en-US")} MP in Astral Fire, free in Umbral Ice` : a.aspect === "fire" ? `${a.mpCost.toLocaleString("en-US")} MP, double in Astral Fire without an Umbral Heart${a.needsAspect ? "" : ", free in Umbral Ice"}` : `${a.mpCost.toLocaleString("en-US")} MP, free in Astral Fire or Umbral Ice`]);
  for (const c of a.costs) out.push(["Cost", c.all ? `All ${gaugeLabel(c.gauge)}, at least ${c.amount}` : gaugeCount(c.amount, c.gauge)]);
  if (a.potency || a.ticks || a.needsTarget) out.push(["Range", [a.rangeYalms ? `${a.rangeYalms}y` : "Around you", a.radiusYalms ? `${a.radiusYalms}y area` : ""].filter(Boolean).join(", ")]);
  return out;
}

/** What it does, in short lines. Written from the data, so it always matches the engine. */
export function lines(a: ActionDef, job: JobData): string[] {
  const name = (id: string) => job.actions.find((x) => x.id === id)?.name ?? id;
  const out: string[] = [];
  if (a.limitBreak) {
    const { mitigation, durationMs, times } = a.limitBreak;
    if (mitigation) out.push(`Everyone takes ${mitigation}% less damage for ${s(durationMs!)}`);
    if (times) out.push("The damage comes from your whole party's weapons, so buffs and gear don't change it. It isn't in your DPS");
    out.push("Doesn't use the GCD, but nothing else works until it's done", "PPDP doesn't know how full the limit gauge is");
    return out;
  }
  if (a.combo) out.push(`Must follow ${follows(a).map(name).join(" or ")}`);
  if (a.positional) out.push(`Use it from the ${a.positional}. PPDP assumes you do`);
  for (const r of a.requires) out.push(`Needs ${statusLabel(r.status)}`);
  if (a.requiresAny?.some((x) => !x.startsWith("after_"))) out.push(`Needs ${a.requiresAny.map(statusLabel).join(" or ")}`);
  else if (a.requiresAny) out.push(`Must come ${a.requiresAny.map((x) => statusLabel(x).replace(/^After/, "after")).join(" or ")}`);
  if (a.petHit) out.push(job.stats.pet?.mainStatScale ? "Your summon does the damage, with its own stats and the buffs you have when it attacks" : "Your shadow does the damage, with its own stats");
  if (a.ninjutsu) out.push(`The mudra are included. Shares ${a.charges} charges with every other ninjutsu. Free with ${statusLabel(job.ninjutsu!.free)}`);
  if (a.alsoHits) out.push(`Also hits everyone in your ${statusLabel(a.alsoHits.during)} for ${a.alsoHits.potency}${a.combo ? " in combo" : ""}`);
  if (a.countsHits) out.push(`Counts the weaponskills that land in the next ${s(a.countsHits.durationMs)}, then does its damage`, "Never a critical or direct hit, so its potency counts for less in your totals", "Uses the buffs from when you press it");
  if (a.setsOff) out.push(`Sets off ${name(a.setsOff)} right away, with the weaponskills counted so far`);
  if (a.finishesPet) { const pet = job.actions.find((x) => x.id === a.finishesPet!.action)!; out.push(`${pet.name} uses ${pet.summon!.actions.slice(pet.summon!.finish).map((x) => x.name).join(" and ")} now, then leaves`); }
  if (a.summon?.grows) out.push(`Hits harder with more ${gaugeLabel(a.summon.grows)}, up to ${100 / a.costs.find((c) => c.gauge === a.summon!.grows)!.amount} times as hard with 100`);
  if (a.ticks?.channel) out.push("Your next action ends it");
  if (a.skipsSure) { const b = job.statuses.find((x) => x.nextWeaponskillSure); if (b) out.push(`Doesn't use up ${statusLabel(b.id)}`); }
  if (a.sureCrit) out.push("Always a critical hit");
  if (job.stats.magic && a.physical) out.push("Physical damage");
  if (job.dualcast && a.castMs && a.category === "spell") out.push(`Casting it gives ${statusLabel(job.dualcast.status)}, so your next spell is instant. Not if it was instant itself`);
  if (a.keepsInstant) out.push(`Doesn't use up ${job.statuses.filter((x) => x.makesInstant).map((x) => statusLabel(x.id)).join(", ").replace(/, (?=[^,]*$)/, " or ")}`);
  if (a.onlyAt) out.push(`Comes after ${[a.onlyAt.after].flat().map(name).join(" or ")}${[a.onlyAt.amount].flat().includes(0) && a.onlyAt.gauge === "demi" ? ", and first in a fight" : ""}`);
  const aspects = job.aspects, pct = (list: number[]) => list.map((x) => `${Math.round(x * 100)}%`).join(", ");
  if (aspects && a.aspect === "fire") out.push(`Fire: ${pct(aspects.own)} damage with 1, 2 or 3 Astral Fire${a.needsAspect ? "" : `, ${pct(aspects.other)} with Umbral Ice`}`);
  if (aspects && a.aspect === "ice" && !a.needsAspect) out.push(`Ice: ${pct(aspects.other)} damage with 1, 2 or 3 Astral Fire`);
  if (aspects && (a.aspect === "ice" || a.restoresMp)) out.push(`Gives ${aspects.restores.map((n) => n.toLocaleString("en-US")).join(", ")} MP with 1, 2 or 3 Umbral Ice`);
  if (aspects && a.castMs && a.aspect && !a.needsAspect) out.push(`Casts twice as fast with 3 ${a.aspect === "fire" ? "Umbral Ice" : "Astral Fire"}`);
  if (a.needsAspect) out.push(`Needs ${a.needsAspect === "fire" ? "Astral Fire" : a.needsAspect === "ice" ? "Umbral Ice" : "Astral Fire or Umbral Ice"}`);
  if (a.shifts) out.push(a.shifts.to === "other" ? "Swaps between Astral Fire and Umbral Ice, with 1 stack" : `${a.shifts.stacks === "more" ? "Adds a stack of" : `Gives ${a.shifts.stacks}`} ${a.shifts.to === "fire" ? "Astral Fire" : "Umbral Ice"}. Either one is +27% damage`);
  for (const c of a.costs) { const g = job.gauges.find((x) => x.id === c.gauge)!; if (g.passiveRegen?.starts) out.push(`You get a ${gaugeLabel(g.id)} every ${s(g.passiveRegen.everyMs)}, from your first Astral Fire or Umbral Ice`); }
  if (a.heartsSaveMp) out.push("With any Umbral Hearts, it uses them all and only costs 66% of your MP");
  if (a.instantOutOfCombat) out.push("Instant before the fight starts");
  for (const d of job.statuses) if (d.speeds?.actions.includes(a.id)) out.push(`${d.speeds.percent}% faster with ${statusLabel(d.id)}, and uses a stack`);
  if (a.becomes) out.push(`Becomes ${name(a.becomes.action)} with ${gaugeCount(a.becomes.amount, a.becomes.gauge)}`);
  if (a.form) {
    const own = statusLabel(a.form.in);
    if (a.form.must) out.push(`Needs ${own}`);
    if (a.form.potency) out.push(`${a.potency!.base + a.form.potency} potency in ${own}`);
    if (a.form.sureCrit) out.push(`Always a critical hit in ${own}`);
    out.push(`Changes you to ${statusLabel(a.form.next)}`, `Opens ${/^A/.test(gaugeLabel(a.form.chakra)) || /^O/.test(gaugeLabel(a.form.chakra)) ? "an" : "a"} ${gaugeLabel(a.form.chakra)} during ${statusLabel(job.forms!.balance)}`);
  }
  if (a.fury) out.push(`+${a.fury.potency} potency with ${gaugeLabel(a.fury.gauge)}, and uses one`);
  if (a.perGauge) out.push(`+${a.perGauge.potency} potency for each ${gaugeLabel(a.perGauge.gauge)}, and uses all of it`);
  if (a.blitz) out.push(`Needs 3 Beast Chakra${a.blitz === "nadi" ? " and both Nadi" : a.blitz === 1 ? " of the same kind" : `, ${a.blitz === 3 ? "all different" : "of 2 kinds"}`}`);
  if (a.needsEmpty) out.push(`Can't be used while you have ${a.needsEmpty.name}`);
  if (a.onlyBelow) out.push(`Needs less than ${a.onlyBelow.amount} ${gaugeLabel(a.onlyBelow.gauge)}`);
  if (job.critGauge && a.potency && a.category === "weaponskill") out.push(a.noCritGauge ? `Critical hits don't give ${gaugeLabel(job.critGauge.gauge)}` : `Critical hits give 1 ${gaugeLabel(job.critGauge.gauge)}${job.critGauge.percent ? ` ${job.critGauge.percent}% of the time` : ""}. PPDP counts the average`);
  if (a.uses) out.push(!a.uses.count && !a.uses.gives ? `Uses all your ${a.uses.name}, at least 1. Each different song gives one` : a.uses.gives ? `Turns each ${a.uses.name} into ${a.uses.gives.each} ${gaugeLabel(a.uses.gives.gauge)}` : `Needs exactly ${a.uses.count} ${a.uses.name}, and uses all of it`);
  if (a.channel) out.push(`Gives ${Object.entries(a.channel.gauges).map(([g, n]) => `${n} ${gaugeLabel(g)}`).join(" and ")} every ${s(a.channel.everyMs)}, up to ${a.channel.count} times. Your next action ends it`);
  if (a.sureHit) out.push(`Always a critical direct hit${a.sureHit === true ? "" : ` during ${statusLabel(a.sureHit.during)}`}`);
  if (a.falloff) out.push(`${Math.round(a.falloff * 100)}% less damage to other enemies`);
  if (a.refreshes) out.push(`Starts ${a.refreshes.map(name).join(" and ")} again for their full time, if they're still on, with the buffs you have now`);
  const odds = (id?: string) => { const c = job.chances?.find((x) => x.id === id); return c ? `${c.percent}% of the time: ` : ""; };
  const effect = (e: Effect) => {
    if (e.type === "repertoire") { out.push("Gives Repertoire while you're singing"); return; }
    if (e.type === "changeGauge" && e.gauge === a.onlyAt?.gauge && e.gauge === "demi") return;
    if (e.type === "changeGauge") out.push(`${odds(e.chance)}Gives ${gaugeCount(e.amount, e.gauge)}${e.orElse ? `, or ${gaugeLabel(e.orElse)} if you already have it` : ""}${e.prepull ? `, or ${e.prepull} before the pull` : ""}${e.onCombo ? (a.form ? ` in ${statusLabel(a.form.in)}` : " in combo") : ""}${e.ifHit ? " if you're hit" : ""}${e.whileAny ? ` while ${e.whileAny.map(statusLabel).join(" or ")} is up` : ""}`);
    if (e.type === "reduceCooldown") out.push(`Takes ${s(e.ms)} off ${name(e.action)}'s cooldown${e.during ? ` with ${statusLabel(e.during)}` : ""}`);
    if (e.type === "grantStatus" && e.addsStacks) out.push(`Adds a stack of ${statusLabel(e.status)}${e.during ? ` during ${statusLabel(e.during)}` : ""}. ${e.addsStacks.max} stacks become ${statusLabel(e.addsStacks.becomes)}`);
    // Only there so the follow-ups know what came before them.
    else if (e.type === "grantStatus" && e.status.startsWith("after_")) return;
    else if (e.type === "grantStatus" && e.onlyExtends) out.push(`Makes ${statusLabel(e.status)} last ${s(e.durationMs!)} longer, up to ${s(e.extendToMaxMs!)}`);
    else if (e.type === "grantStatus") {
      const def = job.statuses.find((x) => x.id === e.status);
      const song = job.songs?.each[e.status];
      if (song) {
        const own = def?.critRate ? `+${Math.round(def.critRate * 100)}% critical hit rate` : def?.directRate ? `+${Math.round(def.directRate * 100)}% direct hit rate` : `+${Math.round((def!.damageMultiplier! - 1) * 100)}% damage`;
        out.push(`Sing for ${s(job.songs!.durationMs)}: ${own}, and an ${job.chances!.find((c) => c.id === job.songs!.chance)!.percent}% chance of Repertoire every ${s(job.songs!.everyMs)}`, `Each Repertoire ${job.songs!.voice ? `gives ${job.songs!.voice.amount} ${gaugeLabel(job.songs!.voice.gauge)}, and ` : ""}${song.cuts ? `takes ${s(song.cuts.ms)} off ${name(song.cuts.action)}'s cooldown` : song.haste ? `makes GCDs and auto-attacks ${song.haste}% shorter, up to ${song.haste * song.max!}%` : `${job.songs!.voice ? "" : "gives "}a stack for Pitch Perfect, up to ${song.max}`}`, "Ends the song you were singing");
        const muse = job.songs!.muse;
        if (song.haste && muse) out.push(`The next song starts with ${statusLabel(muse.status)}: GCDs and auto-attacks are ${muse.haste.join(", ")}% shorter for ${s(muse.durationMs)}, for 1, 2, 3 or 4 stacks`);
        return;
      }
      if (def?.onlyAllows) { out.push(`The steps are included, and you get them all right. Only ${def.onlyAllows.map(name).join(" or ")} works until you finish, within ${s(e.durationMs!)}`); return; }
      if (def?.multiplierByStacks) { out.push(`+${def.multiplierByStacks.map((m) => Math.round((m - 1) * 100)).join(", ")}% damage for ${s(e.durationMs!)}, for 1, 2 or 3 Coda`); return; }
      const rates = [def?.critRate && `critical hit rate`, def?.directRate && "direct hit rate"].filter(Boolean);
      const crit = def?.directRate ? ` (+${Math.round(def.directRate * 100)}% ${rates.join(" and ")})` : def?.critRate ? ` (+${Math.round(def.critRate * 100)}% critical hit rate)` : def?.nextWeaponskillCrits ? " (your next weaponskill is a critical hit)" : def?.nextWeaponskillSure ? " (your next weaponskill is a critical direct hit)" : def?.addsPotency ? ` (+${def.addsPotency} potency for single-target weaponskills)` : "";
      if (def?.mainStat) { out.push(`+${def.mainStat.percent}% ${statusLabel(def.mainStat.name)} for ${s(e.durationMs!)}, up to ${def.mainStat.max}. High quality`); if (job.actions.some((x) => x.summon)) out.push("Helps your pet too"); return; }
      if (def?.haste) { out.push(`Grants ${statusLabel(e.status)} (casts, recasts and auto-attacks are ${def.haste}% shorter) for ${s(e.durationMs!)}`); return; }
      if (def?.autoHaste) { out.push(`Grants ${statusLabel(e.status)} (the time between auto-attacks is ${def.autoHaste}% shorter) for ${s(e.durationMs!)}`); return; }
      if (def?.freeCombos) { out.push(`Your next ${e.stacks} combo weaponskills work without the ones before them, for ${s(e.durationMs!)}`); return; }
      if (def?.id === job.ninjutsu?.chain) { out.push("Your next three GCDs are ninjutsu with one, two, then three mudra. They cost no charge, and nothing else works until they're done"); return; }
      if (def?.id === job.ninjutsu?.free) { out.push(`Your next ninjutsu costs no charge and does 30% more damage, for ${s(e.durationMs!)}`); return; }
      if (def?.onHit?.pet) out.push(`Your next ${e.stacks} weaponskills also make your shadow attack for ${def.onHit.pet.potency}, or ${def.onHit.pet.aoe} with AoE, and give ${Object.entries(def.onHit.gauges).map(([g, n]) => `${n} ${gaugeLabel(g)}`).join(" and ")} each`);
      if (e.stacksTo) { out.push(`Adds a stack of ${statusLabel(e.status)}, up to ${e.stacksTo}, for ${s(e.durationMs!)}`); return; }
      if (def?.speeds) { const others = job.actions.filter((x) => def.speeds!.actions.includes(x.id) && !x.castMs).map((x) => x.name); out.push(`Your next ${e.stacks} colour spells, ${others.join(", ").replace(/, ([^,]*)$/, " or $1")} are ${def.speeds.percent}% faster, for ${s(e.durationMs!)}.${def.speeds.then ? ` The last one gives ${statusLabel(def.speeds.then.status)}.` : ""} PPDP assumes you stay in the circle`); return; }
      if (def?.startsUp) { out.push(`Paints it. PPDP starts the fight with it ready`); return; }
      if (def?.makesInstant) { out.push(e.stacks ? `Your next ${e.stacks} spells with a cast time are instant, for ${s(e.durationMs!)}` : `Your next ${def.makesInstant === true ? "spell" : def.makesInstant.map(name).join(", ").replace(/, (?=[^,]*$)/, " or ")} is instant, for ${s(e.durationMs!)}`); return; }
      const buff = crit || !def?.damageMultiplier ? crit : ` (+${Math.round((def.damageMultiplier - 1) * 100)}% ${def.magicOnly ? "magic " : ""}damage)`;
      if (def?.raisesMax) { const more = Object.entries(def.raisesMax)[0]!; if (def.onHit?.gauges[more[0]]) out.push(`During it you can have ${more[1]} ${gaugeLabel(more[0])}, and each weaponskill gives ${def.onHit.gauges[more[0]]} more`); }
      if (def?.partyGauge) out.push(`Your party gives you about ${Math.round((def.partyGauge.triesPerSecond * job.chances!.find((c) => c.id === def.partyGauge!.chance)!.percent! * e.durationMs! * (def.partyGauge.amount ?? 1)) / 100_000)} ${gaugeLabel(def.partyGauge.gauge)} over that time, if the party stat bonus is on`);
      out.push(`${odds(e.chance)}Grants ${e.stacks ? `${e.stacks} stacks of ` : ""}${statusLabel(e.status)}${buff}${e.durationMs ? ` for ${s(e.durationMs)}` : ""}${e.extendToMaxMs ? `, up to ${s(e.extendToMaxMs)}` : ""}${e.endsWith ? `, or until ${statusLabel(e.endsWith)} ends` : ""}${e.during ? (e.during.startsWith("after_") ? ` ${statusLabel(e.during).replace("After", "after")}` : ` during ${statusLabel(e.during)}`) : ""}${e.ifShieldBreaks ? " if the shield breaks" : ""}${e.ifSpent ? ` if you spend ${e.ifSpent} or more` : ""}${e.sureWith ? `. Always with ${statusLabel(e.sureWith)}` : ""}${e.sureIfLower ? `. Always while you have less ${e.sureIfLower.map(gaugeLabel).join(" than ")}` : ""}`);
    }
  };
  a.effects.forEach(effect);
  for (const id of new Set(a.costs.flatMap((c) => c.freeWith ?? []))) out.push(`Free with ${statusLabel(id)}`);
  if (job.emptiedBySpells && !a.costs.some((c) => c.gauge === job.emptiedBySpells) && a.category === "spell" && !a.combo) out.push(`Loses any ${gaugeLabel(job.emptiedBySpells)} you have`);
  const shares = job.actions.filter((x) => a.recastGroup && x.recastGroup === a.recastGroup && x.id !== a.id);
  if (shares.length && !a.ninjutsu) out.push(`Shares its cooldown with ${shares.map((x) => x.name).join(", ")}`);
  if (a.kind === "gcd" && a.potency && !a.needsTarget) out.push("Can be used with no target");
  return out;
}
