// npm run check-logs: plays every pull in data/logs/ through PPDP's rules. Everything in them
// really happened, so each skill PPDP refuses points to a rule that's wrong, or something it can't see.
// npm run check-logs -- RPR : one job, with every refusal and when it happened.
import { readdirSync, readFileSync } from "node:fs";
import { createServer } from "vite";

const only = process.argv[2]?.toUpperCase(), dir = process.env.LOGS ?? "data/logs";
const server = await createServer({ server: { middlewareMode: true }, appType: "custom", logLevel: "error", optimizeDeps: { noDiscovery: true } });
try {
  const load = (p) => server.ssrLoadModule(p);
  const { JOBS, jobAt, withRealLevel, DEFAULT_GEAR, defaultGear, gearFor, GEAR_LIBRARY } = await load("/src/data.ts"), { playLog } = await load("/src/logRow.ts"), { syncedSet, syncLevel } = await load("/src/engine/gear.ts"), { formatTime } = await load("/src/engine/simulate.ts"), { recastWithSpeed, levelOf } = await load("/src/engine/damage.ts");
  const seen = new Set(), pulls = [];
  for (const f of readdirSync(dir).filter((x) => x.endsWith(".json"))) for (const { fight: raw, jobs } of JSON.parse(readFileSync(`${dir}/${f}`, "utf8")).reports ?? []) for (const report of jobs ?? []) {
    const fight = withRealLevel(raw);
    const job = Object.values(JOBS).find((j) => j.logName === report.job), key = `${fight.id} ${report.job}`;
    if (!job || seen.has(key) || (only && job.job !== only)) continue;
    seen.add(key); pulls.push({ job, fight, report });
  }
  let uses = 0, refused = 0;
  for (const job of Object.values(JOBS)) {
    const mine = pulls.filter((p) => p.job === job), by = new Map();
    if (!mine.length) continue;
    let n = 0;
    for (const { fight, report } of mine) {
      // A fight with no item level, such as a dummy, uses the job's usual set.
      const at = jobAt(job.job, fight.levelSync), lib = GEAR_LIBRARY[job.job], id = fight.levelSync < 100 ? gearFor(job.job, fight) : defaultGear(job.job, "umad");
      const usual = DEFAULT_GEAR.find((g) => g.id === id), gear = fight.levelSync < 100 ? syncedSet(lib, at, usual, syncLevel(lib, fight)) : usual;
      // Logs don't show gear. When much of the pull is too fast for the usual set, they had more speed: the least that fits.
      const play = (skillSpeed) => playLog({ job: at, fight, gear: { ...gear, stats: { ...gear.stats, skillSpeed } } }, report), tooFast = (r) => r.sim.steps.filter((x) => x.earlyMs > 150).length / r.sim.steps.length;
      let played = play(gear.stats.skillSpeed), speed = gear.stats.skillSpeed;
      if (tooFast(played) > 0.05) { for (let most = speed + 2000; speed < most && tooFast(played) > 0.01; speed += 40) played = play(speed + 40); if (only) console.log(`\nNeeds about ${speed} speed, ${((recastWithSpeed(2500, speed, 0, levelOf(at))) / 1000).toFixed(2)}s`); }
      const { sim, log, gcdMs } = played;
      n += sim.steps.length;
      if (only) console.log(`\n${fight.id} GCD ${(gcdMs / 1000).toFixed(2)}s. Before the pull: ${log.before.join(", ") || "nothing"}. Left out: ${Object.entries(log.skipped).map(([k, v]) => `${k} x${v}`).join(", ")}`);
      for (const s of sim.steps) {
        const all = [...(s.disagrees ?? []).map((d) => d.text), ...(s.problem ? [s.problem.text] : []), ...(s.earlyMs > 150 ? [`${s.actionId} pressed too early${only ? ` by ${(s.earlyMs / 1000).toFixed(2)}s` : ""}`] : [])];
        for (const text of all) {
          if (only) console.log(`  ${formatTime(s.pressMs, 2)} ${text}`);
          const k = text.replace(/another [\d.]+s/, "another …s").replace(/have [\d.,]+/, "have …");
          by.set(k, (by.get(k) ?? 0) + 1); refused++;
        }
      }
    }
    uses += n;
    console.log(`\n${job.name}: ${mine.length} pulls, ${n} uses, ${[...by.values()].reduce((a, b) => a + b, 0)} refused`);
    for (const [k, v] of [...by].sort((a, b) => b[1] - a[1]).slice(0, only ? 100 : 14)) console.log(`  ${String(v).padStart(4)}  ${k}`);
  }
  console.log(`\nAll: ${uses} uses, ${refused} refused`);
} finally { await server.close(); }
