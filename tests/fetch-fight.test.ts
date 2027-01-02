// Runs the real script against a fake FF Logs server.
import { execFile } from "node:child_process";
import { appendFileSync } from "node:fs";
import { mkdtemp, readFile, readdir } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, expect, it } from "vitest";
import { FightSchema } from "../src/engine/types";
import { targetWindows } from "../tools/convert-fight.mjs";
import { downloadFight, fightLink, listFights, listPulls, parseLink, parseReport } from "../tools/download-fight.mjs";

let server: Server, host: string, sawSecretInUrl = false, withTargetability = true, buffsFail = false, alone = false, noResources = false, partyFails = false;
const T0 = 1000;
const hit = (t: number, src: number, tgt: number, ability: number, packetID: number, delay: number) => [
  { type: "calculateddamage", timestamp: T0 + t, sourceID: src, targetID: tgt, abilityGameID: ability, packetID },
  { type: "damage", timestamp: T0 + t + delay, sourceID: src, targetID: tgt, abilityGameID: ability, packetID, amount: 1000 },
];
// FF Logs files a limit break's damage under an actor of its own.
const lbHit = { type: "damage", timestamp: T0 + 26_000, sourceID: 77, targetID: 11, abilityGameID: 202, amount: 900_000, packetID: 9 };
const damage = [...hit(0, 1, 10, 7392, 1, 800), ...hit(2500, 1, 10, 7392, 2, 802), ...hit(5000, 1, 10, 3617, 3, 580), ...hit(6800, 5, 10, 17904, 4, 700), ...hit(20_000, 2, 11, 99, 5, 600), ...hit(22_000, 2, 11, 99, 6, 600), lbHit];

