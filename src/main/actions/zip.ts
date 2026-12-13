import fs from "node:fs";
import path from "node:path";
import yazl from "yazl";
import type { z } from "zod";
import type { ZipStep } from "../../shared/trick";
import { applyPattern } from "./rename";
import { Action, derived, workPath } from "./types";

type Step = z.infer<typeof ZipStep>;

/** Put all files into one .zip. */
export const zip: Action<Step> = async (items, step, ctx) => {
  const base = step.name ? applyPattern(step.name, { name: items[0].sourceName, n: 1, now: ctx.now, extra: ctx.vars }) : items[0].sourceName;
  const out = await workPath(ctx, `${base.replace(/\.zip$/i, "")}.zip`);
  const zipfile = new yazl.ZipFile();
  const used = new Set<string>();
  for (const item of items) {
    let name = path.basename(item.path);
    for (let i = 2; used.has(name); i++) name = `${path.parse(item.path).name} ${i}${path.extname(item.path)}`;
    used.add(name);
    zipfile.addFile(item.path, name);
  }
  zipfile.end();
  await new Promise<void>((resolve, reject) => {
    zipfile.outputStream.pipe(fs.createWriteStream(out)).on("close", resolve).on("error", reject);
  });
  return [derived(items[0], out)];
};
