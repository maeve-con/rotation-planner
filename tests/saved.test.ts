// What people saved with an older version has to open in every later one, with nothing missing.
// tests/saved/<version>/ holds one of everything that version could save. Never change or delete those
// files: if this fails, fix the app. Add a folder when something new can be saved.
import { readdirSync, readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { FightSchema, GearSetSchema, PlanSchema, PullsSchema } from "../src/engine/types";

const KINDS = { plan: PlanSchema, fight: FightSchema, gear: GearSetSchema, pulls: PullsSchema };
for (const version of readdirSync("tests/saved")) {
  const files = readdirSync(`tests/saved/${version}`);
  it(`has one of everything from ${version}`, () => {
    for (const kind of Object.keys(KINDS)) expect(files.some((f) => f.startsWith(kind))).toBe(true);
  });
  for (const file of files) it(`opens ${version}/${file}`, () => {
    const saved = JSON.parse(readFileSync(`tests/saved/${version}/${file}`, "utf8"));
    expect(KINDS[file.split(/[-.]/)[0] as keyof typeof KINDS].parse(saved)).toEqual(saved);
  });
}
