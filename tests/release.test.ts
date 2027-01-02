import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { collect } from "../tools/licences.mjs";
import { latest, notesFor } from "../tools/release.mjs";
import { versions } from "../tools/set-version.mjs";

const conf = JSON.parse(readFileSync("src-tauri/tauri.conf.json", "utf8")), log = readFileSync("CHANGELOG.md", "utf8");
it("every file has the same version, and the changelog has it too", () => {
  expect([...new Set(versions().map((v: string[]) => v[1]))]).toEqual([conf.version]);
  expect(notesFor(conf.version, log)).toBeTruthy();
});
it("takes one version's notes, also with Windows line endings", () => {
  const two = "# x\r\n\r\n## 0.2.0\r\n\r\n- new\r\n\r\n## 0.1.0\r\n\r\n- old\r\n";
  expect([notesFor("0.2.0", two), notesFor("0.1.0", two), notesFor("0.1", two)]).toEqual(["- new", "- old", null]);
});
it("the app and the release recipe use the same downloads page", () => {
  const page = /DOWNLOADS: (\S+)/.exec(readFileSync(".github/workflows/release.yml", "utf8"))![1];
  expect(conf.plugins.updater.endpoints).toEqual([`https://github.com/${page}/releases/latest/download/latest.json`]);
  expect(latest({ version: "0.2.0", notes: "n", signature: "s", file: "a.exe", where: `https://github.com/${page}`, date: "d" }).platforms["windows-x86_64"].url).toBe(`https://github.com/${page}/releases/download/v0.2.0/a.exe`);
});
it("writes a licence shared by many libraries once, and lists ones without", () => {
  const text = collect([{ name: "a", version: "1" }, { name: "b", version: "2" }, { name: "c", version: "3", license: "MPL-2.0", repository: "https://c" }], (p: { name: string }) => (p.name === "c" ? [] : ["Same  text\n"]));
  expect(text.match(/Same {2}text/g)).toHaveLength(1);
  expect(text).toMatch(/a 1, b 2[\s\S]*c 3: MPL-2.0, https:\/\/c[\s\S]*crates.io\/crates\/c\/3/);
});
