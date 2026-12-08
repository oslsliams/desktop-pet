// Safety helpers. Everything that writes to a user-visible location goes
// through here so the rules live in one place:
//   * never overwrite: outputs always get a fresh, unused name
//   * move/copy only into folders the user allowed in Settings
import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";

export class TrickError extends Error {}

export function expandHome(p: string): string {
  if (p === "~") return os.homedir();
  if (p.startsWith("~/") || p.startsWith("~\\")) return path.join(os.homedir(), p.slice(2));
  return p;
}

function realish(p: string): string {
  // Resolve symlinks for the longest existing prefix, so a folder that does
  // not exist yet still gets compared on its real parent.
  let cur = path.resolve(p);
  const tail: string[] = [];
  while (!fs.existsSync(cur)) {
    const parent = path.dirname(cur);
    if (parent === cur) break;
    tail.unshift(path.basename(cur));
    cur = parent;
  }
  let real = cur;
  try {
    real = fs.realpathSync.native(cur);
  } catch {
    /* keep as is */
  }
  return path.join(real, ...tail);
}

export function isInside(child: string, parent: string): boolean {
  const c = realish(expandHome(child));
  const p = realish(expandHome(parent));
  const rel = path.relative(p, c);
  const sameRoot = process.platform === "win32" ? c.slice(0, 2).toLowerCase() === p.slice(0, 2).toLowerCase() : true;
  return sameRoot && (rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel)));
}

/** Throws unless `folder` is one of (or inside one of) the allowed folders. */
export function assertAllowedFolder(folder: string, allowed: string[]): string {
  const abs = path.resolve(expandHome(folder));
  if (!allowed.some((a) => isInside(abs, a))) {
    throw new TrickError(`I'm not allowed to put files in ${folder}. Add it under Settings → Allowed folders.`);
  }
  return abs;
}

/** "photo.jpg" → "photo (converted).jpg" */
export function withSuffix(fileName: string, suffix: string): string {
  if (!suffix) return fileName;
  const ext = path.extname(fileName);
  return `${path.basename(fileName, ext)} (${suffix})${ext}`;
}

/** First path in `dir` named like `name` that doesn't exist yet: name, name 2, name 3… */
export function uniquePath(dir: string, name: string): string {
  const ext = path.extname(name);
  const base = path.basename(name, ext);
  let candidate = path.join(dir, name);
  for (let i = 2; fs.existsSync(candidate); i++) candidate = path.join(dir, `${base} ${i}${ext}`);
  return candidate;
}

/** Copy without ever overwriting (COPYFILE_EXCL makes the OS refuse if the name got taken). */
export async function safeCopy(src: string, dir: string, name: string): Promise<string> {
  await fsp.mkdir(dir, { recursive: true });
  for (let attempt = 0; attempt < 5; attempt++) {
    const dest = uniquePath(dir, name);
    try {
      await fsp.copyFile(src, dest, fs.constants.COPYFILE_EXCL);
      return dest;
    } catch (e: any) {
      if (e?.code !== "EEXIST") throw e;
    }
  }
  throw new TrickError(`Couldn't find a free name for ${name}`);
}

/** Move a file without overwriting anything at the destination. */
export async function safeMove(src: string, dir: string, name: string): Promise<string> {
  await fsp.mkdir(dir, { recursive: true });
  const dest = uniquePath(dir, name);
  try {
    // link() fails with EEXIST instead of replacing, so it can't clobber a file
    // that appeared in the meantime; then drop the old name.
    await fsp.link(src, dest);
    await fsp.unlink(src);
    return dest;
  } catch (e: any) {
    if (e?.code === "EEXIST") return safeMove(src, dir, name);
    // Different disk or a filesystem without hard links: copy, then remove the source.
    const copied = await safeCopy(src, dir, name);
    await fsp.unlink(src);
    return copied;
  }
}
