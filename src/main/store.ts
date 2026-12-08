// Everything the app remembers lives in electron-store (a JSON file in the
// app's user-data folder): settings, taught tricks, progress, shelf, history.
import os from "node:os";
import path from "node:path";
import Store from "electron-store";
import { randomUUID } from "node:crypto";
import type { Personality } from "./speech";
import type { SavedTrick, Trick } from "../shared/trick";
import type { AvatarConfig } from "../shared/avatar";

export interface Settings {
  petName: string;
  skin: string;
  personality: Personality;
  allowedFolders: string[];
  position: { x: number; y: number } | null;
  // look & behaviour
  scale: number; // 0.75 | 1 | 1.25 | 1.5
  opacity: number; // 0.3 – 1
  walking: boolean;
  walkSpeed: number; // 1 – 4
  sleepAfterMin: number;
  speech: "all" | "less" | "off";
  /** Battery saver: "auto" = only when unplugged. */
  powerSaver: "auto" | "on" | "off";
  reduceMotion: boolean;
  snapToBottom: boolean;
  quietHours: { enabled: boolean; from: number; to: number };
  pausedUntil: number; // epoch ms, 0 = not paused
  // helping
  watchDownloads: boolean;
  watchDesktop: boolean;
  ignoredSuggestions: string[]; // suggestion kinds the user said "never" to
  lastTargetMB: number;
  notifyLongTasks: boolean;
  // focus
  focusMinutes: number;
  breakMinutes: number;
  // app
  launchAtLogin: boolean;
  hideDockIcon: boolean;
  showTray: boolean;
  hat: string | null;
}

export interface Progress {
  xp: number;
  streak: { count: number; lastDay: string | null; best: number; freezes: number };
  collection: Record<string, number>; // item id -> how many found
  newItems: string[];
  achievements: string[];
  stats: {
    files: number;
    tricks: number;
    bytesSaved: number;
    focusMinutes: number;
    adventures: number;
    tidied: number;
    taught: number;
    pets: number;
    eaten: number;
    expeditions: number;
  };
  lastHideDay: string | null;
  lastCatchDay: string | null;
  petXpToday: { day: string; xp: number };
  daily: { day: string; files: number };
  lastGreetingDay: string | null;
}

export interface RecentResult {
  at: string;
  trick: string;
  outputs: string[];
  created: string[];
  moved: { from: string; to: string }[];
  undone?: boolean;
}

export interface TummyEntry { id: string; original: string; stored: string; name: string; size: number; food: string; eatenAt: number }
export interface Tummy { entries: TummyEntry[]; fullness: number; updatedAt: number; digestDays: number }
export interface Postcard { at: number; zone: string; story: string; items: string[] }
export interface World {
  expedition: { zone: string; length: string; startAt: number; endAt: number } | null;
  postcards: Postcard[];
}

interface Schema {
  settings: Settings;
  tricks: SavedTrick[];
  progress: Progress;
  shelf: string[];
  recent: RecentResult[];
  avatar: AvatarConfig | null;
  tummy: Tummy;
  world: World;
}

const home = os.homedir();
export const DEFAULT_SETTINGS: Settings = {
  petName: "Buddy",
  skin: "kile",
  personality: "sarcastic",
  allowedFolders: [path.join(home, "Downloads"), path.join(home, "Desktop"), path.join(home, "Pictures"), path.join(home, "Documents")],
  position: null,
  scale: 1,
  opacity: 1,
  walking: true,
  walkSpeed: 2,
  sleepAfterMin: 3,
  speech: "all",
  powerSaver: "auto",
  reduceMotion: false,
  snapToBottom: true,
  quietHours: { enabled: false, from: 22, to: 8 },
  pausedUntil: 0,
  watchDownloads: true,
  watchDesktop: false,
  ignoredSuggestions: [],
  lastTargetMB: 10,
  notifyLongTasks: true,
  focusMinutes: 25,
  breakMinutes: 5,
  launchAtLogin: false,
  hideDockIcon: false,
  showTray: true,
  hat: null,
};
const DEFAULT_PROGRESS: Progress = {
  xp: 0,
  streak: { count: 0, lastDay: null, best: 0, freezes: 0 },
  collection: {},
  newItems: [],
  achievements: [],
  stats: { files: 0, tricks: 0, bytesSaved: 0, focusMinutes: 0, adventures: 0, tidied: 0, taught: 0, pets: 0, eaten: 0, expeditions: 0 },
  lastHideDay: null,
  lastCatchDay: null,
  petXpToday: { day: "", xp: 0 },
  daily: { day: "", files: 0 },
  lastGreetingDay: null,
};

