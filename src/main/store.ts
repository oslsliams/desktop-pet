// Everything the app remembers lives in electron-store (a JSON file in the
// app's user-data folder): settings, taught tricks, progress, shelf, history.
import os from "node:os";
import path from "node:path";
import Store from "electron-store";
import { randomUUID } from "node:crypto";
import type { Personality } from "./speech";
import type { SavedTrick, Trick } from "../shared/trick";
import type { AvatarConfig } from "../shared/avatar";
import { DEFAULT_ASSISTANT, type AssistantSettings } from "../shared/intel/settings";
import { mergeSettings } from "./settings-sanitize";
import type { MemoryItem } from "../shared/intel/memory";
import type { Reminder } from "./intel/reminders";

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
  /** Each new day, put on one of the saved looks at random. */
  outfitOfDay: boolean;
  // focus
  focusMinutes: number;
  breakMinutes: number;
  // app
  launchAtLogin: boolean;
  hideDockIcon: boolean;
  showTray: boolean;
  /** Comment on what you're doing (front app / browser tab category). */
  watchActivity: boolean;
  /** Check GitHub for a newer version once a day. */
  checkUpdates: boolean;
  /** Anonymous usage stats: null = not asked yet, then the user's yes/no. */
  usageStats: boolean | null;
  hat: string | null;
  /** Kile 2.0: models, permissions, awareness, voice, developer mode (see shared/intel/settings.ts). */
  assistant: AssistantSettings;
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
  /** Saved looks (the wardrobe), newest first. */
  looks: { id: string; name: string; config: AvatarConfig; savedAt: string }[];
  /** For anonymous usage stats: install time and the last day/week reported (no identifiers). */
  usage?: { installedAt: number; lastDay: string; lastWeek: string };
  tummy: Tummy;
  world: World;
  /** The pet's memory of you, bond score and journal (see shared/bond.ts). */
  bond: unknown;
  /** Kile 2.0 timers and reminders (persisted so they survive a restart). */
  reminders?: unknown;
}

const home = os.homedir();
export const DEFAULT_SETTINGS: Settings = {
  petName: "Buddy",
  skin: "my-character",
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
  outfitOfDay: false,
  focusMinutes: 25,
  breakMinutes: 5,
  launchAtLogin: false,
  hideDockIcon: false,
  showTray: true,
  watchActivity: true,
  checkUpdates: true,
  usageStats: null,
  hat: null,
  assistant: DEFAULT_ASSISTANT,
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
  // Keep the save in memory. Without this, every read opened and parsed the whole file from disk,
  // and the movement loop reads settings many times per frame (hundreds of disk reads a second).
  cache: true,
  defaults: {
    settings: DEFAULT_SETTINGS, tricks: [], progress: DEFAULT_PROGRESS, shelf: [], recent: [], avatar: null, looks: [],
    tummy: { entries: [], fullness: 30, updatedAt: Date.now(), digestDays: 14 },
    world: { expedition: null, postcards: [] },
    bond: null,
  },
});

/**
 * Cached reads are frozen objects shared with the cache, so hand out copies: callers change
 * what they read (progress, world, tummy) before saving it back.
 */
const read = <K extends keyof Schema>(key: K): Schema[K] => structuredClone(store.get(key));

// Settings are read constantly (every movement frame) and change rarely: keep a merged copy.
let settingsMemo: Settings | null = null;
// Older saves may miss newer fields: merge over the defaults.
// The assistant block is nested, so it gets a real migration rather than a shallow merge.
export const getSettings = (): Settings => {
  if (!settingsMemo) settingsMemo = mergeSettings(DEFAULT_SETTINGS, read("settings"));
  return { ...settingsMemo, assistant: structuredClone(settingsMemo.assistant) };
};
export function updateSettings(patch: Partial<Settings>): Settings {
  const next = { ...getSettings(), ...patch };
  store.set("settings", next);
  settingsMemo = null;
  return next;
}
export function resetSettings(): Settings {
  const keep = getSettings();
  store.set("settings", { ...DEFAULT_SETTINGS, position: keep.position });
  settingsMemo = null;
  return getSettings();
}

