// Compares data/jobs with the game's own tables: IDs, icons, levels, recasts, charges, combos, range,
// and what each skill's description says about potency, buffs, durations and gauges. Prints every
// difference, and what the game doesn't say, so it's clear what still rests on another source.
//   npm run check-jobs
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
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
  // Game text says 6s and 30s. Ours are when Plentiful Harvest is ready and until when it can be used. See docs/to-verify.md.
  // Phantom Kamaitachi: the table has no area, but the text says all enemies within 5 yalms.
  "25774": ["radius"],
  // Riddle of Fire: the game says 20s. Both simulators measured about 20.7s.
  "7395": ["riddle of fire duration"],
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

/** traits: descriptions of the job's traits. unknown: filled with what the game's text doesn't give. */
export function check(job, actions, texts, { traits = [], statuses, unknown = [] } = {}) {
  const out = [], groups = new Map();
  for (const a of job.actions) {
    if (!a.gameId) continue;
    const row = actions.get(String(a.gameId)), text = plain(texts.get(String(a.gameId)));
    if (!row) { out.push(`${a.name}: the game has no action ${a.gameId}`); continue; }
    const say = (what, ours, game) => { if (String(ours) !== String(game) && !EXPECTED[a.gameId]?.includes(what)) out.push(`${a.name}: ${what} is ${ours}, the game says ${game}`); };
    say("name", a.name, row("Name").replace(/^the /, "The "));
    say("icon", a.iconId, row("Icon"));
    const recast = +row("Recast100ms") * 100;
    say("recast", a.ninjutsu ? a.recastMs : a.cooldownMs ?? a.recastMs, recast);
    if (a.ninjutsu) {
      const [first] = /Mudra Combination: ?([^\n]+)/.exec(text)?.[1].split(" or ") ?? [], mudra = /Any one/.test(first) ? ["any"] : first.trim().split("→");
      say("mudra", a.ninjutsu.steps, mudra.length);
      say("last mudra", a.ninjutsu.last ?? "any", mudra.at(-1).toLowerCase());
      say("Kassatsu only", a.requires.some((r) => r.status === job.ninjutsu.free), /only be executed while under the effect of Kassatsu/.test(text));
    }
    // The table has the cast time before the trait that shortens it.
    const quicker = a.uses?.count && traits.map((t) => /Reduces Iaijutsu cast time to ([\d.]+) seconds/.exec(t)?.[1]).find(Boolean);
    say("cast", a.castMs, quicker ? quicker * 1000 : +row("Cast100ms") * 100);
    // Charges added by a trait only show in the text.
    if (!a.ninjutsu) say("charges", a.charges, /Maximum Charges: (\d)/.exec(text)?.[1] ?? Math.max(1, +row("MaxCharges")));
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
    } else if (words.length && !a.ticks && !/every time you suffer/.test(text)) out.push(`${a.name}: the game gives it a potency of ${words[0]}, we have none`);
    for (const v of a.variants ?? []) if (a.ninjutsu) {
      // Kassatsu's own text has the bonus.
      const more = +/damage for the next ninjutsu action by (\d+)%/.exec(plain(texts.get(String(job.actions.find((x) => x.id === v.status).gameId))))?.[1];
      say(`potency with ${v.status}`, v.tick ?? v.potency, Math.round(((a.ticks ?? { potency: a.potency?.base }).potency * (100 + more)) / 100));
    } else say(`potency with ${v.status}`, v.potency, v.potency === a.potency?.base ? v.potency : (a.positional && /(?:Flank|Rear) Enhanced Potency: ?(\d+)/.exec(text)?.[1]) || named(v.status, text, a.potency?.base));
    say("level", a.learnedAt, row("ClassJobLevel"));
    say("range", a.rangeYalms, row("Range") === "-1" ? 3 : row("Range"));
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
    if (a.sureCrit) say("critical hit", true, /Delivers a critical hit/.test(text)); else if (/Delivers a critical hit/.test(text) && !a.sureHit) out.push(`${a.name}: the game makes it a sure critical hit`);
    for (const c of a.costs) {
      const type = row("PrimaryCostType"), value = +row("PrimaryCostValue");
      say(`${c.gauge} cost`, c.amount, c.gauge === "mp" ? (type === "3" ? value * 100 / (traits.some((t) => /^Halves MP cost for all spells/.test(t)) ? 2 : 1) : 0) : /(?:Cost|cost): ?(\d+)/.exec(text)?.[1] ?? value);
    }
    if (!a.costs.length && /(?:Gauge|Cartridge|Focus|Void Shroud) Cost: ?\d+/.test(text)) out.push(`${a.name}: the game gives it a cost, we have none`);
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
        const label = { focus: "Firstminds' Focus", offerings: "Serpent Offerings Gauge" }[e.gauge] ?? `${e.gauge} Gauge`;
        const said = new RegExp(`${label} by (\\d+)`, "i").exec(text)?.[1] ?? (e.gauge === "cartridges" ? /adding (\d+) Cartridges/.exec(text)?.[1] ?? (/Adds a Cartridge/.test(text) ? 1 : undefined) : e.gauge === "void_shroud" && /Grants Void Shroud/.test(text) ? 1 : undefined);
        if (!said && e.amount === 1 && new RegExp(`Grants (?:a stack of )?${e.gauge}\\b`, "i").test(text)) continue;
        if (said) say(`${e.gauge} gained`, e.amount, said); else unknown.push(`${a.name}: how much ${e.gauge === "mp" ? "MP" : e.gauge.replaceAll("_", " ")} it gives (${e.amount.toLocaleString("en")} here)`);
      }
    }
    for (const m of text.matchAll(/Increases (\w+) Gauge by (\d+)\b(?! if)/g)) if (!a.effects.some((e) => e.type === "changeGauge" && e.gauge === m[1].toLowerCase())) out.push(`${a.name}: the game gives ${m[2]} ${m[1]}, we have none`);
    if (a.ticks && a.potency) say("damage over time", a.ticks.potency, /Damage over time\s+Potency: ?(\d+)/.exec(text)?.[1]);
  }
  for (const list of groups.values()) if (new Set(list.map((a) => a.recastGroup ?? a.id)).size > 1) out.push(`${list.map((a) => a.name).join(", ")}: the game gives them one shared cooldown`);
  return out;
}

