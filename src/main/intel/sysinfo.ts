// Real system facts for "how much battery?" and friends. Read with Node's `os` module and two
// fixed, argument-free commands (Mac: `pmset -g batt`; Windows: one fixed PowerShell CIM query),
// run with execFile (no shell). Nothing here comes from chat text or a model.
// No electron import: tested in plain Node.
import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";

export interface Battery { percent: number; charging: boolean; plugged: boolean; minutesLeft: number | null }
export interface SystemFacts {
  battery?: Battery | null; // null = no battery (desktop)
  cpu?: { model: string; cores: number; loadPercent: number };
  /** usedGB is what apps and the system really hold (as Activity Monitor counts it), not file cache. */
  memory?: { totalGB: number; usedGB: number; usedPercent: number; kileMB?: number };
  disk?: { totalGB: number; freeGB: number };
  uptime?: { hours: number };
  os?: { name: string; version: string; arch: string };
}

const run = (cmd: string, args: string[], timeout = 4000) =>
  new Promise<string>((resolve, reject) => execFile(cmd, args, { timeout, windowsHide: true, maxBuffer: 256 * 1024 }, (e, out) => (e ? reject(e) : resolve(String(out)))));

/** Parses `pmset -g batt`. Pure. */
export function parsePmset(out: string): Battery | null {
  const m = /(\d{1,3})%;\s*([a-zA-Z ]+?);\s*(?:(\d+):(\d{2}) remaining|\(no estimate\)|[^\n]*)/.exec(out);
  if (!m) return null;
  const state = m[2].trim().toLowerCase();
  return {
    percent: Math.min(100, +m[1]),
    charging: state === "charging",
    plugged: /AC Power/.test(out) || state === "charged" || state === "finishing charge",
    minutesLeft: m[3] ? +m[3] * 60 + +m[4] : null,
  };
}

/** Parses the JSON from the Windows CIM battery query. Pure. */
export function parseWinBattery(json: string): Battery | null {
  let data: unknown;
  try {
    data = JSON.parse(json || "null");
  } catch {
    return null;
  }
  const b = (Array.isArray(data) ? data[0] : data) as { EstimatedChargeRemaining?: number; BatteryStatus?: number; EstimatedRunTime?: number } | null;
  if (!b || typeof b.EstimatedChargeRemaining !== "number") return null;
  // BatteryStatus 2 = on AC; 6-9 = charging. EstimatedRunTime 71582788 means "unknown/plugged in".
  const status = b.BatteryStatus ?? 0;
  const plugged = status === 2 || (status >= 6 && status <= 9);
  return {
    percent: Math.min(100, b.EstimatedChargeRemaining),
    charging: status >= 6 && status <= 9,
    plugged,
    minutesLeft: b.EstimatedRunTime && b.EstimatedRunTime < 100_000 && !plugged ? b.EstimatedRunTime : null,
  };
}

export async function battery(platform = process.platform): Promise<Battery | null> {
  if (platform === "darwin") {
    const out = await run("/usr/bin/pmset", ["-g", "batt"]);
    if (!/InternalBattery/.test(out)) return null;
    return parsePmset(out);
  }
  if (platform === "win32") {
    const ps = "Get-CimInstance -ClassName Win32_Battery | Select-Object EstimatedChargeRemaining,BatteryStatus,EstimatedRunTime | ConvertTo-Json -Compress";
    const out = await run("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", ps], 8000);
    return parseWinBattery(out.trim());
  }
  return null;
}

/**
 * Memory in use from `vm_stat`, counted like Activity Monitor's "Memory Used": app memory
 * (anonymous minus purgeable) + wired + compressed. Cached files don't count: macOS frees them
 * the moment an app needs room. Returns bytes, or null if the output isn't recognised. Pure.
 */
export function parseVmStat(out: string): number | null {
  const page = +(/page size of (\d+) bytes/.exec(out)?.[1] ?? 0);
  const n = (label: string) => {
    const m = new RegExp(`^${label}:\\s+(\\d+)\\.`, "m").exec(out);
    return m ? +m[1] : null;
  };
  const anon = n("Anonymous pages"), wired = n("Pages wired down"), comp = n("Pages occupied by compressor");
  if (!page || anon == null || wired == null || comp == null) return null;
  return (Math.max(0, anon - (n("Pages purgeable") ?? 0)) + wired + comp) * page;
}

async function memoryUsed(total: number): Promise<number> {
  if (process.platform === "darwin") {
    const used = parseVmStat(await run("/usr/bin/vm_stat", []).catch(() => ""));
    if (used != null && used > 0 && used <= total) return used;
  }
  // Windows' freemem is already "available" (cache counts as free); elsewhere it's the best we have.
  return total - os.freemem();
}

/** Parses one `footprint -p <pid>` report into MB (what Activity Monitor shows as Memory). Pure. */
export function parseFootprint(out: string): number | null {
  const m = /Footprint:\s+([\d.]+)\s*(KB|MB|GB)/.exec(out);
  if (!m) return null;
  return +m[1] * (m[2] === "GB" ? 1024 : m[2] === "KB" ? 1 / 1024 : 1);
}

/**
 * Kile's own memory across his processes, counted like Activity Monitor (shared system code
 * isn't counted). Mac: `footprint` per process. Windows: private bytes. Elsewhere: working set.
 */