export const getProgress = (): Progress => {
  const p = read("progress");
  return { ...DEFAULT_PROGRESS, ...p, stats: { ...DEFAULT_PROGRESS.stats, ...p.stats }, streak: { ...DEFAULT_PROGRESS.streak, ...p.streak } };
};
export const setProgress = (p: Progress) => store.set("progress", p);

export const getTricks = (): SavedTrick[] => read("tricks");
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

export const getShelf = (): string[] => read("shelf");
export const setShelf = (s: string[]) => store.set("shelf", [...new Set(s)].slice(0, 50));

export const getRecent = (): RecentResult[] => read("recent");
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

export const getAvatar = (): AvatarConfig | null => read("avatar");
export const setAvatar = (a: AvatarConfig) => store.set("avatar", a);
export const getUsage = () => ({ installedAt: Date.now(), lastDay: "", lastWeek: "", ...(read("usage") as object) }) as NonNullable<Schema["usage"]>;
export const setUsage = (u: NonNullable<Schema["usage"]>) => store.set("usage", u);
export const getLooks = (): Schema["looks"] => read("looks") ?? [];
export const setLooks = (l: Schema["looks"]) => store.set("looks", l.slice(0, 12));

export const getTummy = (): Tummy => ({ entries: [], fullness: 30, updatedAt: Date.now(), digestDays: 14, ...(read("tummy") as Partial<Tummy>) });
export const setTummy = (t: Tummy) => store.set("tummy", t);
export const getWorld = (): World => ({ expedition: null, postcards: [], ...(read("world") as Partial<World>) });
export const setWorld = (w: World) => store.set("world", w);
export const getBondRaw = (): unknown => read("bond");
export const setBondRaw = (b: unknown) => store.set("bond", b);

// ---- Kile 2.0 assistant data: its own file (kile-assistant.json), separate from the main save,
// so memory can be exported or wiped on its own. API keys are NOT here (see intel/keys.ts).
export interface Workspace { id: string; name: string; apps: string[]; folders: string[]; urls: string[]; createdAt: string }
export interface WorkflowRun { at: string; trick: string; trigger: string; ok: boolean; dryRun: boolean; summary: string }
interface AssistantData {
  memories: MemoryItem[];
  reminders: Reminder[];
  workspaces: Workspace[];
  /** What Kile did (action id, source, outcome, the app's one-line summary). No contents. */
  actions: { at: number; action: string; source: string; status: string; summary: string }[];
  workflowRuns: WorkflowRun[];
  notes: { id: string; text: string; at: string }[];
}
// Opened on first use only: launching the pet never reads your memories.
let assistantStoreMemo: Store<AssistantData> | null = null;
const assistantStore = () =>
  (assistantStoreMemo ??= new Store<AssistantData>({
    name: "kile-assistant",
    cache: true,
    defaults: { memories: [], reminders: [], workspaces: [], actions: [], workflowRuns: [], notes: [] },
  }));
const aread = <K extends keyof AssistantData>(k: K): AssistantData[K] => structuredClone(assistantStore().get(k) ?? ([] as never));
export const getMemories = () => aread("memories");
export const setMemories = (m: MemoryItem[]) => assistantStore().set("memories", m.slice(0, 300));
// Reminders live in the main save: at launch the app only needs to know whether any are waiting.
export const getReminders = (): Reminder[] => (Array.isArray(store.get("reminders")) ? structuredClone(store.get("reminders") as Reminder[]) : []);
export const setReminders = (r: Reminder[]) => store.set("reminders", r);
export const getWorkspaces = () => aread("workspaces");
export const setWorkspaces = (w: Workspace[]) => assistantStore().set("workspaces", w.slice(0, 30));
export const getActionLog = () => aread("actions");
export function addActionLog(e: AssistantData["actions"][number]) {
  assistantStore().set("actions", [e, ...aread("actions")].slice(0, 200));
}
export const clearActionLog = () => assistantStore().set("actions", []);
export const getWorkflowRuns = () => aread("workflowRuns");
export function addWorkflowRun(r: WorkflowRun) {
  assistantStore().set("workflowRuns", [r, ...aread("workflowRuns")].slice(0, 100));
}
export const getNotes = () => aread("notes");
export const setNotes = (n: AssistantData["notes"]) => assistantStore().set("notes", n.slice(0, 200));
