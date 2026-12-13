// Validates any settings change (from the Settings window or a restored
// backup) before it is stored. Pure, so it can be tested without Electron.
import path from "node:path";
import type { Settings } from "./store";
import { migrateAssistant } from "../shared/intel/settings";

/**
 * A saved settings object (from any version, 0.1 to 2.0) merged over the defaults. Older saves
 * miss newer fields; the nested assistant block gets a real migration. Pure; used by the store.
 */
export function mergeSettings(defaults: Settings, raw: unknown): Settings {
  const r = (raw && typeof raw === "object" ? raw : {}) as Partial<Settings>;
  return { ...defaults, ...r, assistant: migrateAssistant(r.assistant, r.watchActivity ?? defaults.watchActivity) };
}

const BOOL_KEYS = ["walking", "reduceMotion", "snapToBottom", "watchDownloads", "watchDesktop", "notifyLongTasks", "launchAtLogin", "hideDockIcon", "showTray", "outfitOfDay", "watchActivity", "checkUpdates"] as const;
const RANGES: [keyof Settings, number, number][] = [
  ["scale", 0.5, 2], ["opacity", 0.2, 1], ["walkSpeed", 1, 5], ["sleepAfterMin", 1, 120],
  ["focusMinutes", 1, 180], ["breakMinutes", 1, 60], ["lastTargetMB", 0.1, 4000],
];

export interface SanitizeContext {
  unlockedHats: string[];
  current: Settings;
  /** Restoring a backup may also bring back the allowed-folder list. */
  allowFolders?: boolean;
}

export function sanitizeSettingsPatch(raw: unknown, ctx: SanitizeContext): Partial<Settings> {
  const patch = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const out: Partial<Settings> = {};
  const num = (v: unknown, lo: number, hi: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : undefined);

  if (typeof patch.usageStats === "boolean") out.usageStats = patch.usageStats;
  if (typeof patch.petName === "string") out.petName = patch.petName.trim().slice(0, 30) || "Buddy";
  if (typeof patch.personality === "string" && ["chill", "hype", "sarcastic"].includes(patch.personality)) out.personality = patch.personality as Settings["personality"];
  if (typeof patch.speech === "string" && ["all", "less", "off"].includes(patch.speech)) out.speech = patch.speech as Settings["speech"];
  if (typeof patch.powerSaver === "string" && ["auto", "on", "off"].includes(patch.powerSaver)) out.powerSaver = patch.powerSaver as Settings["powerSaver"];
  for (const k of BOOL_KEYS) if (typeof patch[k] === "boolean") (out as Record<string, boolean>)[k] = patch[k] as boolean;
  for (const [k, lo, hi] of RANGES) {
    const v = num(patch[k], lo, hi);
    if (v !== undefined) (out as Record<string, number>)[k] = v;
  }
  const q = patch.quietHours as Settings["quietHours"] | undefined;
  if (q && typeof q === "object") {
    const hour = (h: unknown, d: number) => (typeof h === "number" && Number.isFinite(h) ? Math.min(23, Math.max(0, Math.round(h))) : d);
    out.quietHours = { enabled: !!q.enabled, from: hour(q.from, 22), to: hour(q.to, 8) };
  }
  if (Array.isArray(patch.ignoredSuggestions)) out.ignoredSuggestions = patch.ignoredSuggestions.filter((x): x is string => typeof x === "string").slice(0, 20);
  if (patch.hat === null || (typeof patch.hat === "string" && ctx.unlockedHats.includes(patch.hat))) out.hat = patch.hat as string | null;
  if (ctx.allowFolders && Array.isArray(patch.allowedFolders)) {
    out.allowedFolders = patch.allowedFolders.filter((f): f is string => typeof f === "string" && path.isAbsolute(f) && path.parse(f).root !== f).slice(0, 50);
  }
  // Never leave the app unreachable: with no Dock icon, keep the menu bar icon.
  const dockHidden = out.hideDockIcon ?? ctx.current.hideDockIcon;
  const trayShown = out.showTray ?? ctx.current.showTray;
  if (dockHidden && !trayShown) out.showTray = true;
  return out;
}
