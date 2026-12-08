import fsp from "node:fs/promises";
import path from "node:path";
import type { z } from "zod";
import type { CompressStep } from "../../shared/trick";
import { extOf } from "../../shared/trick";
import { TrickError } from "../safety";
import { Action, Ctx, derived, Item, stem, workPath } from "./types";
import { durationOf, ffmpeg, isImage, isVideo, openImage } from "./media";

type Step = z.infer<typeof CompressStep>;
const MB = 1024 * 1024;

async function compressImage(item: Item, targetMB: number | undefined, ctx: Ctx): Promise<Item> {
  const ext = extOf(item.path);
  // PNG stays PNG unless a size target forces lossy JPG; HEIC becomes JPG.
  let format: "jpeg" | "webp" | "png" = ext === "webp" ? "webp" : ext === "png" ? "png" : "jpeg";
  const outExt = () => (format === "jpeg" ? "jpg" : format);
  const encode = async (quality: number, scale: number) => {
    let img = await openImage(item.path);
    if (scale < 1) {
      const meta = await img.metadata();
      img = img.resize({ width: Math.max(1, Math.round((meta.width ?? 1000) * scale)) });
    }
    if (format === "png") return img.png({ compressionLevel: 9, palette: true, quality }).toBuffer();
    if (format === "webp") return img.webp({ quality }).toBuffer();
    return img.flatten({ background: "#ffffff" }).jpeg({ quality, mozjpeg: true }).toBuffer();
  };

  let buf = await encode(75, 1);
  if (targetMB) {
    const target = targetMB * MB;
    if (buf.length > target && format === "png") format = "jpeg";
    // Lower quality first, then shrink dimensions.
    outer: for (const scale of [1, 0.75, 0.5, 0.35, 0.25]) {
      for (const q of [80, 65, 50, 40]) {
        buf = await encode(q, scale);
        if (buf.length <= target) break outer;
      }
    }
    if (buf.length > target) throw new TrickError(`I couldn't get ${path.basename(item.path)} under ${targetMB} MB.`);
  }
  const out = await workPath(ctx, `${stem(item.path)}.${outExt()}`);
  await fsp.writeFile(out, buf);
  return derived(item, out);
}

async function compressVideo(item: Item, targetMB: number | undefined, ctx: Ctx): Promise<Item> {
  const out = await workPath(ctx, `${stem(item.path)}.mp4`);
  const common = ["-y", "-i", item.path, "-c:v", "libx264", "-preset", "medium", "-pix_fmt", "yuv420p",
    "-vf", "scale='min(1920,iw)':-2", "-movflags", "+faststart"];
  if (!targetMB) {
    await ffmpeg(ctx.ffmpegPath, [...common, "-crf", "28", "-c:a", "aac", "-b:a", "128k", out], ctx.signal);
    return derived(item, out);
  }
  const seconds = await durationOf(ctx.ffmpegPath, item.path);
  const audioKbps = 96;
  // 92% of the budget, to leave room for the container overhead.
  const totalKbps = (targetMB * MB * 8 * 0.92) / 1000 / Math.max(seconds, 0.1);
  const videoKbps = Math.floor(totalKbps - audioKbps);
  if (videoKbps < 100) throw new TrickError(`That video is too long to fit in ${targetMB} MB and still be watchable.`);
  await ffmpeg(ctx.ffmpegPath, [...common, "-b:v", `${videoKbps}k`, "-maxrate", `${videoKbps}k`,
    "-bufsize", `${videoKbps * 2}k`, "-c:a", "aac", "-b:a", `${audioKbps}k`, out], ctx.signal);
  return derived(item, out);
}

/** Make images/videos smaller, optionally to a target size in MB. */
export const compress: Action<Step> = async (items, step, ctx) => {
  const results = [];
  for (const item of items) {
    if (isImage(item.path)) results.push(await compressImage(item, step.targetMB, ctx));
    else if (isVideo(item.path)) results.push(await compressVideo(item, step.targetMB, ctx));
    else throw new TrickError(`I can only compress images and videos, not ${path.basename(item.path)}.`);
  }
  return results;
};
