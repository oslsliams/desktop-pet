import path from "node:path";
import type { z } from "zod";
import type { CopyStep } from "../../shared/trick";
import { assertAllowedFolder, safeCopy } from "../safety";
import { Action } from "./types";

type Step = z.infer<typeof CopyStep>;

/** Copy files into an allowed folder. Later steps keep working on the same files. */
export const copy: Action<Step> = async (items, step, ctx) => {
  const dir = assertAllowedFolder(step.folder, ctx.allowedFolders);
  const results = [];
  for (const item of items) {
    const dest = await safeCopy(item.path, dir, path.basename(item.path));
    ctx.placed.push(dest);
    ctx.created.push(dest);
    results.push({ ...item, delivered: true });
  }
  return results;
};
