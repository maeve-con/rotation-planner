import { expect, it } from "vitest";
import { JOBS, PRESET_FIGHTS } from "../src/data";
import { check } from "../tools/check-jobs.mjs";
import { words } from "../tools/check-xivapi.mjs";
import { parseCsv, timelineSource } from "../tools/sources.mjs";
import { unroll } from "../tools/template.mjs";

const row = (o: Record<string, string>) => (k: string) => o[k];
it("the job check finds what's wrong", () => {
  const a = JOBS.WAR!.actions.find((x) => x.id === "maim")!;
  const game = { "#": "37", Name: "Maim", Icon: "255", Recast100ms: "25", Cast100ms: "0", MaxCharges: "0", PreservesCombo: "False", ActionCombo: "31", ClassJobLevel: "4", Range: "-1", EffectRange: "0", ActionCategory: "3", CooldownGroup: "58", AdditionalCooldownGroup: "0", PrimaryCostType: "0" };
  const text = "Delivers an attack with a potency of 190.\n**Combo Action:** **Heavy Swing**\n**Combo Potency:** 340\n**Combo Bonus:** Increases Beast Gauge by 10";
  const run = (g: object, t: string) => check({ ...JOBS.WAR!, actions: [a, JOBS.WAR!.actions[0]!] }, new Map([["37", row({ ...game, ...g })], ["31", row({ ...game, Name: "Heavy Swing", Icon: "260", ClassJobLevel: "1" })]]), new Map([["37", t], ["31", "a potency of 240"]]));
  expect(run({}, text)).toEqual([]);
  expect(run({ ClassJobLevel: "9", Range: "15" }, text.replace("by 10", "by 20"))).toEqual(["Maim: level is 4, the game says 9", "Maim: range is 3, the game says 15", "Maim: beast gained is 10, the game says 20"]);
  expect(run({ Icon: "9", ActionCombo: "5" }, text.replace("Heavy Swing", "Fast Blade").replace("190", "1,190").replace("340", "360"))).toEqual(["Maim: icon is 255, the game says 9", "Maim: combo is Heavy Swing, the game says Fast Blade", "Maim: potency is 190, the game says 1190", "Maim: combo potency is 340, the game says 360"]);
});
it("XIVAPI's way of writing a description counts as the same", () => { expect(words("**Duration:** 15s\n※ Up to 1,000.")).toBe(words("Duration: <span>15s</span> ※Up to 1000.")); });
it("reads the game's tables, quotes and line breaks included", () => {
  const r = parseCsv('\ufeff#,Text\n1,"a, ""b""\nc"\n')[0]!;
  expect(r("Text")).toBe('a, "b"\nc');
  expect(() => r("Gone")).toThrow(/no column "Gone"/);
});
it("only takes cactbot timelines", () => { for (const p of ["../x.txt", "07-dt/ultimate/../../x.txt", "https://evil.example/x.txt"]) expect(() => timelineSource(p)).toThrow(); });
it("puts the parts of a jumping timeline on one clock", () => {
  const lines = [5, 12, 40, 100, 103, 110].map((t) => ({ t: t * 1000 }));
  expect(unroll(lines, [[10, 20], [100, 105]]).map((l: { t: number }) => l.t / 1000)).toEqual([12, 20, 23]);
});
it("UCoB: Bahamut's windows match the log it was built from", () => {
  const f = PRESET_FIGHTS.find((x) => x.id === "ucob")!, p3 = f.phases[2]!;
  const mine = f.targets.find((t) => t.id === "bahamut-prime")!.targetable.filter((w) => w.startMs < p3.endMs).map((w) => [w.startMs - p3.startMs, w.endMs - p3.startMs]);
  const log = [[0, 23.4], [34.9, 64.6], [81.1, 115.7], [132.2, 168], [195.6, 229.2], [248.5, 286.2]];
  expect(mine).toHaveLength(6);
  mine.forEach((w, i) => w.forEach((t, k) => expect(Math.abs(t / 1000 - log[i]![k]!)).toBeLessThan(1.5)));
  expect([f.levelSync, f.itemLevelSync]).toEqual([70, 345]);
});
