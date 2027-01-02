// Compares data/jobs with the game's own tables: IDs, icons, levels, recasts, charges, combos, range,
// and what each skill's description says about potency, buffs, durations and gauges. Prints every
// difference, and what the game doesn't say, so it's clear what still rests on another source.
// Does the same for levels 90, 80 and 70, with the descriptions the game shows at those levels.
//   npm run check-jobs
//   npm run check-jobs -- DRK 90   one job at one level
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { createServer } from "vite";
import { levelTexts } from "./level-text.mjs";
import { root, table } from "./sources.mjs";

/** Known and on purpose, so they don't hide new ones. Say why. */
const EXPECTED = {
  "36925": ["preservesCombo"],
  // 1.5s in game. The table only has the normal GCD, and the text just says speed doesn't change it.
  "24395": ["recast"], "24396": ["recast"], "24397": ["recast"],
  // Counted with all 8 stacks of Immortal Sacrifice. The text has the potency for one.
  "24385": ["potency"],
  // Ogi Namikiri: the game's table says 1.8s and no trait mentions it. Xivgear and Ama's sim both use 1.3s.
  "25781": ["cast"],
  // Starry Muse: the game says 20s. Nine uses in a log lasted 20.53 to 20.58s.
  "34675": ["starry muse duration"],
  // Plain Riposte isn't in PPDP, because you never want it.
  "7528": ["combo"],
  // Game text says 6s and 30s. Ours are when Plentiful Harvest is ready and until when it can be used. See docs/to-verify.md.
  // Blazing Shot and Auto Crossbow: 1.5s in game. The table only has the normal GCD.
  "36978": ["recast"], "16497": ["recast"],
  // Standard and Technical Finish: 1.5s in game, in both simulators. The table only has the normal GCD.
  // Technical Finish: the game says 20s. Ama's sim measured 20.45s and The Balance says 20.5s.
  "16003": ["recast"], "16004": ["recast", "technical finish duration"],
  // Flamethrower: the table calls it yours, the text says all enemies in a cone.
  // Phantom Kamaitachi: the table has no area, but the text says all enemies within 5 yalms.
  "25774": ["radius"],
  // Riddle of Fire: the game says 20s. Both simulators measured about 20.7s.
  // Riddle of Fire and Wind: measured in logs, 0.8s longer than the game says.
  "7395": ["riddle of fire duration"], "25766": ["riddle of wind duration"],
  // The Queen: the game says 12s. Her last hit lands about 16s after the press, in both simulators.
  "16501": ["automaton queen duration"],
  // Volley Fire's own text is an old one. The turret's says 35, or 70 with a full gauge.
  "2864": ["Volley Fire potency", "Volley Fire potency with 100"],
  "24405": ["bloodsown circle duration", "immortal sacrifice duration"],
};
const plain = (s) => (s ?? "").replace(/\*\*/g, "").replace(/(\d),(\d{3})/g, "$1$2");
const same = (s) => s.toLowerCase().replace(/[^a-z]/g, "");

/**
 * How long a status lasts, from the first "Duration" at or after the line that names it.
 * A skill's own buff, such as No Mercy, and damage over time aren't named, so those take the first one.
 */
function durationOf(name, own, text) {
  const lines = text.split("\n"), at = own ? 0 : lines.findIndex((l) => same(l).includes(same(name)));
  if (at < 0) return null;
  for (const l of lines.slice(at)) { const d = /Duration: ?(\d+)s/.exec(l); if (d) return +d[1] * 1000; }
  return null;
}
/** A skill's potency with a status: "Honed Steel Potency: 300", "increased by 100 while under the effect of", or "increased to 550". */
function named(status, text, base) {
  const name = status.replaceAll("_", " "), t = text.replaceAll("'", "");
  const by = new RegExp(`increased by (\\d+) while under the effect of ${name}`, "i").exec(t)?.[1];
  return new RegExp(`${name} Potency: ?(\\d+)`, "i").exec(t)?.[1] ?? (by && base + +by) ?? new RegExp(`${name} Bonus: Potency is increased to (\\d+)`, "i").exec(t)?.[1];
}
const PERCENT = { damageMultiplier: /damage (?:dealt|you deal)[^.%]*? by (\d+)%/i, critRate: /critical hit rate[^.%]*? by (\d+)%/i };

