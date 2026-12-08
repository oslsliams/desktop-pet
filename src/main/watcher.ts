// "the pet notices things": watches Downloads (and optionally Desktop) for new
// files and offers a matching trick. Nothing runs without a click.
import fs from "node:fs";
import path from "node:path";
import { extOf, IMAGE_TYPES, VIDEO_TYPES } from "../shared/trick";

export interface Suggestion {
  kind: string; // used for "don't ask again"
  text: string;
  files: string[];
  options: { label: string; trickId: string; targetMB?: number }[];
}

const MB = 1024 * 1024;
const PARTIAL = new Set(["crdownload", "download", "part", "partial", "tmp", "opdownload"]);
const isImage = (f: string) => (IMAGE_TYPES as readonly string[]).includes(extOf(f));
const isVideo = (f: string) => (VIDEO_TYPES as readonly string[]).includes(extOf(f));

/** Decide what (if anything) to suggest for a finished file. Pure, so it's testable. */
export function suggestFor(file: string, size: number, recentPdfs: string[] = []): Suggestion | null {
  const ext = extOf(file);
  const name = path.basename(file);
  if (ext === "heic" || ext === "heif") {
    return { kind: "heic", text: `${name} is an iPhone photo (HEIC). Want a JPG that opens everywhere?`, files: [file], options: [{ label: "Make JPG", trickId: "convert-jpg" }] };
  }
  if (isVideo(file) && size > 25 * MB) {
    return {
      kind: "big-video",
      text: `${name} is ${(size / MB).toFixed(0)} MB. Too big to send?`,
      files: [file],
      options: [
        { label: "Email size (20 MB)", trickId: "compress-email" },
        { label: "Discord size (8 MB)", trickId: "compress-custom", targetMB: 8 },
      ],
    };
  }
  if (isImage(file) && size > 8 * MB) {
    return { kind: "big-image", text: `${name} is a chunky ${(size / MB).toFixed(0)} MB image. Shrink it?`, files: [file], options: [{ label: "Shrink to 2 MB", trickId: "compress-custom", targetMB: 2 }] };
  }
  if (ext === "webp") {
    return { kind: "webp", text: `${name} is a WEBP, which some apps can't open. Convert it?`, files: [file], options: [{ label: "Make PNG", trickId: "convert-png" }, { label: "Make JPG", trickId: "convert-jpg" }] };
  }
  if (ext === "pdf" && recentPdfs.length >= 2) {
    return { kind: "pdfs", text: `You just got ${recentPdfs.length} PDFs. Merge them into one?`, files: recentPdfs, options: [{ label: "Merge PDFs", trickId: "merge-pdf" }] };
  }
  return null;
}

export interface WatchOptions {
  folders: string[];
  /** Paths the app itself just wrote; never suggest on those. */
  isOwnOutput: (p: string) => boolean;
  onSuggest: (s: Suggestion) => void;
}

/** Start watching; returns a function that stops it. */
export function watchFolders(opts: WatchOptions): () => void {
  const watchers: fs.FSWatcher[] = [];
  const pending = new Map<string, NodeJS.Timeout>();
  let recentPdfs: { path: string; at: number }[] = [];

  // Wait until the file stops growing (2 equal sizes, 1.5 s apart) before suggesting.
  const settle = (file: string, lastSize = -1, tries = 0) => {
    pending.set(
      file,
      setTimeout(() => {
        pending.delete(file);
        let st: fs.Stats;
        try {
          st = fs.statSync(file);
        } catch {
          return; // gone (renamed by the browser, deleted, …)
        }
        if (!st.isFile()) return;
        if (st.size !== lastSize && tries < 40) return settle(file, st.size, tries + 1);
        if (extOf(file) === "pdf") {
          const now = Date.now();
          recentPdfs = [...recentPdfs.filter((p) => now - p.at < 90_000 && p.path !== file), { path: file, at: now }];
        }
        const s = suggestFor(file, st.size, recentPdfs.map((p) => p.path));
        if (s) {
          if (s.kind === "pdfs") recentPdfs = [];
          opts.onSuggest(s);
        }
      }, 1500),
    );
  };

  for (const dir of opts.folders) {
    if (!fs.existsSync(dir)) continue;
    try {
      const w = fs.watch(dir, (_event, name) => {
        if (!name) return;
        const file = path.join(dir, name.toString());
        const base = path.basename(file);
        if (base.startsWith(".") || PARTIAL.has(extOf(file)) || opts.isOwnOutput(file)) return;
        if (pending.has(file)) clearTimeout(pending.get(file)!);
        if (fs.existsSync(file)) settle(file);
      });
      watchers.push(w);
    } catch {
      /* folder not watchable (permissions); skip quietly */
    }
  }
  return () => {
    watchers.forEach((w) => w.close());
    pending.forEach((t) => clearTimeout(t));
    pending.clear();
  };
}
