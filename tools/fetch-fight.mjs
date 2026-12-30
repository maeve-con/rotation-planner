#!/usr/bin/env node
// Downloads ONE fight through the official FF Logs API (v2) and saves it for the planner.
//
//   npm run fetch-fight -- "https://www.fflogs.com/reports/CODE?fight=8"
//
// Your key: uses FFLOGS_CLIENT_ID and FFLOGS_CLIENT_SECRET if they are set,
// otherwise it asks. It is sent only to fflogs.com and is never saved or printed.
// Player names are never written to disk. The app can do this too: Import from FF Logs.
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { downloadFight, parseLink } from "./download-fight.mjs";

const HOST = process.env.FFLOGS_TEST_HOST ?? "https://www.fflogs.com"; // test server only
if (!/^https:\/\/www\.fflogs\.com$|^http:\/\/127\.0\.0\.1:\d+$/.test(HOST)) throw new Error("Unexpected host");
const out = process.env.FFLOGS_TEST_OUT ?? join(dirname(fileURLToPath(import.meta.url)), "..", "data", "logs");

function ask(question, hidden) {
  return new Promise((done) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: process.stdin.isTTY });
    if (hidden) rl._writeToOutput = (s) => { if (s.includes(question)) rl.output.write(question); };
    rl.question(question, (a) => { rl.close(); if (hidden) console.log(); done(a.trim()); });
  });
}

async function main() {
  const link = process.argv[2] ?? "";
  const job = process.argv[3] ?? "DarkKnight";
  try { parseLink(link); } catch (e) {
    throw new Error(`${e.message}. Put it in quotes, like this:\n  npm run fetch-fight -- "https://www.fflogs.com/reports/CODE?fight=8"`);
  }
  const id = process.env.FFLOGS_CLIENT_ID || (await ask("FF Logs client ID: "));
  const secret = process.env.FFLOGS_CLIENT_SECRET || (await ask("FF Logs client secret (hidden): ", true));

  const auth = await fetch(`${HOST}/oauth/token`, {
    method: "POST",
    headers: { Authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString("base64")}` },
    body: new URLSearchParams({ grant_type: "client_credentials" }),
  });
  if (!auth.ok) throw new Error(`FF Logs refused the key (${auth.status}). Check the client ID and secret.`);
  const { access_token: token } = await auth.json();

  const query = async (q, variables) => {
    const r = await fetch(`${HOST}/api/v2/client`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ query: q, variables }),
    });
    if (r.status === 429) throw new Error("FF Logs' hourly limit is used up. Try again in an hour.");
    if (!r.ok) throw new Error(`FF Logs answered with an error (${r.status})`);
    return r.json();
  };
  const { fight, report, notes, requests } = await downloadFight({
    link, job, query, onProgress: (label, n) => process.stdout.write(`\r${label}${n === undefined ? "" : `: ${n} events`}          `),
  });

  await mkdir(out, { recursive: true });
  const base = join(out, fight.id);
  await writeFile(`${base}.fight.json`, JSON.stringify(fight, null, 1));
  await writeFile(`${base}.report.json`, JSON.stringify(report, null, 1));
  console.log(`\nDone, ${requests} requests used. Saved:\n  ${base}.fight.json   (import this in the planner)\n  ${base}.report.json  (damage delays and casts, for checking the engine)`);
  for (const n of notes) console.log(`Note: ${n}`);
}
main().catch((e) => { console.error(`\n${e.message}`); process.exit(1); });
