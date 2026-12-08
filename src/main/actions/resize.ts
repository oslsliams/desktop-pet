import path from "node:path";
import type { z } from "zod";
import type { ResizeStep } from "../../shared/trick";
import { extOf } from "../../shared/trick";
import { TrickError } from "../safety";
import { Action, derived, stem, workPath } from "./types";
import { isImage, openImage } from "./media";

type Step = z.infer<typeof ResizeStep>;

/** Resize images. Keeps the format, except HEIC which becomes JPG (sharp can't write HEIC). */
export const resize: Action<Step> = async (items, step, ctx) => {
  const results = [];
  for (const item of items) {
    if (!isImage(item.path)) throw new TrickError(`I can only resize images, not ${path.basename(item.path)}.`);
    const ext = extOf(item.path) === "heic" ? "jpg" : extOf(item.path);
    const out = await workPath(ctx, `${stem(item.path)}.${ext}`);
    await (await openImage(item.path))
      .resize({ width: step.width, height: step.height, fit: step.fit ?? "inside" })
      .toFormat(ext === "jpg" ? "jpeg" : (ext as "png" | "webp" | "jpeg"))
      .toFile(out);
    results.push(derived(item, out));
  }
  return results;
};
