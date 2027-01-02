#!/usr/bin/env node
// Collects the licences of every Rust library inside the Windows app, for the Credits window:
//   npm run licences
// Writes src/assets/licenses-rust.txt. Run it after changing Cargo.toml or Cargo.lock.
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), ".."), line = "=".repeat(64);

/** The libraries that end up in the app. Ones only used while building, and tests, don't. */
function shipped(meta) {
  const nodes = new Map(meta.resolve.nodes.map((n) => [n.id, n])), seen = new Set(), todo = [meta.resolve.root];
  while (todo.length) {
    const id = todo.pop();
    if (seen.has(id)) continue;
    seen.add(id);
    for (const d of nodes.get(id).deps) if (d.dep_kinds.some((k) => k.kind === null)) todo.push(d.pkg);
  }
  seen.delete(meta.resolve.root);
  return meta.packages.filter((p) => seen.has(p.id)).sort((a, b) => a.name.localeCompare(b.name));
}

/** The same text from many libraries is only written once, under all their names. `read`: a library's licence files. */
export function collect(packages, read) {
  const texts = new Map(), bare = [];
  for (const p of packages) {
    const found = read(p);
    if (!found.length) bare.push(p);
    for (const text of found) {
      const plain = text.replace(/\r\n?/g, "\n").trim(), key = plain.replace(/\s+/g, " ");
      texts.set(key, { plain, names: [...(texts.get(key)?.names ?? []), `${p.name} ${p.version}`] });
    }
  }
  const out = ["Rust libraries inside the app", ""];
  for (const { plain, names } of texts.values()) out.push("", line, names.join(", "), line, "", plain, "");
  if (bare.length) out.push("", line, "These come without a licence file. Their licence and page:", line, "", ...bare.map((p) => `${p.name} ${p.version}: ${p.license ?? "not stated"}, ${p.repository ?? p.homepage ?? `https://crates.io/crates/${p.name}`}`), "");
  // This licence asks that people can find the source.
  const mpl = packages.filter((p) => /MPL/.test(p.license ?? ""));
  if (mpl.length) out.push("", line, "Unchanged source of the libraries under the Mozilla Public License 2.0:", line, "", ...mpl.map((p) => `${p.name} ${p.version}: https://crates.io/crates/${p.name}/${p.version}`), "");
  return out.join("\n");
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const meta = JSON.parse(execFileSync("cargo", ["metadata", "--format-version", "1", "--locked", "--filter-platform", "x86_64-pc-windows-msvc"], { cwd: join(root, "src-tauri"), maxBuffer: 2 ** 28 }));
  const packages = shipped(meta), missing = packages.filter((p) => !p.license && !p.license_file);
  const text = collect(packages, (p) => {
    const dir = dirname(p.manifest_path);
    return readdirSync(dir, { withFileTypes: true }).filter((f) => f.isFile() && /^(licen[cs]e|copying|notice|copyright|unlicense)/i.test(f.name)).map((f) => readFileSync(join(dir, f.name), "utf8"));
  });
  writeFileSync(join(root, "src", "assets", "licenses-rust.txt"), text);
  console.log(`${packages.length} libraries, ${Math.round(text.length / 1024)} KB`);
  const kinds = {};
  for (const p of packages) (kinds[p.license ?? "none"] ??= []).push(p.name);
  for (const [k, v] of Object.entries(kinds).sort((a, b) => b[1].length - a[1].length)) console.log(`  ${k}: ${v.length > 4 ? v.length : v.join(", ")}`);
  if (missing.length) console.log(`No licence stated: ${missing.map((p) => p.name).join(", ")}`);
}
