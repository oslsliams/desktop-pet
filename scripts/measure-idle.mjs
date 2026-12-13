// Measures how much CPU and memory the app uses while it sits on the desktop.
// Runs the built app (npm run build first) with a throwaway profile, so the real save is never
// touched, and never stops any copy of the app it didn't start itself.
//
//   node scripts/measure-idle.mjs [--seconds=60] [--label=baseline] [--settings='{"assistant":{"enabled":false}}']
//
// Mac/Linux only (uses `ps`). Prints one JSON line: average CPU % (cumulative CPU time over wall
// time, summed over the app's processes) and peak resident memory in MB.
import { spawn, execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const seconds = Number(arg("seconds", "60"));
const label = arg("label", "run");
const extra = JSON.parse(arg("settings", "{}"));
const electron = path.resolve("node_modules/electron/dist/Electron.app/Contents/MacOS/Electron");
const profile = fs.mkdtempSync(path.join(os.tmpdir(), "kile-measure-"));
// No update checks, no AppleScript prompts for browsers, no stats question during the measurement.
const settings = { checkUpdates: false, watchActivity: false, usageStats: false, ...extra };
fs.writeFileSync(path.join(profile, "desktop-pet.json"), JSON.stringify({ settings }));

// Run the app as an app even when this script itself runs on Electron's Node (ELECTRON_RUN_AS_NODE).
const childEnv = Object.fromEntries(Object.entries(process.env).filter(([k]) => k !== "ELECTRON_RUN_AS_NODE"));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** cputime (s) and rss (MB) of `root` and everything it started. */
function tree(root) {
  const rows = execFileSync("ps", ["-axo", "pid=,ppid=,time=,rss="], { encoding: "utf8" })
    .trim().split("\n").map((l) => l.trim().split(/\s+/)).map(([pid, ppid, time, rss]) => ({ pid: +pid, ppid: +ppid, time, rss: +rss }));
  const ids = new Set([root]);
  for (let grew = true; grew; ) {
    grew = false;
    for (const r of rows) if (!ids.has(r.pid) && ids.has(r.ppid)) (ids.add(r.pid), (grew = true));
  }
  const mine = rows.filter((r) => ids.has(r.pid));
  return { cpu: mine.reduce((n, r) => n + parseTime(r.time), 0), rss: mine.reduce((n, r) => n + r.rss, 0) / 1024, procs: mine.length };
}
// `ps` time is [[dd-]hh:]mm:ss.cc
function parseTime(t) {
  const [main, cc = "0"] = t.split(".");
  const parts = main.replace("-", ":").split(":").map(Number);
  let s = 0;
  for (const p of parts) s = s * 60 + p;
  return s + Number(cc) / 100;
}

async function run(secs, measure) {
  const child = spawn(electron, [".", `--profile=${profile}`], { stdio: "ignore", env: childEnv });
  await wait(15_000); // start-up and first-run drawing don't count
  const a = tree(child.pid);
  const t0 = Date.now();
  let peak = a.rss;
  if (measure) {
    while (Date.now() - t0 < secs * 1000) {
      await wait(2000);
      peak = Math.max(peak, tree(child.pid).rss);
    }
  }
  const b = tree(child.pid);
  child.kill("SIGTERM");
  await wait(3000);
  return { cpuPercent: +((100 * (b.cpu - a.cpu)) / ((Date.now() - 3000 - t0) / 1000)).toFixed(2), peakMB: Math.round(peak), procs: b.procs };
}

await run(0, false); // first launch draws the character; measure the second one
const r = await run(seconds, true);
console.log(JSON.stringify({ label, seconds, ...r, settings: extra, at: new Date().toISOString(), host: `${os.platform()} ${os.release()} ${os.arch()}` }));
fs.rmSync(profile, { recursive: true, force: true });
