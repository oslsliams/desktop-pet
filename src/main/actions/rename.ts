import fsp from "node:fs/promises";
import path from "node:path";
import type { z } from "zod";
import type { RenameStep } from "../../shared/trick";
import { uniquePath } from "../safety";
import { Action, Ctx } from "./types";

type Step = z.infer<typeof RenameStep>;

export function applyPattern(pattern: string, vars: { name: string; n: number; now: Date }): string {
  const d = vars.now;
  const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  return pattern
    .replaceAll("{date}", date)
    .replaceAll("{name}", vars.name)
    .replaceAll("{n}", String(vars.n))
    .replace(/[\\/:*?"<>|]/g, "-")
    .trim();
}

/**
 * Rename using {date}, {name}, {n}. The extension is kept.
 * Our own outputs are renamed freely; a user's original file is renamed in place
 * but never onto an existing name (we pick "name 2" instead).
 */
export const rename: Action<Step> = async (items, step, ctx: Ctx) => {
  const results = [];
  let n = 1;
  for (const item of items) {
    const ext = path.extname(item.path);
    const newName = (applyPattern(step.pattern, { name: item.sourceName, n: n++, now: ctx.now }) || item.sourceName) + ext;
    const dest = uniquePath(path.dirname(item.path), newName);
    if (dest !== item.path) {
      // link + unlink: fails instead of replacing if the name is taken.
      await fsp.link(item.path, dest).catch(async () => fsp.rename(item.path, dest));
      if (await fsp.stat(item.path).then(() => true, () => false)) await fsp.unlink(item.path);
      if (item.original) ctx.moved.push({ from: item.path, to: dest });
    }
    results.push({ ...item, path: dest });
  }
  return results;
};
