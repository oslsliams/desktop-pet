import { describe, expect, it } from "vitest";
import { sanitizeSettingsPatch } from "../src/main/settings-sanitize";
import { TrickSchema } from "../src/shared/trick";

const current = {
  petName: "Kile", skin: "kile", personality: "sarcastic", allowedFolders: ["/Users/x/Downloads"], position: null, scale: 1, opacity: 1,
  walking: true, walkSpeed: 2, sleepAfterMin: 3, speech: "all", reduceMotion: false, snapToBottom: true, quietHours: { enabled: false, from: 22, to: 8 },
  pausedUntil: 0, watchDownloads: true, watchDesktop: false, ignoredSuggestions: [], lastTargetMB: 10, notifyLongTasks: true, focusMinutes: 25,
  breakMinutes: 5, launchAtLogin: false, hideDockIcon: false, showTray: true, hat: null,
} as const;
const ctx = { unlockedHats: ["sprout"], current: current as never };

describe("settings validation", () => {
  it("keeps good values, clamps ranges, drops unknown stuff", () => {
    const out = sanitizeSettingsPatch({ scale: 99, opacity: -1, skin: "nope", hat: "crown", personality: "evil", petName: "  Bo  ", evil: true }, ctx);
    expect(out).toEqual({ scale: 2, opacity: 0.2, petName: "Bo" });
  });
  it("ignores allowed folders from the Settings window, but restores safe ones from a backup", () => {
    expect(sanitizeSettingsPatch({ allowedFolders: ["/"] }, ctx)).toEqual({});
    expect(sanitizeSettingsPatch({ allowedFolders: ["/", "relative/dir", "/Users/x/Pictures", 5] }, { ...ctx, allowFolders: true })).toEqual({ allowedFolders: ["/Users/x/Pictures"] });
  });
  it("accepts only known battery saver modes", () => {
    expect(sanitizeSettingsPatch({ powerSaver: "on" }, ctx)).toEqual({ powerSaver: "on" });
    expect(sanitizeSettingsPatch({ powerSaver: "turbo" }, ctx)).toEqual({});
  });
  it("never hides both the Dock icon and the menu bar icon", () => {
    expect(sanitizeSettingsPatch({ hideDockIcon: true, showTray: false }, ctx)).toEqual({ hideDockIcon: true, showTray: true });
  });
});

describe("shortcut keys", () => {
  const t = (keys: string) => TrickSchema.safeParse({ name: "x", trigger: { type: "hotkey", keys }, steps: [{ action: "zip" }] }).success;
  it("need a modifier so they can't steal normal typing", () => {
    expect(t("A")).toBe(false);
    expect(t("Shift")).toBe(false);
    expect(t("CommandOrControl+Shift+K")).toBe(true);
    expect(t("Alt+5")).toBe(true);
  });
});