const store = new Store<Schema>({
  name: "desktop-pet",
  defaults: {
    settings: DEFAULT_SETTINGS, tricks: [], progress: DEFAULT_PROGRESS, shelf: [], recent: [], avatar: null,
    tummy: { entries: [], fullness: 30, updatedAt: Date.now(), digestDays: 14 },
    world: { expedition: null, postcards: [] },
  },
});

// Older saves may miss newer fields: merge over the defaults.
export const getSettings = (): Settings => ({ ...DEFAULT_SETTINGS, ...store.get("settings") });
export function updateSettings(patch: Partial<Settings>): Settings {
  const next = { ...getSettings(), ...patch };
  store.set("settings", next);
  return next;
}
export function resetSettings(): Settings {
  const keep = getSettings();
  store.set("settings", { ...DEFAULT_SETTINGS, position: keep.position });
  return getSettings();
}

export const getProgress = (): Progress => {
  const p = store.get("progress");
  return { ...DEFAULT_PROGRESS, ...p, stats: { ...DEFAULT_PROGRESS.stats, ...p.stats }, streak: { ...DEFAULT_PROGRESS.streak, ...p.streak } };
};
export const setProgress = (p: Progress) => store.set("progress", p);

export const getTricks = (): SavedTrick[] => store.get("tricks");
const setTricks = (t: SavedTrick[]) => store.set("tricks", t);
export function saveTrick(trick: Trick): SavedTrick {
  const saved: SavedTrick = { ...trick, id: randomUUID(), createdAt: new Date().toISOString(), runs: 0 };
  setTricks([...getTricks(), saved]);
  return saved;
}
export function updateTrick(id: string, patch: Partial<SavedTrick>): void {
  setTricks(getTricks().map((t) => (t.id === id ? { ...t, ...patch, id } : t)));
}
export function deleteTrick(id: string): void {
  setTricks(getTricks().filter((t) => t.id !== id));
}

export const getShelf = (): string[] => store.get("shelf");
export const setShelf = (s: string[]) => store.set("shelf", [...new Set(s)].slice(0, 50));

export const getRecent = (): RecentResult[] => store.get("recent");
export function addRecent(r: RecentResult) {
  store.set("recent", [r, ...getRecent()].slice(0, 15));
}
export function markUndone(at: string) {
  store.set("recent", getRecent().map((r) => (r.at === at ? { ...r, undone: true } : r)));
}

export function exportAll() {
  return { version: 1, settings: getSettings(), tricks: getTricks(), progress: getProgress() };
}
export function importAll(data: { settings?: Partial<Settings>; tricks?: SavedTrick[]; progress?: Progress }, validTricks: SavedTrick[]) {
  if (data.settings) updateSettings({ ...data.settings, position: getSettings().position });
  if (validTricks.length) {
    const ids = new Set(getTricks().map((t) => t.id));
    setTricks([...getTricks(), ...validTricks.map((t) => (ids.has(t.id) ? { ...t, id: randomUUID() } : t))]);
  }
  if (data.progress && typeof data.progress.xp === "number") setProgress({ ...getProgress(), ...data.progress });
}

export const getAvatar = (): AvatarConfig | null => store.get("avatar");
export const setAvatar = (a: AvatarConfig) => store.set("avatar", a);

export const getTummy = (): Tummy => ({ entries: [], fullness: 30, updatedAt: Date.now(), digestDays: 14, ...(store.get("tummy") as Partial<Tummy>) });
export const setTummy = (t: Tummy) => store.set("tummy", t);
export const getWorld = (): World => ({ expedition: null, postcards: [], ...(store.get("world") as Partial<World>) });
export const setWorld = (w: World) => store.set("world", w);
