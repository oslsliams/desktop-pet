import fsp from "node:fs/promises";
import path from "node:path";
import type { z } from "zod";
import type { MergePdfStep } from "../../shared/trick";
import { TrickError } from "../safety";
import { Action, derived, workPath } from "./types";
import { isImage, isPdf, openImage } from "./media";

type Step = z.infer<typeof MergePdfStep>;

/** Merge PDFs (and images, as pages) into one PDF, in the order they were dropped. */
export const merge_pdf: Action<Step> = async (items, _step, ctx) => {
  if (items.length === 0) throw new TrickError("Nothing to merge.");
  const merged = await (await import("pdf-lib")).PDFDocument.create();
  for (const item of items) {
    if (isPdf(item.path)) {
      const src = await (await import("pdf-lib")).PDFDocument.load(await fsp.readFile(item.path), { ignoreEncryption: false });
      const pages = await merged.copyPages(src, src.getPageIndices());
      pages.forEach((p) => merged.addPage(p));
    } else if (isImage(item.path)) {
      const img = await merged.embedJpg(await (await openImage(item.path)).jpeg({ quality: 90 }).toBuffer());
      merged.addPage([img.width, img.height]).drawImage(img, { x: 0, y: 0, width: img.width, height: img.height });
    } else {
      throw new TrickError(`I can only merge PDFs and images, not ${path.basename(item.path)}.`);
    }
  }
  const out = await workPath(ctx, `${items[0].sourceName} (merged).pdf`);
  await fsp.writeFile(out, await merged.save());
  return [derived(items[0], out)];
};
