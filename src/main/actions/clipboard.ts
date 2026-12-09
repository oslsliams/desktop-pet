import type { z } from "zod";
import type { ClipboardStep } from "../../shared/trick";
import { TrickError } from "../safety";
import { Action } from "./types";

type Step = z.infer<typeof ClipboardStep>;

/**
 * Put the latest file on the clipboard. The clipboard itself belongs to the app (Electron),
 * so the app hands in `ctx.toClipboard`; this module stays testable in plain Node.
 * Counts as delivering the file: no extra copy is saved next to the original.
 */
export const clipboard: Action<Step> = async (items, _step, ctx) => {
  if (!ctx.toClipboard) throw new TrickError("The clipboard isn't available here.");
  const last = items[items.length - 1];
  if (!last) throw new TrickError("Nothing to copy.");
  await ctx.toClipboard(last.path);
  ctx.copied = last.path;
  return items.map((it) => (it === last ? { ...it, delivered: true } : it));
};
