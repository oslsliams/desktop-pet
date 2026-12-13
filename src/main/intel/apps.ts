// "Open Calculator": find an installed app by name and launch it.
// Only apps found by scanning the standard install folders can be opened; the name you typed
// (or a model proposed) is matched against that list, never passed to a shell or used as a path.
//   Mac:     .app bundles in /Applications, /System/Applications (and their Utilities), ~/Applications.
//            Launched with `/usr/bin/open -a <absolute bundle path>` via execFile (no shell).
//   Windows: Start-menu shortcuts (.lnk) for all users and you, plus built-in apps that only have
//            a URI (Calculator, Settings…). Launched by the app via shell.openPath / openExternal.
//            (Windows behaviour is written from Microsoft's docs; not yet run on Windows hardware.)
// No electron import: the launcher for Windows is passed in.
import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export interface AppEntry { name: string; target: string; kind: "bundle" | "shortcut" | "uri" | "exe" }

const key = (s: string) => s.toLowerCase().replace(/\.(app|lnk)$/, "").replace(/[^a-z0-9]+/g, "");

/** Spoken names → the app's real name. */
const ALIASES: Record<string, string[]> = {
  calculator: ["calc", "calculator app"],
  "system settings": ["settings", "system preferences", "preferences", "control panel"],
  "google chrome": ["chrome"],
  "visual studio code": ["vscode", "vs code", "code"],
  "microsoft edge": ["edge"],
  "microsoft word": ["word"],
  "microsoft excel": ["excel"],
  "microsoft powerpoint": ["powerpoint"],
  "microsoft teams": ["teams"],
  terminal: ["command line"],
  "activity monitor": ["task manager"],
  "file explorer": ["finder", "explorer", "files"],
  finder: ["files"],
  notes: ["note"],
  "quicktime player": ["quicktime"],
};

const WIN_URIS: AppEntry[] = [
  { name: "Calculator", target: "calculator:", kind: "uri" },
  { name: "Settings", target: "ms-settings:", kind: "uri" },
  { name: "Microsoft Store", target: "ms-windows-store:", kind: "uri" },
  { name: "Photos", target: "ms-photos:", kind: "uri" },
  { name: "Clock", target: "ms-clock:", kind: "uri" },
  { name: "Camera", target: "microsoft.windows.camera:", kind: "uri" },
];

function scanDir(dir: string, ext: string, depth: number, out: AppEntry[]) {
  let names: string[];
  try {
    names = fs.readdirSync(dir);
  } catch {
    return;
  }
  for (const n of names) {
    if (n.startsWith(".")) continue;
    const full = path.join(dir, n);
    if (n.toLowerCase().endsWith(ext)) {
      const name = n.slice(0, -ext.length);
      // Skip uninstallers and help links in the Start menu.
      if (/^(uninstall|readme|help|website|license)\b/i.test(name)) continue;
      out.push({ name, target: full, kind: ext === ".app" ? "bundle" : "shortcut" });
    } else if (depth > 0) {
      try {
        if (fs.statSync(full).isDirectory()) scanDir(full, ext, depth - 1, out);
      } catch {
        /* unreadable */
      }
    }
  }
}

export function scanApps(platform = process.platform, env = process.env, home = os.homedir()): AppEntry[] {
  const out: AppEntry[] = [];
  if (platform === "darwin") {
    for (const d of ["/Applications", "/System/Applications", path.join(home, "Applications")]) scanDir(d, ".app", 1, out);
    out.push({ name: "Finder", target: "/System/Library/CoreServices/Finder.app", kind: "bundle" });
  } else if (platform === "win32") {
    const roots = [env.ProgramData && path.join(env.ProgramData, "Microsoft", "Windows", "Start Menu", "Programs"), env.APPDATA && path.join(env.APPDATA, "Microsoft", "Windows", "Start Menu", "Programs")];
    for (const r of roots) if (r) scanDir(r, ".lnk", 3, out);
    out.push(...WIN_URIS);
    const sys = env.SystemRoot ?? "C:\\Windows";
    out.push({ name: "Notepad", target: path.join(sys, "System32", "notepad.exe"), kind: "exe" }, { name: "File Explorer", target: path.join(sys, "explorer.exe"), kind: "exe" });
  }
  // One entry per name (Start menu often has duplicates for all users and you).
  const seen = new Set<string>();
  return out.filter((a) => (seen.has(key(a.name)) ? false : (seen.add(key(a.name)), true)));
}

