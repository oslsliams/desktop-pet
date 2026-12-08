import path from "node:path";
import type { z } from "zod";
import type { ExtractAudioStep } from "../../shared/trick";
import { TrickError } from "../safety";
import { Action, derived, stem, workPath } from "./types";
import { ffmpeg, isVideo } from "./media";

type Step = z.infer<typeof ExtractAudioStep>;

/** Video → MP3. */
export const extract_audio: Action<Step> = async (items, _step, ctx) => {
  const results = [];
  for (const item of items) {
    if (!isVideo(item.path)) throw new TrickError(`${path.basename(item.path)} isn't a video.`);
    const out = await workPath(ctx, `${stem(item.path)}.mp3`);
    await ffmpeg(ctx.ffmpegPath, ["-y", "-i", item.path, "-vn", "-c:a", "libmp3lame", "-q:a", "2", out], ctx.signal);
    results.push(derived(item, out));
  }
  return results;
};
