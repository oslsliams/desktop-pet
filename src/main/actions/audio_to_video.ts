import type { z } from "zod";
import type { AudioToVideoStep } from "../../shared/trick";
import { TrickError } from "../safety";
import { Action, derived, stem, workPath } from "./types";
import { ffmpeg, isAudio, isImage, openImage } from "./media";

type Step = z.infer<typeof AudioToVideoStep>;

/** One audio file + one image → MP4 with the image as a still frame. */
export const audio_to_video: Action<Step> = async (items, _step, ctx) => {
  const audio = items.find((i) => isAudio(i.path));
  const image = items.find((i) => isImage(i.path));
  if (!audio || !image) throw new TrickError("Drop one audio file and one image together and I'll make a video.");
  // Normalise the image to PNG (handles HEIC, EXIF rotation) and cap the size.
  const still = await workPath(ctx, "cover.png");
  await (await openImage(image.path)).resize({ width: 1920, height: 1920, fit: "inside", withoutEnlargement: true }).png().toFile(still);
  const out = await workPath(ctx, `${stem(audio.path)}.mp4`);
  await ffmpeg(ctx.ffmpegPath, [
    "-y", "-loop", "1", "-framerate", "2", "-i", still, "-i", audio.path,
    "-c:v", "libx264", "-tune", "stillimage", "-pix_fmt", "yuv420p",
    "-vf", "scale=trunc(iw/2)*2:trunc(ih/2)*2", "-c:a", "aac", "-b:a", "192k", "-shortest", out,
  ], ctx.signal);
  return [derived(audio, out)];
};