export async function ownMemoryMB(procs: { pid: number; workingSetKB: number; privateKB?: number }[], platform = process.platform): Promise<number> {
  if (platform === "darwin") {
    const each = await Promise.all(procs.map((p) => run("/usr/bin/footprint", ["-p", String(p.pid)]).then(parseFootprint, () => null)));
    if (each.every((x) => x != null)) return (each as number[]).reduce((a, b) => a + b, 0);
  }
  return procs.reduce((a, p) => a + (platform === "win32" && p.privateKB ? p.privateKB : p.workingSetKB), 0) / 1024;
}

/** CPU load over a short window (0–100), from os.cpus() tick counters. */
export async function cpuLoad(ms = 400): Promise<number> {
  const snap = () => os.cpus().map((c) => ({ idle: c.times.idle, total: Object.values(c.times).reduce((a, b) => a + b, 0) }));
  const a = snap();
  await new Promise((r) => setTimeout(r, ms));
  const b = snap();
  let idle = 0, total = 0;
  b.forEach((x, i) => ((idle += x.idle - a[i].idle), (total += x.total - a[i].total)));
  return total > 0 ? Math.round(100 * (1 - idle / total)) : 0;
}

export async function disk(dir = os.homedir()): Promise<{ totalGB: number; freeGB: number } | undefined> {
  try {
    const s = await fs.promises.statfs(dir);
    return { totalGB: (s.blocks * s.bsize) / 1e9, freeGB: (s.bavail * s.bsize) / 1e9 };
  } catch {
    return undefined;
  }
}

function osName(platform: string, release: string): { name: string; version: string } {
  if (platform === "darwin") {
    // Darwin 25 → macOS 26, 24 → 15, 23 → 14 … (Apple's numbering jumped from 15 to 26 in 2025.)
    const major = +release.split(".")[0];
    const mac = major >= 25 ? major + 1 : major - 9;
    return { name: "macOS", version: String(mac) };
  }
  if (platform === "win32") return { name: "Windows", version: +(release.split(".")[2] ?? 0) >= 22000 ? "11" : "10" };
  return { name: platform, version: release };
}

/** selfMB: Kile's own memory across all his processes (passed in by the app; no electron here). */
export async function facts(topic: string, selfMB?: () => Promise<number>): Promise<SystemFacts> {
  const all = topic === "all";
  const out: SystemFacts = {};
  if (topic === "battery" || all) out.battery = await battery().catch(() => undefined);
  if (topic === "cpu" || all) out.cpu = { model: os.cpus()[0]?.model?.trim() ?? "unknown", cores: os.cpus().length, loadPercent: await cpuLoad() };
  if (topic === "memory" || all) {
    const total = os.totalmem(), used = await memoryUsed(total);
    out.memory = { totalGB: total / 1e9, usedGB: used / 1e9, usedPercent: Math.round((100 * used) / total) };
    const mine = await selfMB?.().catch(() => 0);
    if (mine && mine > 0) out.memory.kileMB = Math.round(mine);
  }
  if (topic === "disk" || all) out.disk = await disk();
  if (topic === "uptime" || all) out.uptime = { hours: os.uptime() / 3600 };
  if (topic === "os" || all) out.os = { ...osName(process.platform, os.release()), arch: os.arch() };
  return out;
}

const gb = (n: number) => (n >= 100 ? `${Math.round(n)} GB` : `${n.toFixed(1)} GB`);

/** Plain sentences from real numbers. Pure. */
export function describeFacts(f: SystemFacts): string {
  const parts: string[] = [];
  if (f.battery === null) parts.push("No battery here: you're on mains power.");
  else if (f.battery) {
    const b = f.battery;
    const m = b.minutesLeft;
    const dur = m == null ? "" : m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`;
    // Plugged in but not charging (full or held at a limit): a time estimate means nothing.
    const left = m != null && (b.charging || !b.plugged) && m > 0 ? ` About ${dur} ${b.charging ? "until full" : "left"}.` : "";
    parts.push(`Battery is at ${b.percent}%${b.charging ? " and charging" : b.plugged ? ", plugged in" : ", on battery"}.${left}`);
  } else if ("battery" in f) parts.push("I couldn't read the battery just now.");
  if (f.cpu) parts.push(`CPU: ${f.cpu.model}, ${f.cpu.cores} cores, ${f.cpu.loadPercent}% busy right now.`);
  if (f.memory) {
    const m = f.memory;
    parts.push(`Memory: ${gb(m.usedGB)} of ${gb(m.totalGB)} used by apps and the system (${m.usedPercent}%)${m.kileMB ? `, ${m.kileMB} MB of it by me` : ""}.`);
  }
  if (f.disk) parts.push(`Disk: ${gb(f.disk.freeGB)} free of ${gb(f.disk.totalGB)}.`);
  if (f.uptime) parts.push(`On for ${f.uptime.hours >= 48 ? `${Math.round(f.uptime.hours / 24)} days` : `${f.uptime.hours.toFixed(1)} hours`} since the last restart.`);
  if (f.os) parts.push(`${f.os.name} ${f.os.version} (${f.os.arch}).`);
  return parts.join(" ") || "I couldn't read that.";
}
