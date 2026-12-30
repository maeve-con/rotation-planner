import { execFile } from "node:child_process";
import { mkdtemp, readFile, readdir } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { JOBS } from "../src/data";

it("downloads every icon once, and refuses anything that isn't an image", async () => {
  const png = Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"), Buffer.from("x")]);
  const asked: string[] = [];
  let broken = true;
  const server = createServer((req, res) => { asked.push(req.url!); res.end(req.url!.includes("003051") && broken ? "<html>oops</html>" : png); });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const dir = await mkdtemp(join(tmpdir(), "rp-icons-"));
  const run = () => new Promise<{ code: number; text: string }>((done) => execFile("node", ["tools/fetch-icons.mjs"],
    { env: { ...process.env, XIVAPI_TEST_HOST: `http://127.0.0.1:${(server.address() as { port: number }).port}`, XIVAPI_TEST_OUT: dir } }, (e, o, s) => done({ code: e ? 1 : 0, text: o + s })));
  const drk = JOBS.DRK!;
  const n = new Set([...drk.actions, ...drk.statuses, ...drk.actions.flatMap((a) => a.summon?.actions ?? [])].map((x) => x.iconId).filter(Boolean)).size;
  const first = await run();
  expect(first).toMatchObject({ code: 1, text: expect.stringMatching(/Hard Slash: not a PNG/) });
  expect(asked[0]).toBe("/api/asset?path=ui/icon/003000/003051_hr1.tex&format=png");
  expect(await readdir(dir)).toHaveLength(n - 1);
  broken = false;
  expect((await run()).code).toBe(0);
  expect(asked).toHaveLength(n + 1);
  expect(await readFile(join(dir, "3051.png"))).toEqual(png);
  server.close();
}, 30_000);
