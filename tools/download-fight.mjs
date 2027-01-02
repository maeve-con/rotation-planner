// Downloads one fight from the official FF Logs API (v2). Shared by the app and by
// tools/fetch-fight.mjs. It never sees the key: whoever calls it passes `query`,
// which sends one request and returns FF Logs' reply.
import { convertFight, LOCK_NAME, measureDelays } from "./convert-fight.mjs";
import { isPartyBuff, partyUses } from "./party-uses.mjs";
import LB from "../data/limit-breaks.json" with { type: "json" };

/** Every job's limit breaks, healers' too. */
const LIMIT_BREAKS = new Set([LB.roles, LB.third].flatMap((x) => Object.values(x)).flatMap((x) => x.levels ?? [x]).map((x) => x.gameId).concat(LB.level1, LB.healers).filter(Boolean));
/** A limit break's damage shows up within this long of its cast. */
const LB_LANDS_MS = 8000;
const MAX_REQUESTS = 60; // safety stop, so a bug can't use up the hourly limit

/** Takes only the report code and fight number out of a link. The link itself is never opened. No number = the whole report. */
export function parseReport(link) {
  const code = /^\s*(?:https?:\/\/)?(?:[a-z]+\.)?fflogs\.com\/reports\/([A-Za-z0-9]{10,40})(?![A-Za-z0-9])/.exec(link)?.[1];
  if (!code) throw new Error("That isn't a link to an FF Logs report");
  const fightId = Number(/[?#&]fight=(\d{1,5})(?!\d)/.exec(link)?.[1]);
  return { code, fightId: fightId || null };
}
export function parseLink(link) {
  const { code, fightId } = parseReport(link);
  if (!fightId) throw new Error("Open one fight in the report first, so the link has a number such as fight=8");
  return { code, fightId };
}
export const fightLink = (code, id) => `https://www.fflogs.com/reports/${code}?fight=${id}`;

/** Every fight in a report, without player names: what it was, how long, and which jobs were there. */
export async function listFights({ link, query }) {
  const { code } = parseReport(link);
  const body = await query(
    `query($code:String!){reportData{report(code:$code){
      fights{id name kill encounterID startTime endTime friendlyPlayers}
      masterData{actors(type:"Player"){id subType}}
    }}}`, { code });
  if (body?.errors) throw new Error(`FF Logs: ${body.errors.map((e) => e.message).join("; ")}`);
  const report = body?.data?.reportData?.report;
  if (!report) throw new Error("FF Logs can't find that report, or it's private");
  const jobs = new Map(report.masterData.actors.map((a) => [a.id, a.subType]));
  return { code, fights: report.fights.map((f) => ({
    id: f.id, name: f.name, boss: f.encounterID > 0, kill: !!f.kill, durationMs: Math.round(f.endTime - f.startTime),
    jobs: (f.friendlyPlayers ?? []).map((id) => jobs.get(id)).filter((j) => j && j !== "Unknown" && j !== "LimitBreak").sort(),
  })) };
}

/** Every boss pull in a report, for working out kill times: how long, how far, and when each phase began. One request, no player names. */
export async function listPulls({ link, query }) {
  const { code } = parseReport(link);
  const body = await query(
    `query($code:String!){reportData{report(code:$code){
      phases{encounterID phases{id name}}
      fights{id name kill encounterID startTime endTime bossPercentage phaseTransitions{id startTime}}
    }}}`, { code });
  if (body?.errors) throw new Error(`FF Logs: ${body.errors.map((e) => e.message).join("; ")}`);
  const report = body?.data?.reportData?.report;
  if (!report) throw new Error("FF Logs can't find that report, or it's private");
  const names = new Map((report.phases ?? []).map((e) => [e.encounterID, new Map(e.phases.map((p) => [p.id, p.name]))]));
  return report.fights.filter((f) => f.encounterID > 0).map((f) => ({
    fight: f.name, key: `${code}#${f.id}`, kill: !!f.kill, durationMs: Math.round(f.endTime - f.startTime), bossPercent: Number.isFinite(f.bossPercentage) ? f.bossPercentage : null,
    phases: (f.phaseTransitions ?? []).map((p) => ({ name: names.get(f.encounterID)?.get(p.id) ?? `Phase ${p.id}`, startMs: Math.round(p.startTime - f.startTime) })).sort((a, b) => a.startMs - b.startMs),
  }));
}

/**
 * @param {{ link: string, job: string, jobs?: string[] | null, query: (q: string, variables: object) => Promise<any>, onProgress?: (label: string, events?: number) => void }} options
 */
export async function downloadFight({ link, job, jobs = null, query, onProgress = () => {} }) {
  const { code, fightId } = parseLink(link);
  let requests = 0, most = MAX_REQUESTS;
  const ask = async (q, variables) => {
    if (++requests > most) throw new Error(`Stopped after ${most} requests`);
    const body = await query(q, variables);
    if (body?.errors) throw new Error(`FF Logs: ${body.errors.map((e) => e.message).join("; ")}`);
    return body?.data?.reportData?.report;
  };

  onProgress("Reading the report");
  const info = await ask(
    `query($code:String!,$ids:[Int]){reportData{report(code:$code){
      phases{encounterID phases{id name}}
      fights(fightIDs:$ids){id name kill encounterID startTime endTime friendlyPlayers phaseTransitions{id startTime}}
      masterData{actors{id name type subType petOwner} abilities{gameID name}}
    }}}`, { code, ids: [fightId] });
  const fight = info?.fights?.[0];
  if (!fight) throw new Error(`Fight ${fightId} isn't in that report, or the report is private`);
  const { actors, abilities } = info.masterData;
  const there = actors.filter((a) => a.type === "Player" && fight.friendlyPlayers.includes(a.id));
  // Alone on a striking dummy there's only one job it can be, whatever is picked in the app.
  const players = there.length === 1 ? there : there.filter((a) => a.subType === job);
  const petsOf = (id) => actors.filter((a) => id !== null && a.type === "Pet" && a.petOwner === id).map((a) => a.id);
  // The fight itself doesn't need your job, only the timing report does. Without it, anyone's one-boss debuffs will do.
  const me = players[0]?.id ?? null;
  const anyone = me ?? fight.friendlyPlayers[0] ?? null;

  /** `more`: asks for more about each event, such as the player's MP. */
  const events = async (label, args, more = "") => {
    const all = [];
    let from = fight.startTime;
    while (from) {
      onProgress(label, all.length);
      const page = (await ask(
        `query($code:String!,$ids:[Int],$from:Float!,$to:Float!){reportData{report(code:$code){
          events(fightIDs:$ids,startTime:$from,endTime:$to,limit:10000,${args}${more}){data nextPageTimestamp}}}}`,
        { code, ids: [fightId], from, to: fight.endTime })).events;
      all.push(...page.data);
      from = page.nextPageTimestamp;
    }
    onProgress(label, all.length);
    return all;
  };
  const partyDamage = await events("Damage", "dataType:DamageDone,hostilityType:Friendlies");
  // Who gets a timing report: you, or one of each job in the list that did any damage.
  const hit = (a) => partyDamage.some((e) => e.sourceID === a.id || petsOf(a.id).includes(e.sourceID));
  const measured = jobs ? jobs.flatMap((j) => there.filter((a) => a.subType === j && hit(a)).slice(0, 1)) : players.slice(0, 1);
  most += 15 * measured.length;
  const enemyCasts = await events("Boss casts", "dataType:Casts,hostilityType:Enemies");
  // FF Logs files each event under one side or the other, so ask for both. Repeats do no harm.
  const bothSides = async (label, args) => [
    ...(await events(`${label} (party)`, `dataType:All,hostilityType:Friendlies,${args}`)),
    ...(await events(`${label} (enemies)`, `dataType:All,hostilityType:Enemies,${args}`)),
  ];
  const targetability = await bothSides("Targetability", `filterExpression:"type='targetabilityupdate'"`);
  // Debuffs that tie you to one boss, such as Epic Hero. They decide when cleaving works.
  const lockIds = abilities.filter((a) => LOCK_NAME.test(a.name)).map((a) => Number(a.gameID)).filter(Number.isInteger);
  const lockEvents = lockIds.length ? await bothSides("One-boss debuffs", `filterExpression:"ability.id in (${lockIds.join(",")})"`) : [];

  // Limit breaks. The cast is filed under who pressed it, and the damage under the party.
  const lbIds = abilities.map((a) => Number(a.gameID)).filter((id) => LIMIT_BREAKS.has(id));
  const lbEvents = lbIds.length ? await events("Limit breaks", `dataType:Casts,hostilityType:Friendlies,filterExpression:"ability.id in (${lbIds.join(",")})"`) : [];
  const limitBreaks = lbEvents.filter((e) => e.type === "cast" && there.some((a) => a.id === e.sourceID)).map((e) => {
    const began = lbEvents.findLast((x) => x.type === "begincast" && x.sourceID === e.sourceID && x.abilityGameID === e.abilityGameID && x.timestamp <= e.timestamp && e.timestamp - x.timestamp < 6000);
    const hits = partyDamage.filter((x) => x.type === "damage" && x.abilityGameID === e.abilityGameID && x.timestamp >= e.timestamp - 50 && x.timestamp < e.timestamp + LB_LANDS_MS);
    return { by: e.sourceID, gameId: e.abilityGameID, began: began?.timestamp ?? e.timestamp, cast: e.timestamp, landed: hits[0]?.timestamp ?? null, amount: hits.length ? hits.reduce((n, x) => n + (x.amount ?? 0) + (x.absorbed ?? 0), 0) : null };
  });

  const names = new Map(abilities.map((a) => [a.gameID, a.name]));
  const abilityName = (x) => names.get(x) ?? `Unknown ${x}`;
  const phaseNames = new Map((info.phases ?? []).find((p) => p.encounterID === fight.encounterID)?.phases.map((p) => [p.id, p.name]) ?? []);
  const converted = convertFight({ code, fight, actors, abilities, phaseNames, partyDamage, enemyCasts, targetability, lockEvents, playerId: anyone });
  converted.fight.logLink = fightLink(code, fightId);
  const at = (e) => Math.round(e.timestamp - fight.startTime), enemyIds = new Set(actors.filter((a) => a.type === "NPC" || a.type === "Boss").map((a) => a.id));
  if (limitBreaks.length) converted.fight.limitBreaks = limitBreaks.map((x) => ({ name: abilityName(x.gameId).slice(0, 120), job: there.find((a) => a.id === x.by)?.subType ?? null, startMs: Math.max(0, Math.round(x.began - fight.startTime)), endMs: Math.max(0, Math.round(x.cast - fight.startTime)), amount: x.amount })).slice(0, 50);
  // What the rest of the party put on each player. Without it, the import still works.
  const partyIds = abilities.filter((a) => Number(a.gameID) >= 1_000_000 && isPartyBuff(a.name ?? "")).map((a) => Number(a.gameID)).filter(Number.isInteger);
  let partyMissing = false;
  const partyEvents = partyIds.length && measured.length ? await events("Party buffs", `dataType:Buffs,hostilityType:Friendlies,filterExpression:"ability.id in (${partyIds.join(",")})"`).catch(() => { partyMissing = true; return []; }) : [];
  // Only for the timing reports, so a problem with the buffs never stops an import.
  const unlanded = [];
  let debuffs = null, buffsMissing = false;
  const measure = async (player) => {
    const me = player?.id ?? null, who = player ? player.subType.replace(/([a-z])([A-Z])/g, "$1 $2") : "";
    const pets = petsOf(me), mine = partyDamage.filter((e) => e.sourceID === me || pets.includes(e.sourceID));
    let buffs = [];
    if (me !== null) try {
      debuffs ??= await events("Debuffs", "dataType:Debuffs,hostilityType:Enemies");
      buffs = [...(await events(`${who}'s buffs`, `dataType:Buffs,hostilityType:Friendlies,sourceID:${Number(me)}`)), ...debuffs]
        .filter((e) => e.sourceID === me && /^(apply|refresh|remove)(de)?buff(stack)?$/.test(e.type));
    } catch { buffsMissing = true; }
    // Debuffs on the boss count for everyone. What you put up yourself is a skill of yours.
    const partyBuffs = me === null || partyMissing || buffsMissing ? null : partyUses([...partyEvents.filter((e) => e.targetID === me), ...(debuffs ?? []).filter((e) => partyIds.includes(Number(e.abilityGameID)))]
      .filter((e) => e.sourceID !== me).map((e) => ({ t: at(e), type: e.type, name: abilityName(e.abilityGameID) })));
    const castArgs = [`${who}'s casts`, `dataType:Casts,hostilityType:Friendlies,sourceID:${Number(me)}`];
    // MP is only for checking how much a skill gives back, so a log without it still works.
    const myCasts = me === null ? [] : await events(...castArgs, ",includeResources:true").catch(() => events(...castArgs));
    // A dummy or enemy with no HP left: the press is in the log, but not when it landed, unless the skill also puts something on it.
    const pressed = mine.filter((e) => e.sourceID === me && !e.tick && e.type === "calculateddamage").length, delays = measureDelays(mine.filter((e) => e.sourceID === me), abilityName);
    const landed = delays.reduce((n, d) => n + d.samples, 0);
    if (pressed >= 5 && landed < pressed / 2) unlanded.push(`${who}: only ${landed} of ${pressed} hits have a landing time. The enemy was probably out of HP, so this can't measure much.`);
    return {
      note: "No player names. Times are ms from the pull.",
      job: player?.subType ?? null, targetWindowsFrom: converted.targetSources,
      hitsPressed: pressed, hitsLanded: landed, damageDelays: delays,
      petDamageDelays: measureDelays(mine.filter((e) => pets.includes(e.sourceID)), abilityName),
      damageTotal: mine.filter((e) => e.type === "damage").reduce((n, e) => n + (e.amount ?? 0) + (e.absorbed ?? 0), 0),
      durationMs: converted.fight.durationMs,
      casts: myCasts.filter((e) => e.type === "cast").map((e) => ({ t: at(e), gameId: e.abilityGameID, name: abilityName(e.abilityGameID), ...(Number.isFinite(e.sourceResources?.mp) ? { mp: e.sourceResources.mp } : {}) })),
      castStarts: myCasts.filter((e) => e.type === "begincast").map((e) => ({ t: at(e), name: abilityName(e.abilityGameID) })),
      /** When each hit lands and for how much, to check ticks, pets and the damage formulas. */
      hits: mine.filter((e) => e.type === "damage").map((e) => ({
        t: at(e), name: abilityName(e.abilityGameID), amount: (e.amount ?? 0) + (e.absorbed ?? 0),
        ...(e.overkill ? { overkill: e.overkill } : {}), ...(e.sourceID === me ? {} : { pet: true }), ...(e.tick ? { tick: true } : {}), ...(e.hitType === 2 ? { crit: true } : {}), ...(e.directHit ? { direct: true } : {}), ...(e.multiplier === undefined ? {} : { multiplier: e.multiplier }),
      })),
      buffs: buffs.map((e) => ({ t: at(e), type: e.type, name: abilityName(e.abilityGameID), on: e.targetID === me ? "you" : enemyIds.has(e.targetID) ? "enemy" : "someone else", ...(e.stack === undefined ? {} : { stacks: e.stack }) })).sort((a, b) => a.t - b.t),
      limitBreaks: limitBreaks.filter((x) => x.by === me && x.landed !== null).map((x) => ({ t: Math.round(x.cast - fight.startTime), gameId: x.gameId, amount: x.amount, landedMs: Math.round(x.landed - fight.startTime) })),
      ...(partyBuffs ? { partyBuffs } : {}),
      petHits: mine.filter((e) => pets.includes(e.sourceID) && e.type === "calculateddamage").map((e) => ({ t: Math.round(e.timestamp - fight.startTime), name: abilityName(e.abilityGameID) })),
    };
  };
  const reports = [];
  for (const player of measured) reports.push(await measure(player));
  // Without your job there's still a report, just an empty one.
  const report = reports.find((r) => r.job === job) ?? reports[0] ?? (await measure(null));

  const notes = [];
  if (jobs && !measured.length) notes.push("Nobody in this fight plays a job PPDP supports, so there's no timing report.");
  if (me === null && !jobs) {
    const jobs = [...new Set(actors.filter((a) => a.type === "Player" && fight.friendlyPlayers.includes(a.id)).map((a) => a.subType))].sort();
    notes.push(`No ${job} in this fight, so the timing report has no hit delays or casts. Jobs there: ${jobs.join(", ")}.`);
  }
  notes.push(...unlanded);
  if (buffsMissing) notes.push("FF Logs didn't send the buffs, so the timing report doesn't have them.");
  if (partyMissing) notes.push("FF Logs didn't send the party's buffs, so healers' ones are missing.");
  if (players.length > 1 && !jobs) notes.push(`There were ${players.length} of that job. This used the first.`);
  for (const l of converted.fight.locks) notes.push(`Tied to one boss (${l.name}): ${(l.startMs / 1000).toFixed(1)}s to ${(l.endMs / 1000).toFixed(1)}s`);
  for (const [t, s] of Object.entries(converted.targetSources)) if (s.startsWith("guessed")) notes.push(`${t}'s downtime was ${s}, so check it.`);
  return { fight: converted.fight, report, reports, notes, requests };
}
