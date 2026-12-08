import fsp from "node:fs/promises";
import type { z } from "zod";
import type { ConvertStep } from "../../shared/trick";
import { TrickError } from "../safety";
import { Action, derived, stem, workPath } from "./types";
import { isImage, openImage } from "./media";

type Step = z.infer<typeof ConvertStep>;

/** Images → PNG / JPG / WEBP, or all images → one PDF (one page per image). */
export const convert: Action<Step> = async (items, step, ctx) => {
  const notImages = items.filter((i) => !isImage(i.path));
  if (notImages.length) throw new TrickError(`I can only convert images (got ${notImages.map((i) => stem(i.path)).join(", ")}).`);

  if (step.to === "pdf") {
    const pdf = await (await import("pdf-lib")).PDFDocument.create();
    for (const item of items) {
      const jpg = await (await openImage(item.path)).jpeg({ quality: 90 }).toBuffer();
      const img = await pdf.embedJpg(jpg);
      const page = pdf.addPage([img.width, img.height]);
      page.drawImage(img, { x: 0, y: 0, width: img.width, height: img.height });
    }
    const name = items.length === 1 ? `${stem(items[0].path)}.pdf` : `${items[0].sourceName} and ${items.length - 1} more.pdf`;
    const out = await workPath(ctx, name);
    await fsp.writeFile(out, await pdf.save());
    return [derived(items[0], out)];
  }

  const results = [];
  for (const item of items) {
    const img = await openImage(item.path);
    const out = await workPath(ctx, `${stem(item.path)}.${step.to}`);
    if (step.to === "jpg") await img.flatten({ background: "#ffffff" }).jpeg({ quality: 90 }).toFile(out);
    else if (step.to === "png") await img.png().toFile(out);
    else await img.webp({ quality: 90 }).toFile(out);
    results.push(derived(item, out));
  }
  return results;
};