export type Match = { app: AppEntry } | { candidates: AppEntry[] } | null;

/** Best installed app for a spoken name. Pure. */
export function findApp(query: string, apps: AppEntry[]): Match {
  const q = key(query);
  if (!q) return null;
  const exact = apps.find((a) => key(a.name) === q);
  if (exact) return { app: exact };
  for (const [real, aliases] of Object.entries(ALIASES)) {
    if (aliases.some((al) => key(al) === q)) {
      const hit = apps.find((a) => key(a.name) === key(real));
      if (hit) return { app: hit };
    }
  }
  const prefix = apps.filter((a) => key(a.name).startsWith(q));
  if (prefix.length === 1) return { app: prefix[0] };
  // "spotify music" → Spotify; "word" → Microsoft Word
  const contains = apps.filter((a) => key(a.name).includes(q) || (q.length >= 4 && q.includes(key(a.name)) && key(a.name).length >= 4));
  if (contains.length === 1) return { app: contains[0] };
  const pool = prefix.length ? prefix : contains;
  return pool.length ? { candidates: pool.slice(0, 4) } : null;
}

const exec = (cmd: string, args: string[]) =>
  new Promise<string>((resolve, reject) => execFile(cmd, args, { timeout: 8000 }, (e, out) => (e ? reject(e) : resolve(String(out)))));

/** Mac: is an app with this bundle path running (and so the launch really worked)? */
async function macRunning(bundle: string): Promise<boolean> {
  try {
    const out = await exec("/usr/bin/lsappinfo", ["list"]);
    return out.includes(`bundle path="${bundle}"`);
  } catch {
    return false;
  }
}

export interface LaunchDeps {
  /** Windows: electron's shell.openPath (returns "" on success). */
  openPath?: (p: string) => Promise<string>;
  /** Windows URI apps: electron's shell.openExternal. */
  openExternal?: (uri: string) => Promise<void>;
}

/** Launch an entry that came from scanApps(). Resolves with whether it verifiably started. */
export async function launch(app: AppEntry, deps: LaunchDeps, platform = process.platform): Promise<{ ok: boolean; verified: boolean; error?: string }> {
  try {
    if (platform === "darwin" && app.kind === "bundle") {
      if (!path.isAbsolute(app.target) || !app.target.endsWith(".app")) return { ok: false, verified: false, error: "not an app bundle" };
      await exec("/usr/bin/open", ["-a", app.target]);
      for (let i = 0; i < 10; i++) {
        if (await macRunning(app.target)) return { ok: true, verified: true };
        await new Promise((r) => setTimeout(r, 300));
      }
      return { ok: true, verified: false };
    }
    if (platform === "win32") {
      if (app.kind === "uri") {
        if (!/^[a-z.-]+:$/.test(app.target) || !deps.openExternal) return { ok: false, verified: false, error: "can't open that here" };
        await deps.openExternal(app.target);
        return { ok: true, verified: false };
      }
      if (!deps.openPath) return { ok: false, verified: false, error: "can't open that here" };
      const err = await deps.openPath(app.target);
      return err ? { ok: false, verified: false, error: err } : { ok: true, verified: false };
    }
    return { ok: false, verified: false, error: "not supported on this system" };
  } catch (e) {
    return { ok: false, verified: false, error: (e as Error).message };
  }
}

/** Mac: names of the apps you have open right now (for saving a workspace). Windows: not yet. */
export async function runningApps(platform = process.platform): Promise<AppEntry[]> {
  if (platform !== "darwin") return [];
  const out = await exec("/usr/bin/lsappinfo", ["list"]).catch(() => "");
  return parseLsappinfo(out);
}

/** Foreground apps from `lsappinfo list` output, minus Finder and Kile himself. Pure. */
export function parseLsappinfo(out: string): AppEntry[] {
  const apps: AppEntry[] = [];
  for (const block of out.split(/\n(?=\s*\d+\) ")/)) {
    const name = /^\s*\d+\) "([^"]+)"/.exec(block)?.[1];
    const bundle = /bundle path="([^"]+\.app)"/.exec(block)?.[1];
    if (!name || !bundle || !/type="Foreground"/.test(block)) continue;
    if (/\/(CoreServices|PrivateFrameworks)\//.test(bundle) || /^(Desktop Pet|Electron)$/.test(name)) continue;
    apps.push({ name, target: bundle, kind: "bundle" });
  }
  return apps;
}
