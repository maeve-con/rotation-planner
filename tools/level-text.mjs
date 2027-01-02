// What each skill's description says at a lower level. The English tables only have level 100 since
// patch 7.4, so the wording comes from patch 7.35 and the numbers from the Korean tables, which still
// have every level and are kept up to date. Where the two disagree, the Korean numbers win.
import { get, parseCsv, root } from "./sources.mjs";
import { join } from "node:path";

const source = (id, url) => ({ id: `level-text/${id}`, url, file: join(root, ".cache", "tables", `levels-${id}.csv`) });
export const LEVEL_TEXT = [
  { ...source("wording", "https://raw.githubusercontent.com/xivapi/ffxiv-datamining/a9b1180/csv/ActionTransient.csv"), fixed: true },
  source("numbers", "https://raw.githubusercontent.com/Ra-Workspace/ffxiv-datamining-ko/master/csv/ActionTransient.csv"),
];
/** The game's number for each job. */
export const JOB_ID = { PLD: 19, MNK: 20, WAR: 21, DRG: 22, BRD: 23, WHM: 24, BLM: 25, SMN: 27, SCH: 28, NIN: 30, MCH: 31, DRK: 32, AST: 33, SAM: 34, RDM: 35, GNB: 37, DNC: 38, RPR: 39, SGE: 40, VPR: 41, PCT: 42 };

/** Works out the game's <If(...)>...<Else/>...</If> for one job at one level. */
export function evaluate(text, jobId, level) {
  let i = 0;
  const value = (x) => { const p = /^PlayerParameter\((\d+)\)$/.exec(x.trim())?.[1]; return p === undefined ? +x : p === "68" ? jobId : p === "72" ? level : 0; };
  const holds = (c) => {
    const [, op, a, b] = /^(\w+)\((.*),([^,]*)\)$/.exec(c), x = value(a), y = value(b);
    return { Equal: x === y, NotEqual: x !== y, GreaterThanOrEqualTo: x >= y, GreaterThan: x > y, LessThan: x < y, LessThanOrEqualTo: x <= y }[op];
  };
  const read = () => {
    let out = "";
    while (i < text.length && !text.startsWith("<Else/>", i) && !text.startsWith("</If>", i)) {
      if (!text.startsWith("<If(", i)) { out += text[i++]; continue; }
      let depth = 0, j = i + 3;
      for (; ; j++) { if (text[j] === "(") depth++; else if (text[j] === ")" && !--depth) break; }
      const yes = holds(text.slice(i + 4, j));
      i = j + 2;
      const a = read(); let b = "";
      if (text.startsWith("<Else/>", i)) { i += 7; b = read(); }
      i += 5;
      out += yes ? a : b;
    }
    return out;
  };
  return read().replace(/<UI(Foreground|Glow)>[^<]*<\/UI\1>/g, "").replace(/<[^<>]*>/g, "").trim();
}

const numbers = (s) => s.replace(/(\d),(\d{3})/g, "$1$2").match(/\d+/g) ?? [];
/** Changes that can't be matched up by what's left over. [7.35, now], in the order they come in the English text. */
const BY_HAND = {
  // Steel Maw and Reaving Maw: 20 more each, and the bonus is still 100.
  34614: [["100", "120"], ["120", "140"], ["100", "100"]], 34615: [["100", "120"], ["120", "140"], ["100", "100"]],
  // Sonic Break: a stronger first hit and damage over time.
  16153: [["300", "340"], ["60", "120"], ["30", "15"]],
  // Double Down: 2 cartridges again.
  25760: [["1200", "1000"], ["1", "2"]],
  // Embolden: 10% for your own spells instead of 5%.
  7520: [["5", "10"]],
  // Brotherhood and Manafication: only the wording changed.
  7396: [], 7521: [],
};
/** The English text with today's numbers in it. `off`: filled with what couldn't be matched. */
export function merge(id, english, korean, off = []) {
  const en = english.replace(/(\d),(\d{3})/g, "$1$2"), mine = numbers(en), theirs = numbers(korean);
  const extra = (a, b) => { const left = [...b]; return a.filter((x) => { const at = left.indexOf(x); if (at < 0) return true; left.splice(at, 1); return false; }); };
  // Small numbers are mostly counts, which one language writes as a word.
  const old = extra(mine, theirs).filter((n) => +n > 4), now = extra(theirs, mine).filter((n) => +n > 4);
  const swaps = BY_HAND[id] ?? (old.length === now.length ? old.map((o, i) => [o, now[i]]) : old.length && now.length ? null : []);
  if (!swaps) { off.push(`${id}: ${old.join()} in English, ${now.join()} in Korean`); return en; }
  const todo = [...swaps];
  return todo.length ? en.replace(/\d+/g, (n) => { const at = todo.findIndex(([o]) => o === n); return at < 0 ? n : todo.splice(at, 1)[0][1]; }) : en;
}

/** The Korean file has one more line on top. */
const texts = (csv) => new Map(parseCsv(csv.slice(csv.indexOf("#,Description"))).map((r) => [r("#"), r("Description")]));
let loaded;
/** Every skill's text for one job at one level. */
export async function levelTexts(job, level, off) {
  loaded ??= Promise.all(LEVEL_TEXT.map(async (s) => texts(await get(s))));
  const [words, nums] = await loaded, id = JOB_ID[job];
  return { get: (action) => { const w = words.get(action), n = nums.get(action); return w === undefined ? undefined : n === undefined ? evaluate(w, id, level) : merge(action, evaluate(w, id, level), evaluate(n, id, level), off); } };
}
