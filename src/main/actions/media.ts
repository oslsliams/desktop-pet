// Shared helpers for image + audio/video actions.
import fsp from "node:fs/promises";
import { spawn } from "node:child_process";
import type Sharp from "sharp";
import { extOf, IMAGE_TYPES, VIDEO_TYPES, AUDIO_TYPES } from "../../shared/trick";
import { TrickError } from "../safety";

export const isImage = (p: string) => (IMAGE_TYPES as readonly string[]).includes(extOf(p));
export const isVideo = (p: string) => (VIDEO_TYPES as readonly string[]).includes(extOf(p));
export const isAudio = (p: string) => (AUDIO_TYPES as readonly string[]).includes(extOf(p));
export const isPdf = (p: string) => extOf(p) === "pdf";

/** sharp (libvips) is big, so it's only loaded the first time an image trick runs. */
export const loadSharp = async (): Promise<typeof Sharp> => (await import("sharp")).default;

/** Open any supported image with sharp. HEIC is decoded with heic-convert first. */
export async function openImage(p: string): Promise<ReturnType<typeof Sharp>> {
  const sharp = await loadSharp();
  if (extOf(p) === "heic" || extOf(p) === "heif") {
    const convert = (await import("heic-convert")).default;
    const out = await convert({ buffer: await fsp.readFile(p), format: "PNG" });
    return sharp(Buffer.from(out));
  }
  return sharp(p).rotate(); // apply EXIF orientation
}

/** Run ffmpeg; resolves with stderr (ffmpeg logs there). */
export function ffmpeg(ffmpegPath: string, args: string[], signal?: AbortSignal): Promise<string> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new TrickError("Cancelled."));
    const proc = spawn(ffmpegPath, ["-hide_banner", "-nostdin", ...args], { windowsHide: true, signal });
    let err = "";
    proc.stderr.on("data", (d) => (err += d.toString()));
    proc.on("error", (e) => reject(signal?.aborted ? new TrickError("Cancelled.") : e));
    proc.on("close", (code) => {
      if (signal?.aborted) return reject(new TrickError("Cancelled."));
      if (code === 0) resolve(err);
      else reject(new TrickError(`ffmpeg failed: ${err.split("\n").filter(Boolean).slice(-2).join(" ")}`));
    });
  });
}

/** Media duration in seconds, read from ffmpeg's header output. */
export async function durationOf(ffmpegPath: string, p: string): Promise<number> {
  const out = await new Promise<string>((resolve) => {
    const proc = spawn(ffmpegPath, ["-hide_banner", "-i", p], { windowsHide: true });
    let err = "";
    proc.stderr.on("data", (d) => (err += d.toString()));
    proc.on("close", () => resolve(err));
    proc.on("error", () => resolve(""));
  });
  const m = /Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(out);
  if (!m) throw new TrickError("Couldn't read how long that video is.");
  return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
}
