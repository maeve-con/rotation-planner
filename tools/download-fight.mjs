// Downloads one fight from the official FF Logs API (v2). Shared by the app and by
// tools/fetch-fight.mjs. It never sees the key: whoever calls it passes `query`,
// which sends one request and returns FF Logs' reply.
import { convertFight, LOCK_NAME, measureDelays } from "./convert-fight.mjs";

const MAX_REQUESTS = 60; // safety stop, so a bug can't use up the hourly limit

/** Takes only the report code and fight number out of a link. The link itself is never opened. */
export function parseLink(link) {
  const code = /^\s*(?:https?:\/\/)?(?:[a-z]+\.)?fflogs\.com\/reports\/([A-Za-z0-9]{10,40})(?![A-Za-z0-9])/.exec(link)?.[1];
  if (!code) throw new Error("That isn't a link to an FF Logs report");
  const fightId = Number(/[?#&]fight=(\d{1,5})(?!\d)/.exec(link)?.[1]);
  if (!fightId) throw new Error("Open one fight in the report first, so the link has a number such as fight=8");
  return { code, fightId };
}

/**
 * @param {{ link: string, job: string, query: (q: string, variables: object) => Promise<any>, onProgress?: (label: string, events?: number) => void }} options
 */
export async function downloadFight({ link, job, query, onProgress = () => {} }) {
  const { code, fightId } = parseLink(link);
  let requests = 0;
  const ask = async (q, variables) => {
    if (++requests > MAX_REQUESTS) throw new Error(`Stopped after ${MAX_REQUESTS} requests`);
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
  const players = actors.filter((a) => a.type === "Player" && a.subType === job && fight.friendlyPlayers.includes(a.id));
  // The fight itself doesn't need your job, only the timing report does. Without it, anyone's one-boss debuffs will do.
  const me = players[0]?.id ?? null;
  const anyone = me ?? fight.friendlyPlayers[0] ?? null;
  const pets = actors.filter((a) => me !== null && a.type === "Pet" && a.petOwner === me).map((a) => a.id);

  const events = async (label, args) => {
    const all = [];
    let from = fight.startTime;
    while (from) {
      onProgress(label, all.length);
      const page = (await ask(
        `query($code:String!,$ids:[Int],$from:Float!,$to:Float!){reportData{report(code:$code){
          events(fightIDs:$ids,startTime:$from,endTime:$to,limit:10000,${args}){data nextPageTimestamp}}}}`,
        { code, ids: [fightId], from, to: fight.endTime })).events;
      all.push(...page.data);
      from = page.nextPageTimestamp;
    }
    onProgress(label, all.length);
    return all;
  };
  const partyDamage = await events("Damage", "dataType:DamageDone,hostilityType:Friendlies");
  const enemyCasts = await events("Boss casts", "dataType:Casts,hostilityType:Enemies");
  // FF Logs files each event under one side or the other, so ask for both. Repeats do no harm.
  const bothSides = async (label, args) => [
    ...(await events(`${label} (party)`, `dataType:All,hostilityType:Friendlies,${args}`)),
    ...(await events(`${label} (enemies)`, `dataType:All,hostilityType:Enemies,${args}`)),
  ];
  const targetability = await bothSides("Targetability", `filterExpression:"type='targetabilityupdate'"`);
  const myCasts = me === null ? [] : await events("Your job's casts", `dataType:Casts,hostilityType:Friendlies,sourceID:${Number(me)}`);

  // Debuffs that tie you to one boss, such as Epic Hero. They decide when cleaving works.
  const lockIds = abilities.filter((a) => LOCK_NAME.test(a.name)).map((a) => Number(a.gameID)).filter(Number.isInteger);
  const lockEvents = lockIds.length ? await bothSides("One-boss debuffs", `filterExpression:"ability.id in (${lockIds.join(",")})"`) : [];

  const names = new Map(abilities.map((a) => [a.gameID, a.name]));
  const abilityName = (x) => names.get(x) ?? `Unknown ${x}`;
  const phaseNames = new Map((info.phases ?? []).find((p) => p.encounterID === fight.encounterID)?.phases.map((p) => [p.id, p.name]) ?? []);
  const mine = partyDamage.filter((e) => e.sourceID === me || pets.includes(e.sourceID));
  const converted = convertFight({ code, fight, actors, abilities, phaseNames, partyDamage, enemyCasts, targetability, lockEvents, playerId: anyone });
  const report = {
    note: "No player names. Times are ms from the pull.",
    job: me === null ? null : job, targetWindowsFrom: converted.targetSources,
    damageDelays: measureDelays(mine.filter((e) => e.sourceID === me), abilityName),
    petDamageDelays: measureDelays(mine.filter((e) => pets.includes(e.sourceID)), abilityName),
    damageTotal: mine.filter((e) => e.type === "damage").reduce((n, e) => n + (e.amount ?? 0) + (e.absorbed ?? 0), 0),
    durationMs: converted.fight.durationMs,
    casts: myCasts.filter((e) => e.type === "cast").map((e) => ({ t: Math.round(e.timestamp - fight.startTime), gameId: e.abilityGameID, name: abilityName(e.abilityGameID) })),
    petHits: mine.filter((e) => pets.includes(e.sourceID) && e.type === "calculateddamage").map((e) => ({ t: Math.round(e.timestamp - fight.startTime), name: abilityName(e.abilityGameID) })),
  };

  const notes = [];
  if (me === null) {
    const jobs = [...new Set(actors.filter((a) => a.type === "Player" && fight.friendlyPlayers.includes(a.id)).map((a) => a.subType))].sort();
    notes.push(`No ${job} in this fight, so the timing report has no hit delays or casts. Jobs there: ${jobs.join(", ")}.`);
  }
  if (players.length > 1) notes.push(`There were ${players.length} of that job. This used the first.`);
  for (const l of converted.fight.locks) notes.push(`Tied to one boss (${l.name}): ${(l.startMs / 1000).toFixed(1)}s to ${(l.endMs / 1000).toFixed(1)}s`);
  for (const [t, s] of Object.entries(converted.targetSources)) if (s.startsWith("guessed")) notes.push(`${t}'s downtime was ${s}, so check it.`);
  return { fight: converted.fight, report, notes, requests };
}
