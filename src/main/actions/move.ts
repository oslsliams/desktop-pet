import path from "node:path";
import type { z } from "zod";
import type { MoveStep } from "../../shared/trick";
import { assertAllowedFolder, safeMove } from "../safety";
import { Action } from "./types";

type Step = z.infer<typeof MoveStep>;

/** Move files into an allowed folder. Never overwrites: clashes get "name 2". */
export const move: Action<Step> = async (items, step, ctx) => {
  const dir = assertAllowedFolder(step.folder, ctx.allowedFolders);
  const results = [];
  for (const item of items) {
    const dest = await safeMove(item.path, dir, path.basename(item.path));
    ctx.placed.push(dest);
    if (item.original) ctx.moved.push({ from: item.path, to: dest });
    else ctx.created.push(dest);
    results.push({ ...item, path: dest, delivered: true });
  }
  return results;
};
