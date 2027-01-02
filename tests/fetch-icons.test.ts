import { execFile } from "node:child_process";
import { mkdtemp, readFile, readdir, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { JOB_LEVELS, jobAt, JOBS } from "../src/data";
import { PARTY_BUFFS } from "../src/engine/partyBuffs";
import fending from "../data/gear/library-fending.json";
import potions from "../data/potions.json";
import striking from "../data/gear/library-striking.json";
import scouting from "../data/gear/library-scouting.json";
import aiming from "../data/gear/library-aiming.json";
import casting from "../data/gear/library-casting.json";
import maiming from "../data/gear/library-maiming.json";

it("downloads every icon once, and refuses anything that isn't an image", async () => {
  const png = Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"), Buffer.from("x")]);
  const asked: string[] = [];
  let broken = true;
  const server = createServer((req, res) => { asked.push(req.url!); res.end(req.url!.includes("003051") && broken ? "<html>oops</html>" : png); });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const dir = await mkdtemp(join(tmpdir(), "rp-icons-"));
  const run = () => new Promise<{ code: number; text: string }>((done) => execFile("node", ["tools/fetch-icons.mjs"],
    { env: { ...process.env, XIVAPI_TEST_HOST: `http://127.0.0.1:${(server.address() as { port: number }).port}`, XIVAPI_TEST_OUT: dir } }, (e, o, s) => done({ code: e ? 1 : 0, text: o + s })));
  /** Everything with an icon, at every level. */
  const parts = (j: string) => JOB_LEVELS.flatMap((lv) => { const x = jobAt(j, lv); return [x, ...x.actions, ...x.statuses, ...x.actions.flatMap((a) => a.summon?.actions ?? [])]; });
  const items = [...fending.items, ...maiming.items, ...striking.items, ...scouting.items, ...aiming.items, ...casting.items], of = (j: keyof typeof JOBS) => new Set(parts(j).filter((y) => !("kind" in y && y.kind === "item") && !("mainStat" in y)).map((y) => y.iconId).filter(Boolean)).size;
  const count = (weapons: boolean, list: { slot: string; iconId: number }[] = items) => new Set(list.filter((x) => (x.slot === "weapon" || x.slot === "offhand") === weapons).map((x) => x.iconId)).size;
  const weapons = count(true), armour = count(false, fending.items), food = [fending, maiming, striking, scouting, aiming, casting].flatMap((l) => l.food), all = new Set([...items, ...food, ...Object.values(potions.potions), ...Object.keys(JOBS).flatMap(parts), ...PARTY_BUFFS, ...PARTY_BUFFS.map((b) => ({ iconId: b.buffIconId }))].map((x) => x.iconId).filter(Boolean)).size;
  // Two from before there were folders, and one we don't know.
  await writeFile(join(dir, "3054.png"), png);
  await writeFile(join(dir, `${items[0]!.iconId}.png`), png);
  await writeFile(join(dir, "999999.png"), png);
  const first = await run();
  expect(first).toMatchObject({ code: 1, text: expect.stringMatching(/Hard Slash: not a PNG/) });
  expect(asked).toContain("/api/asset?path=ui/icon/003000/003051_hr1.tex&format=png");
  expect((await readdir(dir)).sort()).toEqual(["999999.png", "food", "gear", "items", "job", "party"]);
  // Only the healers' four, each as a skill and as a buff, and Embolden's for others. The rest are with their job.
  expect(await readdir(join(dir, "party"))).toHaveLength(9);
  // The limit break icon is the same for every job, so it isn't in their own folders.
  expect(await readdir(join(dir, "job"))).toContain("103.png");
  expect(await readdir(join(dir, "food"))).toHaveLength(new Set(food.map((f) => f.iconId)).size);
  expect(await readdir(join(dir, "items"))).toHaveLength(5);
  expect(await readdir(join(dir, "job", "drk"))).toHaveLength(of("DRK") - 2);
  for (const j of ["WAR", "GNB", "PLD", "DRG"]) expect(await readdir(join(dir, "job", j.toLowerCase()))).toHaveLength(of(j) - 1);
  expect(await readdir(join(dir, "gear", "fending"))).toHaveLength(armour);
  expect(await readdir(join(dir, "gear", "maiming"))).toHaveLength(count(false, maiming.items));
  expect(await readdir(join(dir, "gear", "weapons"))).toHaveLength(weapons);
  broken = false;
  expect((await run()).code).toBe(0);
  expect(asked).toHaveLength(all - 2 + 1);
  expect(await readFile(join(dir, "job", "drk", "3051.png"))).toEqual(png);
  server.close();
}, 90_000);
