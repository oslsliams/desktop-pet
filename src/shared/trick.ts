// The Trick format. Shared by the main process (validation, running) and the
// renderer (previewing). AI output is ONLY ever parsed with TrickSchema; nothing
// it produces is executed as code.
import { z } from "zod";

export const IMAGE_TYPES = ["png", "jpg", "jpeg", "heic", "webp"] as const;
export const VIDEO_TYPES = ["mp4", "mov", "m4v", "webm", "mkv", "avi"] as const;
export const AUDIO_TYPES = ["mp3", "wav", "m4a", "aac"] as const;

const fileType = z
  .string()
  .regex(/^[a-z0-9]{1,6}$/, "file types are short lowercase extensions like png");

// A folder is a plain path ("~/Pictures/TikTok"). Kept deliberately simple:
// no environment variables, no shell syntax.
const folder = z
  .string()
  .min(1)
  .max(260)
  .refine((s) => !/[$`|;&<>*?"]/.test(s), "folder must be a plain path");

export const ConvertStep = z
  .object({ action: z.literal("convert"), to: z.enum(["png", "jpg", "webp", "pdf"]) })
  .strict();
export const ResizeStep = z
  .object({
    action: z.literal("resize"),
    width: z.number().int().min(1).max(16000).optional(),
    height: z.number().int().min(1).max(16000).optional(),
    fit: z.enum(["cover", "contain", "inside", "fill"]).optional(),
  })
  .strict()
  .refine((s) => s.width !== undefined || s.height !== undefined, "resize needs a width or height");
export const CompressStep = z
  .object({ action: z.literal("compress"), targetMB: z.number().min(0.1).max(4000).optional() })
  .strict();
export const MergePdfStep = z.object({ action: z.literal("merge_pdf") }).strict();
export const ExtractAudioStep = z.object({ action: z.literal("extract_audio") }).strict();
export const AudioToVideoStep = z.object({ action: z.literal("audio_to_video") }).strict();
export const RenameStep = z
  .object({
    action: z.literal("rename"),
    pattern: z
      .string()
      .min(1)
      .max(120)
      .refine((s) => !/[\\/:*?"<>|]/.test(s), "pattern can't contain path characters"),
  })
  .strict();
export const MoveStep = z.object({ action: z.literal("move"), folder }).strict();
export const CopyStep = z.object({ action: z.literal("copy"), folder }).strict();
export const ZipStep = z
  .object({ action: z.literal("zip"), name: z.string().min(1).max(80).optional() })
  .strict();

/** Put the result on the clipboard (images as images, anything else as its file path). */
export const ClipboardStep = z.object({ action: z.literal("clipboard") }).strict();

export const StepSchema = z.union([
  ConvertStep,
  ResizeStep,
  CompressStep,
  MergePdfStep,
  ExtractAudioStep,
  AudioToVideoStep,
  RenameStep,
  MoveStep,
  CopyStep,
  ZipStep,
  ClipboardStep,
]);

export const TriggerSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("drop"), fileTypes: z.array(fileType).min(1).max(20) }).strict(),
  z
    .object({
      type: z.literal("hotkey"),
      // Electron accelerator, e.g. "CommandOrControl+Shift+T"
      keys: z
        .string()
        .regex(/^[A-Za-z0-9+ ]{1,40}$/)
        .refine(
          (k) => /(CommandOrControl|CmdOrCtrl|Command|Cmd|Control|Ctrl|Alt|Option|Shift|Super)\+/i.test(k) && /\+[A-Za-z0-9]+$/.test(k),
          "shortcuts need a modifier key, like CommandOrControl+Shift+K",
        ),
      fileTypes: z.array(fileType).max(20).optional(),
    })
    .strict(),
  // Runs on each new screenshot you take (watched in the screenshot folder; nothing is captured by us).
  z.object({ type: z.literal("screenshot"), fileTypes: z.array(fileType).max(20).optional() }).strict(),
]);

export const TrickSchema = z
  .object({
    name: z.string().min(1).max(60),
    trigger: TriggerSchema,
    steps: z.array(StepSchema).min(1).max(10),
  })
  .strict();

export type Step = z.infer<typeof StepSchema>;
export type Trick = z.infer<typeof TrickSchema>;
export type SavedTrick = Trick & { id: string; builtin?: boolean; createdAt?: string; runs?: number; lastRun?: string; disabled?: boolean };

export const ALLOWED_ACTIONS = [
  "convert",
  "resize",
  "compress",
  "merge_pdf",
  "extract_audio",
  "audio_to_video",
  "rename",
  "move",
  "copy",
  "zip",
  "clipboard",
] as const;

/** Plain-English description of one step, for previews. */
export function describeStep(s: Step): string {
  switch (s.action) {
    case "convert":
      return `Convert to ${s.to.toUpperCase()}`;
    case "resize":
      return `Resize to ${s.width ?? "auto"}×${s.height ?? "auto"}${s.fit ? ` (${s.fit})` : ""}`;
    case "compress":
      return `Compress${s.targetMB ? ` to about ${s.targetMB} MB` : ""}`;
    case "merge_pdf":
      return "Merge everything into one PDF";
    case "extract_audio":
      return "Pull the audio out as MP3";
    case "audio_to_video":
      return "Turn the audio + image into an MP4";
    case "rename":
      return `Rename to “${s.pattern}”`;
    case "move":
      return `Move into ${s.folder}`;
    case "copy":
      return `Copy into ${s.folder}`;
    case "zip":
      return `Zip into ${s.name ?? "an archive"}`;
    case "clipboard":
      return "Copy it to the clipboard";
  }
}

export function describeTrigger(t: Trick["trigger"]): string {
  if (t.type === "drop") return `When you drop ${t.fileTypes.map((x) => x.toUpperCase()).join(", ")} files on me`;
  if (t.type === "screenshot") return "When you take a screenshot";
  return `When you press ${t.keys}`;
}

export function extOf(file: string): string {
  const m = /\.([^./\\]+)$/.exec(file);
  return m ? m[1].toLowerCase() : "";
}

/** Normalise jpg/jpeg etc. so "jpg" in a trigger matches "photo.jpeg". */
export function sameType(a: string, b: string): boolean {
  const n = (x: string) => (x === "jpeg" ? "jpg" : x === "tif" ? "tiff" : x);
  return n(a.toLowerCase()) === n(b.toLowerCase());
}

export function trickMatches(trick: Trick, files: string[]): boolean {
  const types = trick.trigger.fileTypes;
  if (!types || types.length === 0) return files.length > 0;
  return files.length > 0 && files.every((f) => types.some((t) => sameType(t, extOf(f))));
}
