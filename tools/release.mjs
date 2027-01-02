#!/usr/bin/env node
// Used by .github/workflows/release.yml.
//   node tools/release.mjs check    stops early if something is missing
//   node tools/release.mjs files    puts the installer, latest.json and the notes in release/
import { copyFileSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { versions } from "./set-version.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const conf = JSON.parse(readFileSync(join(root, "src-tauri", "tauri.conf.json"), "utf8"));

/** What CHANGELOG.md says about a version. */
export function notesFor(version, changelog) {
  const parts = changelog.replace(/\r\n/g, "\n").split(/^## /m).slice(1), mine = parts.find((p) => p.split(/\s/)[0] === version);
  return mine ? mine.slice(mine.indexOf("\n") + 1).trim() : null;
}
/** What the app reads to find out about an update. `where`: the downloads page's own address. */
export const latest = ({ version, notes, signature, file, where, date }) => ({
  version, notes, pub_date: date,
  platforms: { "windows-x86_64": { signature, url: `${where}/releases/download/v${version}/${file}` } },
});

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const version = conf.version, notes = notesFor(version, readFileSync(join(root, "CHANGELOG.md"), "utf8"));
  const where = conf.plugins.updater.endpoints[0].replace(/\/releases\/.*$/, "");
  const stop = (why) => { console.error(`::error::${why}`); process.exit(1); };
  if (process.argv[2] === "check") {
    const other = versions().filter(([, v]) => v !== version);
    if (other.length) stop(`These have another version than ${version}: ${other.map(([f, v]) => `${f} (${v})`).join(", ")}. Run npm run set-version -- ${version}`);
    if (!notes) stop(`CHANGELOG.md says nothing about ${version}`);
    if (/PASTE/.test(conf.plugins.updater.pubkey)) stop("The public key isn't in src-tauri/tauri.conf.json yet");
    if (!process.env.TAURI_SIGNING_PRIVATE_KEY) stop("The secret TAURI_SIGNING_PRIVATE_KEY is missing");
    if (!process.env.GH_TOKEN) stop("The secret DOWNLOADS_TOKEN is missing");
    console.log(`Ready to release ${version} to ${where}`);
  } else if (process.argv[2] === "files") {
    const from = join(root, "src-tauri", "target", "release", "bundle", "nsis"), out = join(root, "release");
    const installer = readdirSync(from).find((f) => f.includes(`_${version}_`) && f.endsWith("-setup.exe"));
    if (!installer) stop("The build made no installer");
    mkdirSync(out, { recursive: true });
    copyFileSync(join(from, installer), join(out, installer));
    const signature = readFileSync(join(from, `${installer}.sig`), "utf8").trim();
    writeFileSync(join(out, "latest.json"), JSON.stringify(latest({ version, notes, signature, file: installer, where, date: new Date().toISOString() }), null, 2));
    writeFileSync(join(out, "notes.md"), `${notes}\n\n**New here?** Download \`${installer}\` below and run it. Windows may say the publisher is unknown: choose **More info**, then **Run anyway**. If you already have PPDP, it updates itself.\n`);
    console.log(installer);
  } else stop("Use check or files");
}
