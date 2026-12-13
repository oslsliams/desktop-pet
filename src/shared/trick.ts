// The Trick format. Shared by the main process (validation, running) and the
// renderer (previewing). AI output is ONLY ever parsed with TrickSchema; nothing
// it produces is executed as code.
import { z } from "zod";
import { AppName, SafeUrl } from "./intel/actions";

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

// ---- Tricks 2.0: steps that do things on your desktop instead of to files. They run through the
// same action registry and Executor as chat commands (source "workflow"), so they get the same
// checks: real installed apps only, https links only, allowed folders only.
export const OpenAppStep = z.object({ action: z.literal("open_app"), app: AppName }).strict();
export const OpenUrlStep = z.object({ action: z.literal("open_url"), url: SafeUrl }).strict();
export const OpenFolderStep = z.object({ action: z.literal("open_folder"), folder }).strict();
export const TimerStep = z.object({ action: z.literal("timer"), minutes: z.number().int().min(1).max(1440), label: z.string().trim().max(80).optional() }).strict();
export const FocusStep = z.object({ action: z.literal("focus"), minutes: z.number().int().min(1).max(180) }).strict();
export const SayStep = z.object({ action: z.literal("say"), text: z.string().trim().min(1).max(140) }).strict();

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
  OpenAppStep,
  OpenUrlStep,
  OpenFolderStep,
  TimerStep,
  FocusStep,
  SayStep,
]);

/** Steps that work on the files you gave the trick. The rest act on your desktop. */
export const FILE_ACTIONS = ["convert", "resize", "compress", "merge_pdf", "extract_audio", "audio_to_video", "rename", "move", "copy", "zip", "clipboard"] as const;
export const isFileStep = (s: { action: string }) => (FILE_ACTIONS as readonly string[]).includes(s.action);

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
  // Tricks 2.0: say its name (or phrase) in chat or with push-to-talk: "study time".
  z.object({ type: z.literal("command"), phrase: z.string().trim().min(2).max(60).optional() }).strict(),
  // Tricks 2.0: at a time of day, on some weekdays (0 = Sunday). While the app is running.
  z
    .object({
      type: z.literal("schedule"),
      at: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "time like 09:30"),
      days: z.array(z.number().int().min(0).max(6)).min(1).max(7).optional(),
    })
    .strict(),
]);

/** Only run on some of the files: bigger than / smaller than, name contains, of a type. */
export const ConditionSchema = z.discriminatedUnion("if", [
  z.object({ if: z.literal("larger_than"), mb: z.number().min(0).max(100_000) }).strict(),
  z.object({ if: z.literal("smaller_than"), mb: z.number().min(0).max(100_000) }).strict(),
  z.object({ if: z.literal("name_contains"), text: z.string().min(1).max(60) }).strict(),
  z.object({ if: z.literal("type_is"), types: z.array(fileType).min(1).max(20) }).strict(),
]);
export type Condition = z.infer<typeof ConditionSchema>;

/** Named values you can use as {name} in rename patterns, folders and "say" lines. */
const Variables = z
  .record(z.string().regex(/^[a-z][a-z0-9_]{0,19}$/, "variable names are short lowercase words"), z.string().max(60).refine((v) => !/[\\/:*?"<>|$`;&]/.test(v), "no path characters"))
  .refine((r) => Object.keys(r).length <= 10, "up to 10 variables")
  .refine((r) => !Object.keys(r).some((k) => ["date", "name", "n"].includes(k)), "date, name and n are built in");

export const TrickSchema = z
  .object({
    name: z.string().min(1).max(60),
    trigger: TriggerSchema,
    steps: z.array(StepSchema).min(1).max(12),
    conditions: z.array(ConditionSchema).max(5).optional(),
    variables: Variables.optional(),
  })
  .strict()
  .refine((t) => !(t.trigger.type === "command" || t.trigger.type === "schedule") || t.steps.every((s) => !isFileStep(s)), {
    message: "tricks you start by saying them or at a time can't work on files (there are none): use desktop steps",
    path: ["steps"],
  })
  .refine((t) => !t.conditions?.length || t.steps.some(isFileStep), { message: "conditions filter files, so the trick needs a file step", path: ["conditions"] });

export type Step = z.infer<typeof StepSchema>;
export type DesktopStep = z.infer<typeof OpenAppStep> | z.infer<typeof OpenUrlStep> | z.infer<typeof OpenFolderStep> | z.infer<typeof TimerStep> | z.infer<typeof FocusStep> | z.infer<typeof SayStep>;
export type Trick = z.infer<typeof TrickSchema>;
export type SavedTrick = Trick & {
  id: string; builtin?: boolean; createdAt?: string; runs?: number; lastRun?: string; disabled?: boolean;
  /** Came from a file: stays off until you've looked at it and switched it on. */
  imported?: boolean;
};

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
  "open_app",
  "open_url",
  "open_folder",
  "timer",
  "focus",
  "say",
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
    case "open_app":
      return `Open ${s.app}`;
    case "open_url":
      return `Open ${s.url}`;
    case "open_folder":
      return `Open the folder ${s.folder}`;
    case "timer":
      return `Start a ${s.minutes}-minute timer${s.label ? ` (“${s.label}”)` : ""}`;
    case "focus":
      return `Start a ${s.minutes}-minute focus session`;
    case "say":
      return `Say “${s.text}”`;
  }
}

const DAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export function describeCondition(c: Condition): string {
  if (c.if === "larger_than") return `only files bigger than ${c.mb} MB`;
  if (c.if === "smaller_than") return `only files smaller than ${c.mb} MB`;
  if (c.if === "name_contains") return `only files whose name contains “${c.text}”`;
  return `only ${c.types.map((t) => t.toUpperCase()).join(", ")} files`;
}

export function describeTrigger(t: Trick["trigger"]): string {
  if (t.type === "drop") return `When you drop ${t.fileTypes.map((x) => x.toUpperCase()).join(", ")} files on me`;
  if (t.type === "screenshot") return "When you take a screenshot";
  if (t.type === "command") return t.phrase ? `When you say “${t.phrase}”` : "When you say its name";
  if (t.type === "schedule") return `Every ${t.days && t.days.length < 7 ? t.days.map((d) => DAY[d]).join(", ") : "day"} at ${t.at} (while I'm running)`;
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

export const fileTypesOf = (t: Trick["trigger"]): string[] | undefined => ("fileTypes" in t ? t.fileTypes : undefined);

export function trickMatches(trick: Trick, files: string[]): boolean {
  if (!trick.steps.some(isFileStep)) return false;
  const types = fileTypesOf(trick.trigger);
  if (!types || types.length === 0) return files.length > 0;
  return files.length > 0 && files.every((f) => types.some((t) => sameType(t, extOf(f))));
}
