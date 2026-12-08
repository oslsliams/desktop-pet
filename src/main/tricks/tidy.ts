// Built-in trick: Tidy Downloads. Sorts loose files into subfolders by type.
// Only moves files (never deletes) and never overwrites: clashes get "name 2".
import fsp from "node:fs/promises";
import path from "node:path";
import { extOf } from "../../shared/trick";
import { safeMove } from "../safety";

export const TIDY_FOLDERS: Record<string, string[]> = {
  Images: ["png", "jpg", "jpeg", "gif", "heic", "webp", "svg", "bmp", "tiff", "tif", "raw", "avif"],
  Videos: ["mp4", "mov", "m4v", "webm", "mkv", "avi", "wmv"],
  Audio: ["mp3", "wav", "m4a", "aac", "flac", "ogg", "aiff"],
  Documents: ["pdf", "doc", "docx", "txt", "rtf", "md", "pages", "odt", "xls", "xlsx", "csv", "numbers", "ppt", "pptx", "key", "epub"],
  Archives: ["zip", "rar", "7z", "tar", "gz", "tgz", "bz2", "xz"],
  Installers: ["dmg", "pkg", "exe", "msi", "appimage", "deb", "rpm"],
};
const SKIP = new Set(["crdownload", "download", "part", "partial", "tmp"]);

export interface TidyMove { from: string; folder: string }

export async function planTidy(dir: string, minAgeMs = 60_000): Promise<TidyMove[]> {
  const entries = await fsp.readdir(dir, { withFileTypes: true });
  const plan: TidyMove[] = [];
  const now = Date.now();
  for (const e of entries) {
    if (!e.isFile() || e.name.startsWith(".")) continue;
    // Leave very fresh files alone: they may still be downloading or in use.
    try {
      if (minAgeMs > 0 && now - (await fsp.stat(path.join(dir, e.name))).mtimeMs < minAgeMs) continue;
    } catch {
      continue;
    }
    const ext = extOf(e.name);
    if (SKIP.has(ext)) continue;
    const folder = Object.keys(TIDY_FOLDERS).find((k) => TIDY_FOLDERS[k].includes(ext));
    if (folder) plan.push({ from: path.join(dir, e.name), folder });
  }
  return plan;
}

/** Returns each move made, so it can be undone. */
export async function applyTidy(dir: string, plan: TidyMove[]): Promise<{ from: string; to: string }[]> {
  const moved: { from: string; to: string }[] = [];
  for (const m of plan) {
    moved.push({ from: m.from, to: await safeMove(m.from, path.join(dir, m.folder), path.basename(m.from)) });
  }
  return moved;
}
