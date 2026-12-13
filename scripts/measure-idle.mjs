// Measures what the app costs on the desktop: startup time, CPU and memory.
// Runs the built app (npm run build first) with a throwaway profile, so the real save is never
// touched, and never stops any copy of the app it didn't start itself.
//
//   node scripts/measure-idle.mjs [--seconds=60] [--label=x] [--mode=idle|parkour] [--settings='{"walking":false}']
//
// mode=idle     the pet is left alone (with walking on he wanders and does his own runs/climbs)
// mode=parkour  he's asked to "run around" every 5 s through the chat, so he keeps doing runs
// startupMs     launch → the pet's sprite is drawn (second launch; the first draws the character)
// cpuPercent    CPU time of all the app's processes ÷ wall time over the window (100 = one core)
// Mac/Linux only (uses `ps`). Prints one JSON line.
import { spawn, execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const seconds = Number(arg("seconds", "60"));
const label = arg("label", "run");
const mode = arg("mode", "idle");
const extra = JSON.parse(arg("settings", "{}"));
const PORT = 9400 + Math.floor(Math.random() * 400);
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

async function petPage() {
  for (let i = 0; i < 400; i++) {
    try {
      const t = (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()).find((x) => x.type === "page" && x.url.endsWith("#pet"));
      if (t) return t;
    } catch {
      /* not up yet */
    }
    await wait(50);
  }
  throw new Error("pet window never appeared");
}
async function connect(url) {
  const ws = new WebSocket(url);
  await new Promise((r) => ws.addEventListener("open", r, { once: true }));
  let id = 0;
  const pending = new Map();
  ws.addEventListener("message", (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) (pending.get(m.id)(m), pending.delete(m.id));
  });
  const js = (expr) => new Promise((r) => (pending.set(++id, (m) => r(m.result?.result?.value)), ws.send(JSON.stringify({ id, method: "Runtime.evaluate", params: { expression: expr, returnByValue: true } }))));
  return { js, close: () => ws.close() };
}
const quit = (child) => new Promise((r) => (child.exitCode !== null ? r() : (child.once("exit", r), child.kill("SIGTERM"))));

async function run(measure) {
  const t0 = Date.now();
  const child = spawn(electron, [".", `--profile=${profile}`, `--remote-debugging-port=${PORT}`], { stdio: "ignore", env: childEnv });
  const page = await connect((await petPage()).webSocketDebuggerUrl);
  let startupMs = null;
  for (let i = 0; i < 800; i++) {
    if (await page.js(`!!document.querySelector(".sprite")?.style.backgroundImage`)) {
      startupMs = Date.now() - t0;
      break;
    }
    await wait(25);
  }
  if (!measure) {
    await wait(8000); // let the first launch finish drawing the character
    page.close();
    await quit(child);
    await wait(1000);
    return null;
  }
  await wait(15_000); // settle
  const a = tree(child.pid);
  const start = Date.now();
  let peak = a.rss;
  let lastRun = 0;
  while (Date.now() - start < seconds * 1000) {
    if (mode === "parkour" && Date.now() - lastRun > 5000) {
      lastRun = Date.now();
      await page.js(`window.pet.chatAsk("run around")`);
    }
    await wait(1000);
    peak = Math.max(peak, tree(child.pid).rss);
  }
  const b = tree(child.pid);
  const wall = (Date.now() - start) / 1000;
  page.close();
  await quit(child);
  return { startupMs, cpuPercent: +((100 * (b.cpu - a.cpu)) / wall).toFixed(2), peakMB: Math.round(peak), procs: b.procs };
}

await run(false); // first launch draws the character; measure the second one
const r = await run(true);
console.log(JSON.stringify({ label, mode, seconds, ...r, settings: extra, at: new Date().toISOString(), host: `${os.platform()} ${os.release()} ${os.arch()}` }));
fs.rmSync(profile, { recursive: true, force: true });
