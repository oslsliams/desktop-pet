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
  memory?: { totalGB: number; freeGB: number; usedPercent: number };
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

export async function facts(topic: string): Promise<SystemFacts> {
  const all = topic === "all";
  const out: SystemFacts = {};
  if (topic === "battery" || all) out.battery = await battery().catch(() => undefined);
  if (topic === "cpu" || all) out.cpu = { model: os.cpus()[0]?.model?.trim() ?? "unknown", cores: os.cpus().length, loadPercent: await cpuLoad() };
  if (topic === "memory" || all) {
    const total = os.totalmem(), free = os.freemem();
    out.memory = { totalGB: total / 1e9, freeGB: free / 1e9, usedPercent: Math.round(100 * (1 - free / total)) };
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
  if (f.memory) parts.push(`Memory: ${gb(f.memory.totalGB - f.memory.freeGB)} of ${gb(f.memory.totalGB)} in use (${f.memory.usedPercent}%).`);
  if (f.disk) parts.push(`Disk: ${gb(f.disk.freeGB)} free of ${gb(f.disk.totalGB)}.`);
  if (f.uptime) parts.push(`On for ${f.uptime.hours >= 48 ? `${Math.round(f.uptime.hours / 24)} days` : `${f.uptime.hours.toFixed(1)} hours`} since the last restart.`);
  if (f.os) parts.push(`${f.os.name} ${f.os.version} (${f.os.arch}).`);
  return parts.join(" ") || "I couldn't read that.";
}
