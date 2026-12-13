import fsp from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";

/** A file flowing through a trick. */
export interface Item {
  path: string;
  /** true = the user's own file. Actions never modify or delete these; they write new files. */
  original: boolean;
  /** Name of the user's file this came from (without extension), used by rename's {name}. */
  sourceName: string;
  /** Folder of the user's file this came from: where outputs land by default. */
  sourceDir: string;
  /** Set once move/copy has put this output somewhere, so it isn't delivered twice. */
  delivered?: boolean;
}

export interface Ctx {
  /** Private scratch folder for in-between files. Deleted after the trick. */
  workDir: string;
  allowedFolders: string[];
  ffmpegPath: string;
  now: Date;
  /** Paths of files placed in user folders by move/copy. */
  placed: string[];
  /** New files written into user folders (Undo moves these to the Trash). */
  created: string[];
  /** User files that were moved or renamed (Undo moves these back). */
  moved: { from: string; to: string }[];
  /** Aborts long work (ffmpeg) when the user cancels. */
  signal?: AbortSignal;
  /** Provided by the app: puts a file on the system clipboard (must run before workDir is removed). */
  toClipboard?: (file: string) => Promise<void>;
  /** Set by the clipboard step. */
  copied?: string;
  /** Tricks 2.0: runs a desktop step (open app, timer…) through the app's Executor. */
  desktop?: (step: import("../../shared/trick").DesktopStep) => Promise<{ ok: boolean; text: string }>;
  /** What the desktop steps reported, in order. */
  said?: string[];
  /** Tricks 2.0: the trick's variables, for {placeholders}. */
  vars?: Record<string, string>;
}

export type Action<S> = (items: Item[], step: S, ctx: Ctx) => Promise<Item[]>;

/** A fresh path in the scratch folder, named `name`. */
export async function workPath(ctx: Ctx, name: string): Promise<string> {
  const dir = path.join(ctx.workDir, randomUUID().slice(0, 8));
  await fsp.mkdir(dir, { recursive: true });
  return path.join(dir, name);
}

export function stem(p: string): string {
  return path.basename(p, path.extname(p));
}

export function derived(from: Item, p: string): Item {
  return { path: p, original: false, sourceName: from.sourceName, sourceDir: from.sourceDir };
}
