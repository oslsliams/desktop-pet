// Reads what's in front, only when asked (no polling of its own).
// Mac: the front browser's current tab (URL + title) through AppleScript. macOS asks
//   the user once per browser ("Desktop Pet wants to control Google Chrome").
//   We only ever ask the browser that is already in front, so it is never launched.
// Windows: the foreground window's process name and title, through one small
//   PowerShell process started on demand that quits after 5 idle minutes.
// Nothing read here is stored or logged; callers turn it into a category straight away.
import { execFile, spawn, type ChildProcessByStdio } from "node:child_process";
import type { Readable, Writable } from "node:stream";
import type { TabInfo } from "../shared/activity";

const CHROMIUM = /^(google chrome|google chrome canary|chromium|microsoft edge|brave browser|vivaldi)$/i;

function scriptFor(app: string): string | null {
  const a = app.replace(/"/g, "");
  if (CHROMIUM.test(app))
    return `tell application "${a}"
  if (count of windows) is 0 then return ""
  set w to front window
  return (mode of w) & linefeed & (URL of active tab of w) & linefeed & (title of active tab of w)
end tell`;
  if (/^safari( technology preview)?$/i.test(app))
    return `tell application "${a}"
  if (count of documents) is 0 then return ""
  return "normal" & linefeed & (URL of front document) & linefeed & (name of front document)
end tell`;
  if (/^arc$/i.test(app))
    return `tell application "Arc"
  if (count of windows) is 0 then return ""
  set m to "normal"
  try
    if incognito of front window then set m to "incognito"
  end try
  return m & linefeed & (URL of active tab of front window) & linefeed & (title of active tab of front window)
end tell`;
  return null;
}

/** Browsers that refused (the user said no to the macOS prompt): don't ask again this run. */
const refused = new Set<string>();

export function macTab(app: string): Promise<TabInfo | null> {
  const script = scriptFor(app);
  if (!script || refused.has(app)) return Promise.resolve(null);
  return new Promise((resolve) => {
    execFile("osascript", ["-e", script], { timeout: 2500 }, (err, stdout, stderr) => {
      if (err) {
        // -1743: not allowed to send Apple events. -1728/-600: no window / not running.
        if (/-1743|not allowed/i.test(String(stderr) + String(err.message))) refused.add(app);
        return resolve(null);
      }
      const [mode, url, ...title] = stdout.replace(/\n$/, "").split("\n");
      if (!url) return resolve(null);
      resolve({ incognito: /incognito/i.test(mode ?? ""), url, title: title.join(" ") });
    });
  });
}

export const tabsRefused = () => [...refused];

// ---------------------------------------------------------------- Windows

const PS = `
Add-Type @"
using System; using System.Runtime.InteropServices; using System.Text;
public static class PetFg {
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
}
"@
while ($true) {
  $l = [Console]::In.ReadLine(); if ($l -eq $null) { break }
  $h = [PetFg]::GetForegroundWindow(); $sb = New-Object System.Text.StringBuilder 512
  [void][PetFg]::GetWindowText($h, $sb, 512); $p = [uint32]0; [void][PetFg]::GetWindowThreadProcessId($h, [ref]$p)
  $n = ''; try { $n = (Get-Process -Id $p -ErrorAction Stop).ProcessName } catch {}
  [Console]::Out.WriteLine((@{ app = $n; title = $sb.ToString() } | ConvertTo-Json -Compress)); [Console]::Out.Flush()
}`;

let ps: ChildProcessByStdio<Writable, Readable, null> | null = null;
let psIdle: NodeJS.Timeout | null = null;
let waiting: ((v: { app: string; title: string } | null) => void)[] = [];

function startPs() {
  const encoded = Buffer.from(PS, "utf16le").toString("base64");
  const p = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-EncodedCommand", encoded], {
    stdio: ["pipe", "pipe", "ignore"],
    windowsHide: true,
  });
  let buf = "";
  p.stdout.on("data", (d: Buffer) => {
    buf += d.toString("utf8");
    let i;
    while ((i = buf.indexOf("\n")) >= 0) {
      const lineText = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      const done = waiting.shift();
      try {
        done?.(JSON.parse(lineText));
      } catch {
        done?.(null);
      }
    }
  });
  const gone = () => {
    if (ps === p) ps = null;
    for (const w of waiting.splice(0)) w(null);
  };
  p.on("exit", gone);
  p.on("error", gone);
  p.stdin.on("error", () => p.kill());
  ps = p;
}

/** Foreground window on Windows: process name (e.g. "chrome") and window title. */
export function winForeground(): Promise<{ app: string; title: string } | null> {
  if (process.platform !== "win32") return Promise.resolve(null);
  if (!ps) {
    try {
      startPs();
    } catch {
      return Promise.resolve(null);
    }
  }
  if (psIdle) clearTimeout(psIdle);
  psIdle = setTimeout(stopForeground, 5 * 60_000);
  return new Promise((resolve) => {
    const t = setTimeout(() => {
      // A late answer would be read as the reply to the next question: start fresh instead.
      stopForeground();
      resolve(null);
    }, 4000); // the first call compiles the helper type: allow a moment
    const done = (v: { app: string; title: string } | null) => (clearTimeout(t), resolve(v));
    waiting.push(done);
    ps?.stdin.write("t\n");
  });
}

export function stopForeground() {
  if (psIdle) clearTimeout(psIdle);
  psIdle = null;
  ps?.kill();
  ps = null;
}