beforeAll(async () => {
  server = createServer(async (req, res) => {
    let body = "";
    for await (const c of req) body += c;
    if (/s3cret/.test(req.url!)) sawSecretInUrl = true;
    const send = (x: unknown) => res.end(JSON.stringify(x));
    if (req.url === "/oauth/token") return req.headers.authorization === `Basic ${btoa("id:s3cret")}` ? send({ access_token: "tok" }) : ((res.statusCode = 401), res.end());
    const { query, variables } = JSON.parse(body);
    if (process.env.SAVE_QUERIES) appendFileSync(process.env.SAVE_QUERIES, JSON.stringify({ query, variables }) + "\n");
    // FF Logs refuses variables that are declared but not used, or sent but not declared.
    const declared = [...query.slice(0, query.indexOf("{")).matchAll(/\$(\w+):/g)].map((m: RegExpMatchArray) => m[1]!);
    const unused = declared.filter((v) => query.split(new RegExp(`\\$${v}\\b`)).length < 3);
    const extra = Object.keys(variables).filter((v) => !declared.includes(v));
    if (unused.length || extra.length) return send({ errors: [{ message: `Variable "$${[...unused, ...extra][0]}" is never used.` }] });
    const report = (r: unknown) => send({ data: { reportData: { report: r } } });
    if (query.includes("masterData")) return report({
      phases: [{ encounterID: 7, phases: [{ id: 1, name: "P1: Kefka" }, { id: 2, name: "P2: God Kefka" }] }],
      fights: [{ id: 8, name: "Dancing Mad", kill: true, encounterID: 7, startTime: T0, endTime: T0 + 40_000, friendlyPlayers: alone ? [1] : [1, 2], phaseTransitions: [{ id: 1, startTime: T0 }, { id: 2, startTime: T0 + 15_000 }] }],
      masterData: {
        actors: [{ id: 1, name: "Secret Tankname", type: "Player", subType: "DarkKnight" }, { id: 2, name: "Other Person", type: "Player", subType: "Monk" }, { id: 5, name: "Esteem", type: "Pet", petOwner: 1 }, { id: 10, name: "Kefka", type: "NPC" }, { id: 11, name: "Kefka", type: "NPC" }],
        abilities: [{ gameID: 7392, name: "Bloodspiller" }, { gameID: 3617, name: "Hard Slash" }, { gameID: 17904, name: "Abyssal Drain" }, { gameID: 50, name: "Light of Judgment" }, { gameID: 99, name: "x" }, { gameID: 202, name: "Final Heaven" }, { gameID: 4241, name: "Dark Force" }, { gameID: 1001185, name: "Brotherhood" }, { gameID: 1001221, name: "Chain Stratagem" }, { gameID: 1004192, name: "Epic Hero" }, { gameID: 1004194, name: "Fated Hero" }],
      },
    });
    const page = (data: unknown[], next: number | null = null) => report({ events: { data, nextPageTimestamp: next } });
    if (query.includes("ability.id in (1001185,1001221)")) return partyFails ? send({ errors: [{ message: "busy" }] }) : page([1, 2].flatMap((targetID) => [{ type: "applybuff", timestamp: T0 + 4000, sourceID: 2, targetID, abilityGameID: 1001185 }, { type: "removebuff", timestamp: T0 + 24_000, sourceID: 2, targetID, abilityGameID: 1001185 }]));
    if (query.includes("dataType:Buffs")) return page([{ type: "applybuff", timestamp: T0 + 100, sourceID: 1, targetID: 1, abilityGameID: 1000001 }, { type: "removebuff", timestamp: T0 + 20_800, sourceID: 1, targetID: 1, abilityGameID: 1000001 }]);
    if (query.includes("dataType:Debuffs")) return buffsFail ? send({ errors: [{ message: "busy" }] }) : page([{ type: "applydebuff", timestamp: T0 + 50, sourceID: 2, targetID: 10, abilityGameID: 1000002 }, { type: "applydebuff", timestamp: T0 + 60, sourceID: 1, targetID: 10, abilityGameID: 1000002 }, { type: "applydebuff", timestamp: T0 + 5000, sourceID: 9, targetID: 10, abilityGameID: 1001221 }]);
    if (query.includes("ability.id in (202,4241)")) return page([{ type: "begincast", timestamp: T0 + 20_000, sourceID: 2, abilityGameID: 202 }, { type: "cast", timestamp: T0 + 24_000, sourceID: 2, abilityGameID: 202 }, { type: "cast", timestamp: T0 + 30_000, sourceID: 1, abilityGameID: 4241 }]);
    if (query.includes("DamageDone")) return variables.from === T0 ? page(damage.slice(0, 5), T0 + 4000) : page(damage.slice(5));
    if (query.includes("targetabilityupdate")) return page(withTargetability && query.includes("hostilityType:Enemies") ? [{ type: "targetabilityupdate", timestamp: T0 + 12_000, sourceID: 10, targetID: 10, targetable: 0 }, { type: "targetabilityupdate", timestamp: T0 + 18_000, sourceID: 11, targetID: 11, targetable: 1 }] : []);
    if (query.includes("ability.id in (1004192,1004194)")) return page(query.includes("hostilityType:Friendlies") ? [] : [
      { type: "applydebuff", timestamp: T0 + 19_000, sourceID: 10, targetID: 1, abilityGameID: 1004192 }, { type: "applydebuff", timestamp: T0 + 19_000, sourceID: 10, targetID: 2, abilityGameID: 1004194 },
      { type: "removedebuff", timestamp: T0 + 25_000, sourceID: 10, targetID: 1, abilityGameID: 1004192 }, { type: "applydebuff", timestamp: T0 + 35_000, sourceID: 10, targetID: 1, abilityGameID: 1004194 }]);
    if (query.includes("Enemies")) return page([{ type: "begincast", timestamp: T0 + 8000, sourceID: 10, abilityGameID: 50 }, { type: "cast", timestamp: T0 + 12_000, sourceID: 10, abilityGameID: 50 }]);
    if (query.includes("includeResources") && noResources) return send({ errors: [{ message: "Unknown argument" }] });
    return page([{ type: "cast", timestamp: T0, sourceID: 1, abilityGameID: 7392, ...(query.includes("includeResources") ? { sourceResources: { hitPoints: 1, mp: 7000, maxMP: 10000 } } : {}) }]);
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  host = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});
afterAll(() => server.close());

async function run(secret = "s3cret", ...extra: string[]) {
  const dir = await mkdtemp(join(tmpdir(), "rp-"));
  const env = { ...process.env, FFLOGS_CLIENT_ID: "id", FFLOGS_CLIENT_SECRET: secret, FFLOGS_TEST_HOST: host, FFLOGS_TEST_OUT: dir };
  const r = await new Promise<{ code: number; text: string }>((done) =>
    execFile("node", ["tools/fetch-fight.mjs", "https://www.fflogs.com/reports/MLnkgjXYfQJqmD6x?fight=8&type=damage-done", ...extra], { env }, (e, o, s) => done({ code: e ? 1 : 0, text: o + s })));
  const files = Object.fromEntries(await Promise.all((await readdir(dir)).map(async (f) => [f.split(".").at(-2)!, await readFile(join(dir, f), "utf8")])));
  return { ...r, files };
}

it("builds a fight the planner accepts, with delays and no names", async () => {
  const { files, text } = await run();
  const fight = FightSchema.parse(JSON.parse(files.fight!));
  expect(fight.phases).toEqual([{ id: "p1", name: "P1: Kefka", startMs: 0, endMs: 15_000 }, { id: "p2", name: "P2: God Kefka", startMs: 15_000, endMs: 40_000 }]);
  expect(fight.targets.map((t) => [t.id, t.targetable])).toEqual([["kefka", [{ startMs: 0, endMs: 12_000 }]], ["kefka-2", [{ startMs: 18_000, endMs: 40_000 }]]]);
  expect(fight.bossCasts).toEqual([{ name: "Light of Judgment", startMs: 8000, endMs: 12_000 }]);
  // Only this player's debuffs. One that never drops lasts to the end.
  expect(fight.locks).toEqual([{ name: "Epic Hero", startMs: 19_000, endMs: 25_000 }, { name: "Fated Hero", startMs: 35_000, endMs: 40_000 }]);
  // Everyone's limit breaks, by job and not by name.
  expect(fight.limitBreaks).toEqual([{ name: "Final Heaven", job: "Monk", startMs: 20_000, endMs: 24_000, amount: 900_000 }, { name: "Dark Force", job: "DarkKnight", startMs: 30_000, endMs: 30_000, amount: null }]);
  const report = JSON.parse(files.report!);
  expect(report.limitBreaks).toEqual([]);
  expect(report.damageDelays).toMatchObject([{ name: "Bloodspiller", samples: 2, minMs: 800, maxMs: 802 }, { name: "Hard Slash", medianMs: 580 }]);
  expect(report.petDamageDelays).toMatchObject([{ name: "Abyssal Drain", medianMs: 700 }]);
  expect(report.hits[0]).toEqual({ t: 800, name: "Bloodspiller", amount: 1000 });
  expect(report.hits.find((h: { pet?: boolean }) => h.pet)).toMatchObject({ t: 7500, name: "Abyssal Drain" });
  // Only this player's buffs and debuffs.
  expect(report.buffs).toMatchObject([{ t: 60, type: "applydebuff", on: "enemy" }, { t: 100, type: "applybuff", on: "you" }, { t: 20_800, type: "removebuff" }]);
  expect(files.fight! + files.report! + text).not.toMatch(/Tankname|Other Person|s3cret/);
  expect(sawSecretInUrl).toBe(false);
});
it("says when downtime is only a guess", async () => {
  withTargetability = false;
  const { text, files } = await run();
  expect(text).toMatch(/guessed from gaps/);
  expect(JSON.parse(files.fight!).targets[0].targetable[0].startMs).toBe(0);
  withTargetability = true;
});
it("a boss with no 'gone' event leaves at its last hit, not at the end of the fight", () => {
  const t = (enemyId: number, on: boolean, at: number) => ({ targetID: enemyId, targetable: on, t: at });
  const windows = (enemyId: number, hitTimes: number[], ...events: object[]) =>
    targetWindows({ enemyId, targetability: events, hitTimes, durationMs: 1_115_300, lastPartyHit: 1_115_000 }).windows;
  // As in UMAD: phase 2 Kefka appears at 3:29.2 and never gets the event.
  expect(windows(2, [212_000, 420_000], t(2, true, 209_200))).toEqual([{ startMs: 209_200, endMs: 420_001 }]);
  // Hits every second until 3:40, then one scripted blow 39s later: the boss left at the last real hit.
  const steady = Array.from({ length: 170 }, (_, i) => 212_000 + i * 1000);
  expect(windows(2, [...steady, 420_000], t(2, true, 209_200))).toEqual([{ startMs: 209_200, endMs: 381_001 }]);
  // The last boss is still being hit when the fight ends.
  expect(windows(6, [900_000, 1_114_000], t(6, true, 897_000))).toEqual([{ startMs: 897_000, endMs: 1_115_300 }]);
  // First seen leaving, long after the pull: it wasn't there from the start.
  expect(windows(7, [500_000, 510_000], t(7, false, 520_000))).toEqual([{ startMs: 500_000, endMs: 520_000 }]);
});
it("alone on a dummy, it measures whatever job is there", async () => {
  alone = true;
  const { files, text } = await run("s3cret", "Monk");
  alone = false;
  expect([JSON.parse(files.report!).job, /No Monk/.test(text)]).toEqual(["DarkKnight", false]);
});
it("still imports if FF Logs won't send the buffs", async () => {
  buffsFail = true;
  const { files, text } = await run();
  buffsFail = false;
  expect([JSON.parse(files.report!).buffs, JSON.parse(files.report!).damageDelays.length]).toEqual([[], 2]);
  expect(text).toMatch(/didn't send the buffs/);
});
it("a wrong key gives a clear message", async () => {
  expect(await run("nope")).toMatchObject({ code: 1, text: expect.stringMatching(/refused the key/) });
});
it("a fight without your job still imports, and says so", async () => {
  const r = await run("s3cret", "v");
  expect(r.text).toMatch(/No v in this fight.*Jobs there: DarkKnight, Monk/);
  expect(r.text).not.toMatch(/Tankname|Other Person/);
});

const CODE = "MLnkgjXYfQJqmD6x";
it("takes only the code and fight number from a link", () => {
  for (const l of [`https://www.fflogs.com/reports/${CODE}?fight=8&type=damage-done`, `https://www.fflogs.com/reports/${CODE}#fight=8`, `  fflogs.com/reports/${CODE}?type=x&fight=8`, `https://ja.fflogs.com/reports/${CODE}?fight=8`])
    expect(parseLink(l)).toEqual({ code: CODE, fightId: 8 });
});
it("measures every supported job that did damage, not only the picked one", async () => {
  const query = async (q: string, variables: object) => (await fetch(`${host}/api/v2/client`, { method: "POST", body: JSON.stringify({ query: q, variables }) })).json();
  const get = (jobs: string[]) => downloadFight({ link: `https://www.fflogs.com/reports/${CODE}?fight=8`, job: "Dragoon", jobs, query });
  const both = await get(["Dragoon", "Monk", "DarkKnight"]);
  expect(both.reports.map((r: { job: string; damageDelays: { name: string }[] }) => [r.job, r.damageDelays.map((d) => d.name)])).toEqual([["Monk", ["x"]], ["DarkKnight", ["Bloodspiller", "Hard Slash"]]]);
  expect(JSON.stringify(both)).not.toMatch(/Tankname|Other Person/);
  // An enemy with no HP left: presses in the log, but no landing times.
  const drained = await downloadFight({ link: `https://www.fflogs.com/reports/${CODE}?fight=8`, job: "Monk", jobs: ["Monk"], query: async (q: string, v: object) => {
    const r = await query(q, v), events = r.data?.reportData.report.events;
    if (q.includes("DamageDone") && events) events.data = Array.from({ length: 6 }, (_, i) => ({ type: "calculateddamage", timestamp: T0 + i, sourceID: 2, targetID: 11, abilityGameID: 99, packetID: 50 + i }));
    return r;
  } });
  expect(drained.notes.join()).toMatch(/Monk: only 0 of \d+ hits have a landing time/);
  const none = await get(["Dragoon"]);
  expect([none.reports, none.notes[0]]).toEqual([[], expect.stringMatching(/no timing report/)]);
});
it("lists a whole report's fights without any names", async () => {
  expect(parseReport(`https://www.fflogs.com/reports/${CODE}`)).toEqual({ code: CODE, fightId: null });
  expect(parseLink(fightLink(CODE, 12))).toEqual({ code: CODE, fightId: 12 });
  const sent: string[] = [];
  const reply = { fights: [
    { id: 1, name: "Striking Dummy", kill: null, encounterID: 0, startTime: 0, endTime: 120_400, friendlyPlayers: [1] },
    { id: 2, name: "Dancing Mad", kill: true, encounterID: 7, startTime: 200_000, endTime: 1_300_000, friendlyPlayers: [2, 1, 3] },
  ], masterData: { actors: [{ id: 1, name: "Secret Tankname", subType: "Summoner" }, { id: 2, subType: "DarkKnight" }, { id: 3, subType: "LimitBreak" }] } };
  const query = async (q: string) => { sent.push(q); return { data: { reportData: { report: reply } } }; };
  const r = await listFights({ link: `https://www.fflogs.com/reports/${CODE}?fight=last`, query });
  expect(r).toEqual({ code: CODE, fights: [
    { id: 1, name: "Striking Dummy", boss: false, kill: false, durationMs: 120_400, jobs: ["Summoner"] },
    { id: 2, name: "Dancing Mad", boss: true, kill: true, durationMs: 1_100_000, jobs: ["DarkKnight", "Summoner"] },
  ] });
  expect(sent.every((q) => q.startsWith("query(") && q.length <= 4000)).toBe(true);
  await expect(listFights({ link: `https://www.fflogs.com/reports/${CODE}`, query: async () => ({ data: { reportData: { report: null } } }) })).rejects.toThrow(/private/);
});
it("lists every boss pull with its phases, in one request and without names", async () => {
  const sent: string[] = [];
  const reply = { phases: [{ encounterID: 7, phases: [{ id: 1, name: "P1: Kefka" }, { id: 2, name: "P2: Forsaken Kefka" }] }], fights: [
    { id: 1, name: "Striking Dummy", kill: null, encounterID: 0, startTime: 0, endTime: 120_400 },
    { id: 2, name: "Dancing Mad", kill: false, encounterID: 7, startTime: 200_000, endTime: 500_000, bossPercentage: 41.5, phaseTransitions: [{ id: 1, startTime: 200_000 }, { id: 2, startTime: 408_800 }] },
    { id: 3, name: "Dancing Mad", kill: false, encounterID: 7, startTime: 600_000, endTime: 610_000 },
  ] };
  expect(await listPulls({ link: `https://www.fflogs.com/reports/${CODE}`, query: async (q: string) => { sent.push(q); return { data: { reportData: { report: reply } } }; } })).toEqual([
    { fight: "Dancing Mad", key: `${CODE}#2`, kill: false, durationMs: 300_000, bossPercent: 41.5, phases: [{ name: "P1: Kefka", startMs: 0 }, { name: "P2: Forsaken Kefka", startMs: 208_800 }] },
    { fight: "Dancing Mad", key: `${CODE}#3`, kill: false, durationMs: 10_000, bossPercent: null, phases: [] },
  ]);
  expect(sent).toHaveLength(1);
  expect(sent[0]!.startsWith("query(") && sent[0]!.length <= 4000 && !/masterData|friendlyPlayers/.test(sent[0]!)).toBe(true);
});
it("refuses anything that isn't an FF Logs report link", () => {
  for (const l of ["", "javascript:alert(1)", "file:///C:/x?fight=8", `https://evil.example/fflogs.com/reports/${CODE}?fight=8`, `https://fflogs.com.evil.example/reports/${CODE}?fight=8`, `https://evilfflogs.com/reports/${CODE}?fight=8`, `https://www.fflogs.com@evil.example/reports/${CODE}?fight=8`, "https://www.fflogs.com/reports/../../x?fight=8"])
    expect(() => parseLink(l), l).toThrow(/isn't a link to an FF Logs report/);
  for (const l of [`https://www.fflogs.com/reports/${CODE}`, `https://www.fflogs.com/reports/${CODE}?fight=last`]) expect(() => parseLink(l)).toThrow(/number such as fight=8/);
});
it("only sends requests the desktop side allows", async () => {
  // Same rule as allowed() in src-tauri/src/fflogs.rs. The link's own text never gets into a request.
  const sent: string[] = [];
  await downloadFight({
    link: `https://www.fflogs.com/reports/${CODE}?fight=8&x="){evil}`, job: "DarkKnight",
    query: async (query: string, variables: object) => { sent.push(query); return (await fetch(`${host}/api/v2/client`, { method: "POST", body: JSON.stringify({ query, variables }) })).json(); },
  });
  expect(sent.length).toBeGreaterThan(5);
  sent.forEach((q) => { expect(q.startsWith("query(") && q.length <= 4000).toBe(true); expect(q).not.toMatch(/evil/); });
});
it("shows what FF Logs said when it refuses a request", async () => {
  await expect(downloadFight({ link: `https://www.fflogs.com/reports/${CODE}?fight=8`, job: "DarkKnight", query: async () => ({ errors: [{ message: "nope" }] }) })).rejects.toThrow("FF Logs: nope");
});

it("keeps the real MP of each cast, and does without if FF Logs won't send it", async () => {
  const casts = async () => JSON.parse((await run()).files.report!).casts;
  expect(await casts()).toEqual([{ t: 0, gameId: 7392, name: "Bloodspiller", mp: 7000 }]);
  noResources = true;
  expect(await casts()).toEqual([{ t: 0, gameId: 7392, name: "Bloodspiller" }]);
  noResources = false;
});
it("your own limit break comes with its damage", async () => {
  const { files } = await run("s3cret", "Monk");
  expect(JSON.parse(files.report!).limitBreaks).toEqual([{ t: 24_000, gameId: 202, amount: 900_000, landedMs: 26_000 }]);
});
it("an imported fight keeps a clean link to its log", async () => {
  const { files } = await run("s3cret", "Monk"), fight = JSON.parse(files.fight!);
  expect(fight.logLink).toBe("https://www.fflogs.com/reports/MLnkgjXYfQJqmD6x?fight=8");
  expect(FightSchema.safeParse(fight).success).toBe(true);
  expect(FightSchema.safeParse({ ...fight, logLink: "https://example.com/reports/MLnkgjXYfQJqmD6x?fight=8" }).success).toBe(false);
});
it("keeps what the party put on each player, healers included, and not their own", async () => {
  const party = async (job: string) => JSON.parse((await run("s3cret", job)).files.report!).partyBuffs;
  expect(await party("DarkKnight")).toEqual([{ buff: "brotherhood", t: 4000, lastsMs: 20_000 }, { buff: "chain_stratagem", t: 5000 }]);
  expect(await party("Monk")).toEqual([{ buff: "chain_stratagem", t: 5000 }]);
  partyFails = true;
  const { files, text } = await run();
  partyFails = false;
  expect(JSON.parse(files.report!)).not.toHaveProperty("partyBuffs");
  expect(text).toMatch(/party's buffs/);
});