const squash = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
/** procs: which buff makes the game outline a skill, by the number in its row. traits: descriptions of the job's traits. unknown: filled with what the game's text doesn't give. */
export function check(job, actions, texts, { traits = [], statuses, unknown = [], procs } = {}) {
  const out = [], groups = new Map();
  for (const a of job.actions) {
    if (!a.gameId) continue;
    const row = actions.get(String(a.gameId)), text = plain(texts.get(String(a.gameId)));
    if (!row) { out.push(`${a.name}: the game has no action ${a.gameId}`); continue; }
    const say = (what, ours, game) => { if (String(ours) !== String(game) && !EXPECTED[a.gameId]?.includes(what)) out.push(`${a.name}: ${what} is ${ours}, the game says ${game}`); };
    say("name", a.name, row("Name").replace(/^the /, "The "));
    say("icon", a.iconId, row("Icon"));
    const faster = traits.map((t) => new RegExp(`Reduces (?:the )?(?:[^.\\n]* and )?${a.name}(?: and [^.\\n]*?)? recast timer? to (\\d+) seconds`).exec(t)).find(Boolean);
    const recast = faster ? +faster[1] * 1000 : +row("Recast100ms") * 100;
    say("recast", a.ninjutsu ? a.recastMs : a.cooldownMs ?? a.recastMs, recast);
    if (a.ninjutsu) {
      const [first] = /Mudra Combination: ?([^\n]+)/.exec(text)?.[1].split(" or ") ?? [], mudra = /Any one/.test(first) ? ["any"] : first.trim().split("→");
      say("mudra", a.ninjutsu.steps, mudra.length);
      say("last mudra", a.ninjutsu.last ?? "any", mudra.at(-1).toLowerCase());
      say("Kassatsu only", a.requires.some((r) => r.status === job.ninjutsu.free), /only be executed while under the effect of Kassatsu/.test(text));
    }
    // The table has the cast time before the trait that shortens it.
    const quicker = a.uses?.count && traits.map((t) => /Reduces Iaijutsu cast time to ([\d.]+) seconds/.exec(t)?.[1]).find(Boolean);
    const noCast = traits.some((x) => x.includes(`Allows for the immediate casting of ${a.name}.`));
    say("cast", a.castMs, noCast ? 0 : quicker ? quicker * 1000 : +row("Cast100ms") * 100);
    // Charges added by a trait only show in the text.
    if (!a.ninjutsu) say("charges", a.charges, /Maximum Charges: (\d)/.exec(text)?.[1] ?? Math.max(1, +row("MaxCharges")));
    // The game's list has no room for two buffs, so it says nothing about those. Samurai's just says "Tsubame-gaeshi".
    const lit = procs && statuses?.get(procs.get(row("ActionProcStatus")))?.("Name");
    if (lit && !lit.startsWith("Tsubame-gaeshi")) say("outlined by", (a.litBy ?? []).map(squash).join(" or ") || "nothing", squash(lit));
    say("preservesCombo", a.preservesCombo, row("PreservesCombo") === "True");
    // The description comes first: the table names one skill at most, and often the one it replaced.
    const before = [a.combo, ...(a.comboAlso ?? [])].map((id) => job.actions.find((x) => x.id === id)).filter(Boolean);
    const said = /Combo Action: ?(.+)/.exec(text)?.[1].trim();
    if (said) say("combo", before.map((x) => x.name).sort().join(" or "), said.split(" or ").sort().join(" or "));
    else if (a.combo && !/executed after [A-Z]/.test(text) && !before.some((x) => String(x.gameId) === row("ActionCombo"))) say("combo", before.map((x) => x.gameId).join(" or "), row("ActionCombo"));
    if (a.positional || /from a target's (flank|rear)/.test(text)) say("positional", a.positional ?? "none", /from a target's (flank|rear)/.exec(text)?.[1] ?? "none");
    const words = [...text.matchAll(/potency of (\d+)/g)].map((m) => +m[1]), combo = /(?:Potency|Potencies) is increased to (\d+) when executed after/.exec(text)?.[1] ?? /(?:Flank|Rear) Combo Potency: ?(\d+)/.exec(text)?.[1] ?? /Combo Potency: ?(\d+)/.exec(text)?.[1];
    if (a.potency) {
      if (words.length) say("potency", a.potency.base, /(\d+) when executed from/.exec(text)?.[1] ?? words[0]);
      if (a.potency.combo || combo) say("combo potency", a.potency.combo ?? "none", combo ?? "none");
      const less = /(\d+)% less for all/.exec(text)?.[1];
      if (less || a.falloff) say("less for other enemies", Math.round((a.falloff ?? 0) * 100), less ?? 0);
    } else if (words.length && !a.ticks && !a.summon && !/every time you suffer/.test(text)) out.push(`${a.name}: the game gives it a potency of ${words[0]}, we have none`);
    // Dances: all the steps are right.
    const danced = [...text.matchAll(/^\d Steps?: (\d+)$/gm)].at(-1)?.[1];
    if (danced && a.potency) say("potency", a.potency.base, danced);
    if (a.ticks && !a.potency && words.length) say("potency per hit", a.ticks.potency, words[0]);
    for (const v of a.variants ?? []) if (a.ninjutsu) {
      // Kassatsu's own text has the bonus.
      const more = +/damage for the next ninjutsu action by (\d+)%/.exec(plain(texts.get(String(job.actions.find((x) => x.id === v.status).gameId))))?.[1];
      say(`potency with ${v.status}`, v.tick ?? v.potency, Math.round(((a.ticks ?? { potency: a.potency?.base }).potency * (100 + more)) / 100));
    } else say(`potency with ${v.status}`, v.potency, v.potency === a.potency?.base ? v.potency : (a.positional && /(?:Flank|Rear) Enhanced Potency: ?(\d+)/.exec(text)?.[1]) || named(v.status, text, a.potency?.base));
    say("level", a.learnedAt, row("ClassJobLevel"));
    say("range", a.rangeYalms, row("Range") === "-1" ? (job.gearClass === "aiming" ? 25 : 3) : row("Range"));
    say("radius", a.radiusYalms, row("EffectRange"));
    say("type", a.category ?? "ability", { 2: "spell", 3: "weaponskill", 4: "ability" }[row("ActionCategory")]);
    say("only in combat", !!a.needsCombat, /only be executed while in combat/.test(text));
    // Group 58 is the GCD. Skills with their own cooldown on top have it second.
    const group = [row("CooldownGroup"), row("AdditionalCooldownGroup")].find((g) => g && g !== "58" && g !== "0");
    if (group) groups.set(group, [...(groups.get(group) ?? []), a]);
    if (a.uses?.count) say("Sen", a.uses.count, /accumulating (\d+) Sen/.exec(text)?.[1]);
    if (job.forms) {
      const title = (id) => job.gauges.concat(job.statuses).find((x) => x.id === id).id.replaceAll("_", " ").replace("opo opo", "opo-opo");
      say("form needed", a.form?.must ? title(a.form.in) : "none", /Can only be executed when in ([\w-]+ form)/.exec(text)?.[1] ?? "none");
      say("form after", a.form ? title(a.form.next).replace(" form", "") : "none", /Changes form to ([\w-]+)/.exec(text)?.[1] ?? "none");
      say("critical hit in form", !!a.form?.sureCrit, /Form Bonus: Guarantees a critical hit/.test(text));
      const fury = /(?:Flank|Rear) \S+ Fury Potency: ?(\d+)/.exec(text)?.[1] ?? /Fury Potency: ?(\d+)/.exec(text)?.[1];
      say("potency with Fury", a.fury ? a.potency.base + a.fury.potency : "none", fury ?? "none");
      say("Formless Fist", a.effects.some((e) => e.status === job.forms.any), /Grants Formless Fist/.test(text));
    }
    if (job.stats.magic && a.potency) say("physical", !!a.physical, row("AttackType") !== "5");
    if (job.balance) {
      const mana = (color) => +(new RegExp(`Increases (?:both Black Mana and White|${color}) Mana by (\\d+)`).exec(text)?.[1] ?? 0), ours = (g) => a.effects.find((e) => e.type === "changeGauge" && e.gauge === g)?.amount ?? 0;
      say("Black Mana", ours("black_mana"), mana("Black")); say("White Mana", ours("white_mana"), mana("White"));
      say("Mana Stacks", ours("mana_stacks"), /Grants a Mana Stack/.test(text) ? 1 : 0);
      for (const [g, color] of [["black_mana", "Black"], ["white_mana", "White"]]) say(`${color} Mana cost`, a.costs.find((c) => c.gauge === g)?.amount ?? 0, new RegExp(`Cost: (\\d+) ${color} Mana`).exec(text)?.[1] ?? 0);
      say("Mana Stack cost", a.costs.find((c) => c.gauge === "mana_stacks")?.amount ?? 0, /Mana Stack Cost: (\d+)/.exec(text)?.[1] ?? 0);
    }
    for (const d of job.statuses.filter((x) => x.speeds)) say(`uses ${d.id}`, d.speeds.actions.includes(a.id), /consumes a stack of Hyperphantasia/.test(text));
    say("instant outside combat", !!a.instantOutOfCombat, /Cast immediately when used outside of combat/.test(text));
    if (a.sureCrit) say("critical hit", true, /Delivers a critical hit/.test(text)); else if (/Delivers a critical hit/.test(text) && !a.sureHit) out.push(`${a.name}: the game makes it a sure critical hit`);
    if (job.aspects) {
      const cost = row("PrimaryCostType");
      say("element", a.aspect ?? "none", a.potency || a.aspect ? /Deals (fire|ice) damage/.exec(text)?.[1] ?? "none" : "none");
      say("MP cost", a.mpCost ?? 0, cost === "4" ? "all" : cost === "3" ? +row("PrimaryCostValue") * 100 : a.id === "paradox" ? a.mpCost : 0);
      const [, to, n] = /Grants (Astral Fire|Umbral Ice) (I+)(?![a-z])/.exec(text) ?? [];
      if (a.shifts && typeof a.shifts.stacks === "number" && a.shifts.to !== "other") say("Astral Fire or Umbral Ice", `${a.shifts.to} ${a.shifts.stacks}`, to && `${to === "Astral Fire" ? "fire" : "ice"} ${n.length}`);
      else if (to && !a.shifts) out.push(`${a.name}: the game gives ${to}, we have none`);
      const only = /only be executed while (?:under the effect of )?(.*)/.exec(text)?.[1] ?? "", fire = /Astral Fire/.test(only), ice = /Umbral Ice/.test(only);
      if (a.id !== "flare_star" && (fire || ice || ["fire", "ice"].includes(a.needsAspect))) say("needs", a.needsAspect, fire && ice ? "any" : fire ? "fire" : ice ? "ice" : "none");
      // Flare Star only asks for a full Astral Gauge, which you can only have in Astral Fire.
      const gives = (g) => a.effects.find((e) => e.gauge === g)?.amount ?? 0, count = (what) => +(new RegExp(`(?:Grants|and) (?:(\\d) (?:stacks of )?)?(?:an? )?${what}`).exec(text)?.slice(1)[0] ?? (new RegExp(`Grants (?:an? )?${what}`).test(text) ? 1 : 0));
      say("Astral Soul", gives("astral_soul"), count("Astral Soul")); say("Umbral Hearts", gives("umbral_hearts"), count("Umbral Heart"));
    }
    if (a.summon?.atMs) for (const x of a.summon.actions) { const own = actions.get(String(x.gameId)), t = plain(texts.get(String(x.gameId))); if (own && !a.summon.grows) { say(`${x.name} name`, x.name, own("Name")); say(`${x.name} potency`, x.potency, /potency of (\d+)/.exec(t)?.[1]); } }
    for (const c of a.costs) {
      if (c.gauge === "astral_soul") { say("Astral Soul cost", c.amount, /(\d|six) (?:stacks of )?Astral Soul|Astral Soul Cost: (\d)/i.exec(text)?.slice(1).find(Boolean)?.replace("six", "6") ?? c.amount); continue; }
      if (job.balance) break; // Checked above.
      if (c.gauge === "depictions") continue; // The game counts these another way.
      const type = row("PrimaryCostType"), value = +row("PrimaryCostValue");
      say(`${c.gauge} cost`, c.amount, c.gauge === "mp" ? (type === "3" ? value * 100 / (traits.some((t) => /^Halves MP cost for all spells/.test(t)) ? 2 : 1) : 0) : /(?:Cost|cost): ?(\d+)/.exec(text)?.[1] ?? value);
    }
    if (!a.costs.length && /(?:Gauge|Cartridge|Focus|Void Shroud) Cost: ?\d+/.test(text)) out.push(`${a.name}: the game gives it a cost, we have none`);
    if (a.countsHits) { say("potency per weaponskill", a.countsHits.potency, /increased by (\d+) for each/.exec(text)?.[1]); say("weaponskills counted", a.countsHits.max, /stacked up to (\d+)/.exec(text)?.[1]); say("time to count", a.countsHits.durationMs, durationOf("", true, text)); }
    if (a.summon?.grows) for (const x of a.summon.actions) {
      const t = plain(texts.get(String(x.gameId))), least = /potency of (\d+)/.exec(t)?.[1];
      say(`${x.name} potency`, x.potency, least); say(`${x.name} potency with 100`, (x.potency * 100) / a.costs[0].amount, /maximum of (\d+)/.exec(t)?.[1]);
    }
    for (const e of a.effects) if (e.type === "reduceCooldown" && /Reduces the recast time of both/.test(text)) say(`time off ${e.action}`, e.ms, +/ by (\d+)s/.exec(text)?.[1] * 1000);
    const steps = a.potencyByStacks?.potencies ?? (Array.isArray(a.growsWithCost) ? a.growsWithCost : null);
    if (steps) say("potency by stacks", steps.join(), [...text.matchAll(/^\d (?:Coda|Repertoire Stacks?): (\d+)/gm)].map((m) => m[1]).join());
    if (a.growsWithCost === true) say("highest potency", (a.potency.base * 100) / a.costs[0].amount, /Potency increases up to (\d+)/.exec(text)?.[1]);
    if (a.hitsWith) say("hits with Barrage", a.hitsWith.hits, { two: 2, three: 3, four: 4 }[new RegExp(`${a.name} will strike the selected target (\\w+) times`).exec(plain(texts.get(String(job.actions.find((x) => x.id === a.hitsWith.status).gameId))))?.[1]]);
    for (const e of a.effects) if (e.chance) {
      const c = job.chances.find((x) => x.id === e.chance), what = e.type === "grantStatus" ? e.status.replaceAll("_", " ") : "a fourfold feather";
      say(`chance of ${what}`, c.percent, [...text.matchAll(/(\d+)% chance (?:of (?:granting|becoming)|to grant) ([^\n/]+)/g)].find((m) => same(m[2]).startsWith(same(what)))?.[1]);
    } else if (job.songs?.each[e.status]) {
      const song = job.songs.each[e.status];
      say("chance of Repertoire", job.chances.find((x) => x.id === job.songs.chance).percent, /(\d+)% chance to grant Repertoire/.exec(text)?.[1]);
      if (song.max) say("Repertoire stacks", song.max, /stacked up to (\d+) times/.exec(text)?.[1]);
      if (song.haste) say("speed from Repertoire", song.haste, /auto-attack delay by (\d+)%/.exec(text)?.[1]);
      if (song.cuts) say("time off", song.cuts.ms, +/by ([\d.]+)s/.exec(text)?.[1] * 1000);
      say("Soul Voice from Repertoire", job.songs.voice?.amount, traits.map((t) => /Soul Voice Gauge by (\d+) each time Repertoire/.exec(t)?.[1]).find(Boolean));
      const own = job.statuses.find((x) => x.id === e.status);
      if (own.directRate) say("direct hit rate", Math.round(own.directRate * 100), /direct hit rate by (\d+)%/.exec(text)?.[1]);
    }
    for (const e of a.effects) { const own = e.type === "grantStatus" && job.statuses.find((x) => x.id === e.status); if (own?.multiplierByStacks) say("strength by Coda", own.multiplierByStacks.map((m) => Math.round((m - 1) * 100)).join(), [...text.matchAll(/^\d Coda: (\d+)%/gm)].map((m) => m[1]).join()); if (own?.directRate && !job.songs?.each[e.status]) say(`${e.status} direct hit rate`, Math.round(own.directRate * 100), /direct hit rate[^.%]*? by (\d+)%/.exec(text)?.[1]); }
    if (a.hits) say("hits", a.hits, { twofold: 2, threefold: 3, fourfold: 4 }[/Delivers a (\w+fold) attack/.exec(text)?.[1]] ?? 1);
    if (row("PrimaryCostType") === "10" && statuses && !a.ninjutsu) {
      const need = statuses.get(row("PrimaryCostValue"));
      if (need && !a.requires.some((r) => same(job.statuses.find((x) => x.id === r.status)?.gameName ?? r.status).startsWith(same(need("Name"))))) out.push(`${a.name}: the game needs ${need("Name")}, we need ${a.requires.map((r) => r.status).join(" and ") || "nothing"}`);
    }
    for (const e of a.effects) {
      if (e.type === "grantStatus") {
        const def = job.statuses.find((x) => x.id === e.status), name = def?.gameName ?? e.status.replaceAll("_", " "), own = e.status === a.id || (def?.debuff && !!a.ticks);
        const extends_ = /Extends [^.]*? by (\d+)s to a maximum of (\d+)s/.exec(text);
        // Some buffs only show in the trait that adds them.
        const lasts = e.onlyExtends ? extends_ && +extends_[1] * 1000 : durationOf(name, own, text) ?? traits.map((t) => (same(t).includes(same(name)) ? durationOf(name, false, t) : null)).find((x) => x !== null) ?? null;
        if (e.durationMs === undefined) { /* until used */ } else if (lasts === null) unknown.push(`${a.name}: how long ${name} lasts (${e.durationMs / 1000}s here)`);
        else say(`${name} duration`, e.durationMs, lasts);
        if (extends_ && e.extendToMaxMs) say(`${name} limit`, e.extendToMaxMs, +extends_[2] * 1000);
        for (const [k, find] of Object.entries(PERCENT)) if (def?.[k] && !e.onlyExtends) { const p = find.exec(text)?.[1]; if (p) say(`${name} strength`, Math.round((k === "critRate" ? def[k] : def[k] - 1) * 100), p); else unknown.push(`${a.name}: how strong ${name} is`); }
        const stacks = /Grants (\d+) stacks of ([A-Z][\w' ]+)/.exec(text);
        if (stacks && same(stacks[2]).startsWith(same(name))) say(`${name} stacks`, e.stacks ?? 1, stacks[1]);
      }
      if (e.type === "changeGauge") {
        if (job.balance) continue; // Checked above.
        if (["demi", "astral_soul", "umbral_hearts"].includes(e.gauge)) continue; // Checked above, or only counts which summon is next.
        if (e.gauge === "aetherflow") { say("Aetherflow", e.amount, /Aetherflow (I+)/.exec(text)?.[1].length); continue; }
        if (e.gauge === "mp" && /Fully restores MP/.test(text)) { say("MP", e.amount, 10_000); continue; }
        if (e.gauge === "paint") { say("White Paint", e.amount, /Grants White Paint/.test(text) ? 1 : 0); continue; }
        if (e.gauge === "depictions") { say("depictions", e.amount, /Adds Depiction of/.test(text) ? 1 : 0); continue; }
        const label = { focus: "Firstminds' Focus", offerings: "Serpent Offerings Gauge" }[e.gauge] ?? `${e.gauge} Gauge`;
        const said = new RegExp(`${label} by (\\d+)`, "i").exec(text)?.[1] ?? (e.gauge === "cartridges" ? /adding (\d+) Cartridges/.exec(text)?.[1] ?? (/Adds a Cartridge/.test(text) ? 1 : undefined) : e.gauge === "void_shroud" && /Grants Void Shroud/.test(text) ? 1 : undefined);
        if (e.chance) continue;
        // Dancer's Esprit is in two traits: 5, then 10 for the ones the second trait names.
        const esprit = e.gauge === "esprit" && !said && [...traits].reverse().map((t) => new RegExp(`Increases Esprit Gauge by (\\d+) upon successfully landing (?:[^.]*(?:, |or ))?${a.name}[,.]`).exec(t)?.[1]).filter(Boolean).map(Number);
        if (esprit?.length) { say("esprit gained", e.amount, Math.max(...esprit)); continue; }
        if (!said && e.amount === 1 && new RegExp(`Grants (?:a stack of )?${e.gauge}\\b`, "i").test(text)) continue;
        if (said) say(`${e.gauge} gained`, e.amount, said); else unknown.push(`${a.name}: how much ${e.gauge === "mp" ? "MP" : e.gauge.replaceAll("_", " ")} it gives (${e.amount.toLocaleString("en")} here)`);
      }
    }
    for (const m of text.matchAll(/Increases (\w+) Gauge by (\d+)\b(?! if)/g)) if (!a.effects.some((e) => e.type === "changeGauge" && e.gauge === m[1].toLowerCase())) out.push(`${a.name}: the game gives ${m[2]} ${m[1]}, we have none`);
    if (a.ticks && a.potency) say("damage over time", a.ticks.potency, /(?:Damage over time|damage over time|Poison)\s+Potency: ?(\d+)/.exec(text)?.[1] ?? /windstorm[^\n]*\n\s*Potency: ?(\d+)/.exec(text)?.[1]);
  }
  const raised = Math.max(0, ...traits.map((t) => +(/^Increases (?:base )?action damage(?: and [\w ]+?)? by (\d+)%/.exec(t)?.[1] ?? 0)));
  if (Math.round(((job.stats.traitMultiplier ?? 1) - 1) * 100) !== raised) out.push(`Damage from traits is +${Math.round(((job.stats.traitMultiplier ?? 1) - 1) * 100)}%, the game says +${raised}%`);
  const quick = Math.max(0, ...traits.map((t) => +(/^Reduces weaponskill cast time and recast time, spell cast time and recast time, and auto-attack delay by (\d+)%/.exec(t)?.[1] ?? 0)));
  if ((job.haste ?? 0) !== quick) out.push(`Speed from traits is ${job.haste ?? 0}%, the game says ${quick}%`);
  if (job.aspects) {
    const most = Math.max(...traits.map((t) => +(/Enochian's magic damage increase to (\d+)%/.exec(t)?.[1] ?? 0)));
    for (const id of [job.aspects.fire, job.aspects.ice]) { const own = Math.round((job.statuses.find((x) => x.id === id).damageMultiplier - 1) * 100); if (own !== most) out.push(`${id}: +${own}% damage, the game says +${most}%`); }
  }
  for (const list of groups.values()) if (new Set(list.map((a) => a.recastGroup ?? a.id)).size > 1) out.push(`${list.map((a) => a.name).join(", ")}: the game gives them one shared cooldown`);
  return out;
}

/** Names, casts, range and tanks' mitigation of one job's limit breaks. The lock after the cast isn't in the game's tables, and tank durations are the wiki's on purpose. */
export function checkLimitBreaks(job, data, actions, texts) {
  const role = Object.values(data.roles).find((r) => r.jobs.includes(job)), out = [];
  if (!role) return [`${job} has no limit break`];
  for (const l of role.levels) {
    const { gameId, name } = l.gameId ? l : data.third[job], row = actions.get(String(gameId)), text = plain(texts.get(String(gameId)));
    if (!row) { out.push(`${name}: the game has no action ${gameId}`); continue; }
    const say = (what, ours, game) => { if (String(ours) !== String(game)) out.push(`${name}: ${what} is ${ours}, the game says ${game}`); };
    say("name", squash(name), squash(row("Name"))); say("icon", data.iconId, row("Icon")); say("cast", l.castMs, +row("Cast100ms") * 100); say("range", role.rangeYalms ?? 0, row("Range"));
    if (l.radiusYalms) say("radius", l.radiusYalms, row("EffectRange"));
    // Only the first of the four level 3s has a text in the table.
    if (l.mitigation && text) { say("mitigation", l.mitigation, /by (\d+)%/.exec(text)?.[1]); }
  }
  return out;
}

/** Compares data/party-buffs.json with the game's text at every level. Dances show their own time and strength per step, so those two aren't compared. */
export async function checkPartyBuffs(levels = [100, 90, 80, 70]) {
  const { buffs } = JSON.parse(await readFile(join(root, "data", "party-buffs.json"), "utf8")), out = [];
  const actions = new Map((await table("Action")).map((r) => [r("#"), r])), texts = new Map((await table("ActionTransient")).map((r) => [r("#"), r("Description")])), states = await table("Status");
  for (const b of buffs) {
    if (!states.some((r) => r("Name").toLowerCase() === b.name.toLowerCase() && +r("Icon") === b.buffIconId)) out.push(`${b.name}: no buff with that name has icon ${b.buffIconId}`);
    const a = actions.get(String(b.action)), say = (what, mine, game) => { if (String(mine) !== String(game)) out.push(`${b.name}: ${what} is ${mine}, the game says ${game}`); };
    const dance = / Finish$/.test(b.name), pc = (n) => Math.round(n * 100);
    say("name", b.name.toLowerCase(), a("Name").toLowerCase().replace(/^(double|quadruple) /, ""));
    say("icon", b.iconId, a("Icon")); say("level", b.level, a("ClassJobLevel"));
    if (!dance && b.cooldownMs !== 55000) say("cooldown", b.cooldownMs / 100, a("Recast100ms"));
    for (const level of levels.filter((l) => l >= b.level)) {
      const text = plain((level < 100 ? await levelTexts(b.job, level, []) : texts).get(String(b.action))), at = `at level ${level}`;
      if (dance) { const most = [...text.matchAll(/Steps?: (\d+)%/g)].map((m) => +m[1]); say(`strength ${at}`, pc(b.damage), most.at(-1)); say(`duration ${at}`, b.durationMs / 1000, /Duration: ?(\d+)s/.exec(text)?.[1]); continue; }
      say(`duration ${at}`, b.durationMs / 1000, /Duration: ?(\d+)s/.exec(text)?.[1]);
      const said = [...text.split("Duration")[0].matchAll(/(\d+)%/g)].map((m) => +m[1]), mine = b.strengths ? [] : [b.damage, b.critRate, b.directRate, b.damageOther].filter(Boolean).map(pc);
      for (const n of mine) if (!said.includes(n)) out.push(`${b.name} ${at}: ${n}% isn't in the game's text (${said.join(", ")})`);
      if (b.strengths) say(`strengths ${at}`, b.strengths.map((s) => pc(s.damage)).join(), [...text.matchAll(/^\d Coda: (\d+)%/gm)].map((m) => m[1]).reverse().join());
    }
  }
  return { count: buffs.length, problems: out };
}

export async function checkAll({ only, levels = [100, 90, 80, 70] } = {}) {
  const actions = new Map((await table("Action")).map((r) => [r("#"), r])), texts = new Map((await table("ActionTransient")).map((r) => [r("#"), r("Description")]));
  const statuses = new Map((await table("Status")).map((r) => [r("#"), r])), classes = new Map((await table("ClassJobCategory")).map((r) => [r("#"), r])), traitTexts = new Map((await table("TraitTransient")).map((r) => [r("#"), r("Description")]));
  const procs = new Map((await table("ActionProcStatus")).map((r) => [r("#"), r("Status")])), traitRows = await table("Trait"), folder = join(root, "data", "jobs"), changes = join(root, "data", "levels");
  const out = [], limitBreaks = JSON.parse(await readFile(join(root, "data", "limit-breaks.json"), "utf8"));
  const server = await createServer({ root, server: { middlewareMode: true, watch: null }, appType: "custom", logLevel: "error", optimizeDeps: { noDiscovery: true } });
  try {
    const { atLevel } = await server.ssrLoadModule("/src/levels.ts"), ready = new Set(await readdir(changes));
    for (const f of (await readdir(folder)).filter((x) => x.endsWith(".json"))) {
      const top = JSON.parse(await readFile(join(folder, f), "utf8")), file = f.replace(".reborn", "");
      if (only && top.job !== only) continue;
      const lower = ready.has(file) ? JSON.parse(await readFile(join(changes, file), "utf8")) : { levels: {} };
      for (const level of levels) {
        if (level < 100 && !lower.levels[level]) continue;
        const job = level < 100 ? atLevel(top, lower, level) : top, unknown = [], off = [];
        const traits = traitRows.filter((r) => +r("Level") > 0 && +r("Level") <= level && classes.get(r("ClassJobCategory"))?.(job.job) === "True").map((r) => plain(traitTexts.get(r("#"))));
        const problems = check(job, actions, level < 100 ? await levelTexts(job.job, level, off) : texts, { traits, statuses, unknown, procs });
        out.push({ job: job.job, level, count: job.actions.length, problems: [...off, ...problems, ...(level === 100 ? checkLimitBreaks(job.job, limitBreaks, actions, texts) : [])], unknown });
      }
    }
  } finally { await server.close(); }
  return out;
}
if (process.argv[1]?.endsWith("check-jobs.mjs")) {
  const [only, level] = process.argv.slice(2);
  for (const { job, level: at, count, problems, unknown } of await checkAll({ only, ...(level ? { levels: [+level] } : {}) })) {
    console.log(problems.length ? `${job} at level ${at}:\n  ${problems.join("\n  ")}` : `${job} at level ${at}: all ${count} skills match the game's data`);
    if (unknown.length && at === 100) console.log(`  The game doesn't say:\n    ${unknown.join("\n    ")}`);
  }
  if (!only) { const { count, problems } = await checkPartyBuffs(); console.log(problems.length ? `Party buffs:\n  ${problems.join("\n  ")}` : `All ${count} party buffs match the game's data at every level`); }
}
