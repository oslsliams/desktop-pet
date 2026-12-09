// The part of a screen Kile may stand in: the work area (screen minus taskbar/Dock/menu bar).
// Windows reports no taskbar space when the taskbar auto-hides, or before Explorer has
// started at login. His floor would then be under the taskbar, so keep a taskbar's
// height free at the bottom there.
import type { Display, Rectangle } from "electron";

/** Windows 11's taskbar is 48 px tall (Windows 10: 40). In screen points (DIP). */
export const WIN_TASKBAR = 48;

export function usableArea(d: Pick<Display, "bounds" | "workArea">, platform: NodeJS.Platform = process.platform): Rectangle {
  const { bounds: b, workArea: w } = d;
  if (platform !== "win32") return w;
  const reserved = w.x !== b.x || w.y !== b.y || w.width !== b.width || w.height !== b.height;
  if (reserved) return w; // a visible taskbar on some edge: Windows already left room for it
  return { x: w.x, y: w.y, width: w.width, height: Math.max(100, w.height - WIN_TASKBAR) };
}