export async function checkAll() {
  const actions = new Map((await table("Action")).map((r) => [r("#"), r])), texts = new Map((await table("ActionTransient")).map((r) => [r("#"), r("Description")]));
  const statuses = new Map((await table("Status")).map((r) => [r("#"), r])), classes = new Map((await table("ClassJobCategory")).map((r) => [r("#"), r])), traitTexts = new Map((await table("TraitTransient")).map((r) => [r("#"), r("Description")]));
  const traitRows = await table("Trait"), folder = join(root, "data", "jobs");
  const out = [];
  for (const f of (await readdir(folder)).filter((x) => x.endsWith(".json"))) {
    const job = JSON.parse(await readFile(join(folder, f), "utf8"));
    const traits = traitRows.filter((r) => +r("Level") > 0 && classes.get(r("ClassJobCategory"))?.(job.job) === "True").map((r) => plain(traitTexts.get(r("#")))), unknown = [];
    out.push({ job: job.job, count: job.actions.length, problems: check(job, actions, texts, { traits, statuses, unknown }), unknown });
  }
  return out;
}
if (process.argv[1]?.endsWith("check-jobs.mjs")) {
  for (const { job, count, problems, unknown } of await checkAll()) {
    console.log(problems.length ? `${job}:\n  ${problems.join("\n  ")}` : `${job}: all ${count} skills match the game's data`);
    if (unknown.length) console.log(`  The game doesn't say:\n    ${unknown.join("\n    ")}`);
  }
}
