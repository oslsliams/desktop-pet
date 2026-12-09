// Notices new screenshots so "when I take a screenshot" tricks can run.
// It doesn't capture anything itself: it watches the folder your screenshots already go to,
// using the OS's file events (no polling), and only while such a trick exists.
// No electron import, so it can be tested in plain Node.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/** Screenshot file names on macOS (several languages) and Windows. */
export const SHOT_NAME = /^(Screenshot|Screen Shot|Bildschirmfoto|Capture d.écran|Captura de pantalla|Schermata|スクリーンショット|截屏|Снимок экрана)[^/\\]*\.(png|jpe?g|heic|tiff?)$/i;

/** Where this computer saves screenshots. */
export function screenshotFolder(platform = process.platform, home = os.homedir()): string {
  // Developer aid for tests: point the watcher at a scratch folder instead of your real one.
  if (process.env.PET_SCREENSHOT_DIR) return process.env.PET_SCREENSHOT_DIR;
  if (platform === "darwin") {
    try {
      const loc = execFileSync("/usr/bin/defaults", ["read", "com.apple.screencapture", "location"], { encoding: "utf8", timeout: 2000 }).trim();
      if (loc) {
        const p = loc.replace(/^~(?=$|\/)/, home);
        if (fs.existsSync(p)) return p;
      }
    } catch {
      /* not set: the default is the Desktop */
    }
    return path.join(home, "Desktop");
  }
  // Windows: Win+PrintScreen and the Snipping Tool save into Pictures\Screenshots (sometimes under OneDrive).
  const candidates = [path.join(home, "Pictures", "Screenshots"), path.join(home, "OneDrive", "Pictures", "Screenshots")];
  return candidates.find((p) => fs.existsSync(p)) ?? candidates[0];
}

/**
 * Call `onShot(file)` once for each new screenshot in `dir`. Returns a stop function.
 * macOS writes a hidden temp file first and renames it into place, so we react to the final
 * name, wait for the size to settle, and skip anything older than 30 s (e.g. renames).
 */
export function watchScreenshots(dir: string, onShot: (file: string) => void): () => void {
  const seen = new Set<string>();
  const started = Date.now();
  let timer: ReturnType<typeof setTimeout> | null = null;
  // Events can arrive batched or carry only the hidden temp name, so on any change in the folder
  // we look (once, debounced) for screenshot files that appeared since we started.
  const scan = () => {
    timer = null;
    let names: string[];
    try {
      names = fs.readdirSync(dir);
    } catch {
      return;
    }
    for (const base of names) {
      if (base.startsWith(".") || !SHOT_NAME.test(base)) continue;
      const file = path.join(dir, base);
      if (seen.has(file)) continue;
      let st: fs.Stats;
      try {
        st = fs.statSync(file);
      } catch {
        continue;
      }
      const born = st.birthtimeMs || st.mtimeMs;
      if (born < started - 1000 || Date.now() - born > 30_000) {
        seen.add(file); // an old screenshot: never ours to act on
        continue;
      }
      seen.add(file);
      settle(file, 0, -1);
    }
    if (seen.size > 500) for (const f of [...seen].slice(0, 250)) seen.delete(f);
  };
  // Wait until the file stops growing, then hand it over.
  const settle = (file: string, tries: number, last: number) => {
    let size: number;
    try {
      size = fs.statSync(file).size;
    } catch {
      return; // gone (renamed or deleted)
    }
    if ((size === 0 || size !== last) && tries < 8) return void setTimeout(() => settle(file, tries + 1, size), 200);
    if (size > 0) onShot(file);
  };
  let watcher: fs.FSWatcher;
  try {
    watcher = fs.watch(dir, { persistent: false }, () => {
      if (!timer) timer = setTimeout(scan, 250);
    });
  } catch {
    return () => {};
  }
  return () => {
    if (timer) clearTimeout(timer);
    watcher.close();
  };
}
