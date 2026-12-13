import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { isFileStep, type DesktopStep, type Trick } from "../../shared/trick";
import { passes, withVars } from "../../shared/intel/workflow";
import { actions } from "../actions";
import type { Ctx, Item } from "../actions/types";
import { safeCopy, TrickError, withSuffix } from "../safety";

export interface RunOptions {
  allowedFolders: string[];
  ffmpegPath: string;
  /** Suffix for outputs saved next to the originals, e.g. "converted" → "photo (converted).jpg" */
  label: string;
  signal?: AbortSignal;
  onProgress?: (step: number, total: number, what: string) => void;
  toClipboard?: (file: string) => Promise<void>;
  /** Tricks 2.0 desktop steps go through the app's Executor. */
  desktop?: (step: DesktopStep) => Promise<{ ok: boolean; text: string }>;
}

export interface RunResult {
  outputs: string[];
  /** New files we wrote into user folders. */
  created: string[];
  /** User files that were moved or renamed. */
  moved: { from: string; to: string }[];
  inputBytes: number;
  outputBytes: number;
  /** The file put on the clipboard, if a clipboard step ran. */
  copied?: string;
  /** Files the trick's conditions left out. */
  skipped: string[];
  /** What desktop steps reported. */
  said: string[];
}

const sizeOf = (p: string) => {
  try {
    return fs.statSync(p).size;
  } catch {
    return 0;
  }
};

/**
 * Expand dropped folders into the files directly inside them, and skip
 * hidden/system files like .DS_Store.
 */
export function expandInputs(paths: string[]): string[] {
  const out: string[] = [];
  for (const p of paths) {
    let st: fs.Stats;
    try {
      st = fs.statSync(p);
    } catch {
      continue;
    }
    if (st.isDirectory()) {
      for (const name of fs.readdirSync(p).sort()) {
        const full = path.join(p, name);
        if (!name.startsWith(".") && fs.statSync(full).isFile()) out.push(full);
      }
    } else if (!path.basename(p).startsWith(".")) {
      out.push(p);
    }
  }
  return [...new Set(out)];
}

/**
 * Run a trick on some files. Steps work on copies in a private scratch folder;
 * finished files are then saved next to the originals with a new name (or
 * wherever a move/copy step put them). The user's files are never overwritten.
 */
export async function runTrick(trick: Trick, files: string[], opts: RunOptions): Promise<RunResult> {
  const workDir = path.join(os.tmpdir(), `desktop-pet-${randomUUID()}`);
  await fsp.mkdir(workDir, { recursive: true });
  const ctx: Ctx = {
    workDir,
    allowedFolders: opts.allowedFolders,
    ffmpegPath: opts.ffmpegPath,
    now: new Date(),
    placed: [],
    created: [],
    moved: [],
    signal: opts.signal,
    toClipboard: opts.toClipboard,
    desktop: opts.desktop,
    vars: trick.variables,
  };
  // Conditions pick which files this run works on (the others are left alone and reported).
  const skipped = trick.conditions?.length ? files.filter((f) => !passes({ path: f, size: sizeOf(f) }, trick.conditions)) : [];
  files = files.filter((f) => !skipped.includes(f));
  if (trick.steps.some(isFileStep) && !files.length) {
    await fsp.rm(workDir, { recursive: true, force: true });
    throw new TrickError(skipped.length ? "None of those files match this trick's conditions, so I left them alone." : "This trick needs some files.");
  }
  const inputBytes = files.reduce((n, f) => n + sizeOf(f), 0);
  try {
    let items: Item[] = files.map((f) => ({
      path: path.resolve(f),
      original: true,
      sourceName: path.basename(f, path.extname(f)),
      sourceDir: path.dirname(path.resolve(f)),
    }));
    for (const [i, raw] of trick.steps.entries()) {
      if (opts.signal?.aborted) throw new TrickError("Cancelled.");
      const step = withVars(raw, trick.variables);
      opts.onProgress?.(i + 1, trick.steps.length, step.action);
      const run = actions[step.action] as (i: Item[], s: typeof step, c: Ctx) => Promise<Item[]>;
      items = await run(items, step, ctx);
    }
    if (opts.signal?.aborted) throw new TrickError("Cancelled.");
    // A rename step means the user chose the name, so don't add a suffix.
    const suffix = trick.steps.some((s) => s.action === "rename") ? "" : opts.label;
    const outputs = [...ctx.placed];
    for (const item of items) {
      if (item.delivered) continue;
      if (item.original) {
        if (!outputs.includes(item.path)) outputs.push(item.path); // e.g. renamed in place
        continue;
      }
      const dest = await safeCopy(item.path, item.sourceDir, withSuffix(path.basename(item.path), suffix));
      outputs.push(dest);
      ctx.created.push(dest);
    }
    const outputBytes = ctx.created.reduce((n, f) => n + sizeOf(f), 0);
    return { outputs, created: ctx.created, moved: ctx.moved, inputBytes, outputBytes, copied: ctx.copied, skipped, said: ctx.said ?? [] };
  } finally {
    await fsp.rm(workDir, { recursive: true, force: true });
  }
}
