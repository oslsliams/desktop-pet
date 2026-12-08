// Main process: windows, tray, menus, IPC, running tricks, the Downloads
// watcher, progress (XP/hats/streaks), focus + adventures and the shelf.
// All file processing happens here; the renderer only draws.
import "./profile"; // must stay first
import fs from "node:fs";
import path from "node:path";
import {
  app, BrowserWindow, clipboard, dialog, globalShortcut, ipcMain, Menu, MenuItemConstructorOptions,
  nativeImage, nativeTheme, Notification, powerMonitor, screen, shell, Tray,
} from "electron";
import ffmpegStatic from "ffmpeg-static";
import { DEFAULT_LINES, SpeechEvent } from "./speech";
import { BUILTIN_TRICKS } from "./tricks/builtin";
import { expandInputs, runTrick } from "./tricks/runner";
import { applyTidy, planTidy } from "./tricks/tidy";
import { assertAllowedFolder, expandHome, TrickError } from "./safety";
import { assetsDir, characterDir, characterReady, customSkinsDir, loadCharacter } from "./skins";
import { Suggestion, watchFolders } from "./watcher";
import { AVATAR_SKIN, renderAvatarSkin } from "./avatar-render";
import { PlayController } from "./play/controller";
import { FULL, favoriteFood, findSnacks, foodFor, fullnessNow, hungerLabel, FileInfo } from "../shared/feed";
import { LENGTHS, ZONES, rollExpedition } from "../shared/world";
import { BarkContext, newMemory, pickBark } from "../shared/barks";
import { randomUUID } from "node:crypto";
import { safeMove } from "./safety";
import { STARTER_AVATAR, sanitizeAvatar } from "../shared/avatar";
import * as store from "./store";
import { sanitizeSettingsPatch } from "./settings-sanitize";
import { SavedTrick, Trick, TrickSchema, trickMatches } from "../shared/trick";
import {
  ACHIEVEMENTS, HATS, ITEMS, XP, bumpStreak, dayKey, levelFor, levelProgress, rollItem, unlockedHats,
} from "../shared/progress";

const PET_W = 300;
const PET_H = 360;
const MB = 1024 * 1024;
let pet: BrowserWindow | null = null;
let settingsWin: BrowserWindow | null = null;
let teachWin: BrowserWindow | null = null;
let backpackWin: BrowserWindow | null = null;
let tray: Tray | null = null;
let quitting = false;

// ffmpeg-static points inside app.asar when packaged; the binary is unpacked next to it.
const ffmpegPath = String(ffmpegStatic).replace("app.asar", "app.asar.unpacked");

const rendererUrl = (win: BrowserWindow, view: string) => win.loadFile(path.join(__dirname, "../renderer/index.html"), { hash: view });
const preload = () => path.join(__dirname, "../preload/index.js");
const debugLife = process.argv.includes("--debug-life"); // developer aid: log behaviours and dialogue
const send = (channel: string, payload?: unknown) => {
  if (debugLife && ["pet:phys", "pet:say", "pet:react"].includes(channel)) console.log("LIFE", channel, JSON.stringify(payload));
  pet?.webContents.send(channel, payload);
};
const broadcast = (channel: string, payload?: unknown) => BrowserWindow.getAllWindows().forEach((w) => w.webContents.send(channel, payload));

// ============================================================ pet window

function clampToScreen(x: number, y: number) {
  const area = screen.getDisplayNearestPoint({ x: x + PET_W / 2, y: y + PET_H / 2 }).workArea;
  return {
    x: Math.min(Math.max(x, area.x - PET_W / 3), area.x + area.width - (PET_W * 2) / 3),
    y: Math.min(Math.max(y, area.y - PET_H / 2), area.y + area.height - PET_H),
  };
}

function createPet() {
  const { workArea } = screen.getPrimaryDisplay();
  const s = store.getSettings();
  const start = s.position ? clampToScreen(s.position.x, s.position.y) : { x: workArea.x + workArea.width - PET_W - 40, y: workArea.y + workArea.height - PET_H };
  pet = new BrowserWindow({
    width: PET_W,
    height: PET_H,
    ...start,
    transparent: true,
    frame: false,
    resizable: false,
    hasShadow: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    fullscreenable: false,
    focusable: true,
    backgroundColor: "#00000000",
    webPreferences: { preload: preload(), contextIsolation: true, sandbox: false, spellcheck: false },
  });
  pet.setAlwaysOnTop(true, "floating");
  pet.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  pet.setIgnoreMouseEvents(true, { forward: true });
  pet.setOpacity(s.opacity);
  rendererUrl(pet, "pet");
  pet.on("closed", () => (pet = null));
  pet.webContents.on("did-finish-load", pushState);
  startClickThroughWatcher();
}

// Clicks pass through everywhere except the regions the renderer reports
// (sprite, bubble, menus). Polling the cursor from the main process also works
// during an OS file drag, so dropping onto the pet works.
type Rect = { x: number; y: number; w: number; h: number };
let hitRects: Rect[] = [];
let interactive = false;

// Checking fast only matters when the cursor is near him: far away, a few checks a second is plenty.
function startClickThroughWatcher() {
  const check = (): number => {
    if (screenOff || !pet || pet.isDestroyed() || !pet.isVisible()) return 1000;
    const c = screen.getCursorScreenPoint();
    const b = pet.getBounds();
    const x = c.x - b.x;
    const y = c.y - b.y;
    const hit = hitRects.some((r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h);
    if (hit !== interactive) {
      interactive = hit;
      pet.setIgnoreMouseEvents(!hit, { forward: true });
    }
    const near = x > -120 && y > -120 && x < b.width + 120 && y < b.height + 120;
    return near || interactive ? 30 : saverOn() ? 300 : 150;
  };
  const loop = () => setTimeout(() => loop(), check());
  loop();
}

function savePosition() {
  if (!pet) return;
  const [x, y] = pet.getPosition();
  store.updateSettings({ position: { x, y } });
}

let lastLandingBark = 0;

function resetPosition() {
  if (!pet) return;
  const { workArea } = screen.getPrimaryDisplay();
  play?.setMode("idle");
  play?.teleport(workArea.x + workArea.width / 2, workArea.y + 200);
  pet.showInactive();
}

// ============================================================ desktop play (physics, runs, climbing)

let play: PlayController | null = null;
const footFromTop = () => PET_H - 6 - Math.round(14 * store.getSettings().scale);

function startPlay() {
  if (!pet) return;
  play = new PlayController({
    pet: () => pet,
    petSize: () => ({ w: PET_W, h: PET_H, footFromTop: footFromTop() }),
    send,
    canWander: () => {
      const st = store.getSettings();
      return st.walking && !st.reduceMotion && !isPaused() && !running && focus.mode === "idle";
    },
    walkSpeed: () => 0.8 + store.getSettings().walkSpeed * 0.7,
    // A hard landing can bounce and land again a moment later: one comment per fall.
    onBigLanding: (impact) => {
      if (Date.now() - lastLandingBark < 4000) return;
      lastLandingBark = Date.now();
      bark("landed", { impact });
    },
    savePosition: (x, y) => store.updateSettings({ position: { x, y } }),
    onEvent: (event, data) => {
      if (["grabbed", "thrown"].includes(event)) touched();
      // Direct reactions always get a line; things he does on his own only sometimes.
      const prompted = ["grabbed", "thrown", "ride", "floor-gone"].includes(event);
      if (prompted || Math.random() < 0.35) bark(event, data ?? {}, { unprompted: !prompted });
    },
    isLateNight: () => {
      const h = new Date().getHours();
      return h >= 23 || h < 4;
    },
    saver: saverOn,
    scale: () => store.getSettings().scale,
  });
  const [x, y] = pet.getPosition();
  play.start(x, y);
}

/** Re-apply the pet window's floating, all-desktops, shown state (unless he's away on purpose). */
function reassertPet() {
  if (!pet || pet.isDestroyed()) return;
  if (store.getWorld().expedition || focus.mode === "adventure") return;
  pet.setAlwaysOnTop(true, "floating");
  pet.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  if (!hiddenOnPurpose) pet.showInactive(); // respect "Hide pet"
}
let hiddenOnPurpose = false;

function togglePet(show?: boolean) {
  if (!pet) return;
  const visible = show ?? !pet.isVisible();
  hiddenOnPurpose = !visible;
  if (visible) pet.showInactive();
  else pet.hide();
  refreshTray();
}

// ============================================================ speech & state

const isPaused = () => store.getSettings().pausedUntil > Date.now();
function inQuietHours() {
  const q = store.getSettings().quietHours;
  if (!q.enabled) return false;
  const h = new Date().getHours();
  return q.from <= q.to ? h >= q.from && h < q.to : h >= q.from || h < q.to;
}
/** Chatter (greetings, sleepy lines) obeys speech mode, quiet hours and pause. */
const chatterAllowed = () => store.getSettings().speech === "all" && !inQuietHours() && !isPaused() && focus.mode !== "focus";

function line(event: SpeechEvent): string {
  const lines = DEFAULT_LINES[store.getSettings().personality][event] ?? DEFAULT_LINES.chill[event];
  return lines[Math.floor(Math.random() * lines.length)];
}

type BubbleAction = { label: string; kind: "reveal" | "open" | "copy" | "undo" | "run" | "dismiss" | "ignore"; payload?: unknown };

/**
 * Make the pet react. `important` messages (results, errors) always show unless
 * speech is fully off; when it's off, only errors show.
 */
function react(anim: string, text?: string, opts: { actions?: BubbleAction[]; important?: boolean; error?: boolean } = {}) {
  const mode = store.getSettings().speech;
  const show = opts.error || (mode !== "off" && (opts.important || chatterAllowed()));
  send("pet:react", { anim, text: show ? text : undefined, actions: show ? opts.actions : undefined, error: opts.error });
}

function pushState() {
  const s = store.getSettings();
  send("pet:state", {
    busy: running !== null,
    queue: queue.length,
    focus: { mode: focus.mode, endsAt: focus.endsAt, minutes: focus.minutes },
    shelf: store.getShelf().length,
    hat: s.hat,
    name: s.petName,
    look: { scale: s.scale, walking: s.walking && !isPaused(), walkSpeed: s.walkSpeed, sleepAfterMin: s.sleepAfterMin, reduceMotion: s.reduceMotion, saver: saverOn() },
    paused: isPaused(),
  });
  refreshTray();
}

// ============================================================ situational dialogue

const barkMemory = newMemory();
let lastUnprompted = 0;
let lastInteraction = Date.now();
const touched = () => (lastInteraction = Date.now());

function barkContext(extra: Partial<BarkContext> = {}): BarkContext {
  const s = store.getSettings();
  const now = new Date();
  const p = store.getProgress();
  return {
    personality: s.personality,
    name: s.petName,
    hour: now.getHours(),
    weekday: now.getDay(),
    month: now.getMonth() + 1,
    day: now.getDate(),
    windows: play?.windowCount(),
    fullness: fullnessNow(store.getTummy().fullness, store.getTummy().updatedAt),
    streak: p.streak.count,
    level: levelFor(p.xp),
    onBattery,
    minutesIgnored: (Date.now() - lastInteraction) / 60_000,
    ...extra,
  };
}

/**
 * Say something fitting. Unprompted chatter respects the talking setting,
 * quiet hours and pause, and is spaced out (at most one per 45 s).
 */
function bark(event: string, extra: Partial<BarkContext> = {}, opts: { unprompted?: boolean; anim?: string } = {}) {
  const st = store.getSettings();
  if (st.speech === "off" || isPaused()) return;
  if (opts.unprompted && (!chatterAllowed() || Date.now() - lastUnprompted < 45_000)) return;
  if (!opts.unprompted && st.speech === "less" && !["back", "hello"].includes(event)) return;
  const text = pickBark(event, barkContext(extra), barkMemory);
  if (!text) return;
  if (opts.unprompted) lastUnprompted = Date.now();
  send("pet:say", { text, anim: opts.anim });
}

// You stepping away and coming back (system idle time, no keystroke logging).
let userAway: { since: number } | null = null;
function checkPresence() {
  const idle = powerMonitor.getSystemIdleTime();
  if (!userAway && idle >= 300 && focus.mode === "idle" && !store.getWorld().expedition) {
    userAway = { since: Date.now() - idle * 1000 };
    if (play) play.asleep = true;
    bark("away", {}, { unprompted: true });
    setTimeout(() => userAway && send("pet:force-sleep", true), 4000);
  } else if (userAway && idle < 5) {
    const minutes = (Date.now() - userAway.since) / 60_000;
    userAway = null;
    if (play) play.asleep = false;
    send("pet:force-sleep", false);
    touched();
    setTimeout(() => bark("back", { awayMinutes: minutes }, { anim: "wave" }), 600);
  }
}

// Rare ambient remarks.
function scheduleAmbient() {
  setTimeout(() => {
    if (!userAway && pet?.isVisible() && play?.mode === "idle") bark("ambient", {}, { unprompted: true });
    scheduleAmbient();
  }, (3 + Math.random() * 4) * 60_000);
}

// ============================================================ progress

function awardXp(amount: number, why?: string) {
  if (amount <= 0) return;
  const p = store.getProgress();
  const before = levelFor(p.xp);
  p.xp += amount;
  store.setProgress(p);
  const after = levelFor(p.xp);
  if (after > before) {
    const hat = HATS.find((h) => h.level === after);
    react("happy", `${line("levelup")} Level ${after}!${hat ? ` Unlocked: ${hat.name}.` : ""}`, {
      important: true,
      actions: hat ? [{ label: "Wear it", kind: "run", payload: { wearHat: hat.id } }, { label: "OK", kind: "dismiss" }] : undefined,
    });
  }
  broadcast("progress:changed");
  void why;
}

/** Any real activity counts toward today's streak. */
function recordActivity() {
  const p = store.getProgress();
  const r = bumpStreak(p.streak);
  if (r.event === "same-day") return;
  p.streak = r.streak;
  store.setProgress(p);
  if (r.event === "froze") react("happy", `Streak saved with ${r.usedFreezes} freeze${r.usedFreezes > 1 ? "s" : ""}! ${r.streak.count} days`, { important: true });
  else if (r.event === "restarted") react("idle", "Welcome back! Fresh streak starts today.", { important: true });
  else if (r.streak.count > 1 && r.streak.count % 7 === 0) react("happy", `${r.streak.count}-day streak! You earned a streak freeze.`, { important: true });
  checkAchievements();
}

function bumpStats(patch: Partial<store.Progress["stats"]>) {
  const p = store.getProgress();
  for (const [k, v] of Object.entries(patch)) (p.stats as Record<string, number>)[k] += v as number;
  const today = dayKey();
  if (p.daily.day !== today) p.daily = { day: today, files: 0 };
  p.daily.files += patch.files ?? 0;
  store.setProgress(p);
  checkAchievements();
}

function checkAchievements() {
  const p = store.getProgress();
  const found = Object.keys(p.collection).length;
  const fresh = ACHIEVEMENTS.filter((a) => !p.achievements.includes(a.id) && a.test(p.stats, p.streak.best, found));
  if (!fresh.length) return;
  p.achievements.push(...fresh.map((a) => a.id));
  store.setProgress(p);
  const a = fresh[0];
  setTimeout(() => react("happy", `Achievement unlocked: ${a.name}! ${a.desc}.`, { important: true }), 3800);
  broadcast("progress:changed");
}

// ============================================================ running tricks

interface Job { id: string; files: string[]; targetMB?: number; fromSuggestion?: boolean; trick?: Trick; label?: string }
const queue: Job[] = [];
let running: { job: Job; abort: AbortController } | null = null;
const ownOutputs = new Map<string, number>(); // path -> time written, so the watcher ignores them

function resolveTrick(job: Job): { trick: Trick; label: string; saved?: SavedTrick } | null {
  if (job.trick) return { trick: job.trick, label: job.label ?? job.trick.name };
  const builtin = BUILTIN_TRICKS.find((b) => b.id === job.id);
  if (builtin) {
    const trick = builtin.asksTargetMB && job.targetMB ? { ...builtin.trick, steps: [{ action: "compress" as const, targetMB: job.targetMB }] } : builtin.trick;
    return { trick, label: builtin.label };
  }
  const saved = store.getTricks().find((t) => t.id === job.id);
  return saved ? { trick: saved, label: saved.name, saved } : null;
}

function enqueue(job: Job) {
  job.files = expandInputs(job.files);
  if (!job.files.length) return react("confused", "I couldn't find any files in that.", { error: true });
  queue.push(job);
  if (running) react("eating", `Got it, that's next in line (${queue.length} waiting).`, { important: true });
  pushState();
  void pump();
}

async function pump() {
  if (running || !queue.length) return;
  const job = queue.shift()!;
  const resolved = resolveTrick(job);
  if (!resolved) {
    react("confused", line("confused"), { error: true });
    return pump();
  }
  const abort = new AbortController();
  running = { job, abort };
  pushState();
  send("pet:progress", `Working on ${job.files.length} file${job.files.length > 1 ? "s" : ""}…`);
  const started = Date.now();
  try {
    const r = await runTrick(resolved.trick, job.files, {
      allowedFolders: store.getSettings().allowedFolders,
      ffmpegPath,
      label: resolved.label,
      signal: abort.signal,
      onProgress: (step, total) => send("pet:progress", total > 1 ? `Step ${step} of ${total}…` : "Working…"),
    });
    const now = Date.now();
    r.created.forEach((p) => ownOutputs.set(p, now));
    const at = new Date().toISOString();
    store.addRecent({ at, trick: resolved.trick.name, outputs: r.outputs, created: r.created, moved: r.moved });
    if (resolved.saved) store.updateTrick(resolved.saved.id, { runs: (resolved.saved.runs ?? 0) + 1, lastRun: at });
    const compressing = resolved.trick.steps.some((s) => s.action === "compress");
    const saved = compressing ? Math.max(0, r.inputBytes - r.outputBytes) : 0;
    bumpStats({ files: job.files.length, tricks: 1, bytesSaved: saved });
    recordActivity();
    awardXp(XP.trick(job.files.length) + (job.fromSuggestion ? XP.suggestionBonus : 0), "trick");
    const what = r.outputs.length === 1 ? path.basename(r.outputs[0]) : `${r.outputs.length} files`;
    const savedText = saved > 0.1 * MB ? ` Saved ${(saved / MB).toFixed(1)} MB.` : "";
    react("happy", `${line("happy")} Made ${what}.${savedText}`, {
      important: true,
      actions: r.outputs.length
        ? [
            { label: "Show", kind: "reveal", payload: r.outputs[0] },
            ...(r.outputs.length === 1 ? [{ label: "Open", kind: "open" as const, payload: r.outputs[0] }] : []),
            { label: "Copy path", kind: "copy", payload: r.outputs.join("\n") },
            { label: "Undo", kind: "undo", payload: at },
          ]
        : undefined,
    });
    if (store.getSettings().notifyLongTasks && now - started > 8000 && Notification.isSupported()) {
      const n = new Notification({ title: `${store.getSettings().petName} finished “${resolved.trick.name}”`, body: `Made ${what}.${savedText}` });
      n.on("click", () => r.outputs[0] && shell.showItemInFolder(r.outputs[0]));
      n.show();
    }
  } catch (e) {
    const msg = e instanceof TrickError ? e.message : `Something broke: ${(e as Error).message}`;
    if (!(e instanceof TrickError)) console.error(e);
    react("confused", msg, { error: true });
  } finally {
    running = null;
    send("pet:progress", null);
    pushState();
    void pump();
  }
}

function cancelRunning() {
  queue.length = 0;
  running?.abort.abort();
  pushState();
}

async function undo(at?: string) {
  const r = store.getRecent().find((x) => (at ? x.at === at : !x.undone));
  if (!r || r.undone) return react("confused", "Nothing to undo.", { important: true });
  let n = 0;
  for (const f of r.created) {
    try {
      await shell.trashItem(f); // to the Trash, never deleted outright
      n++;
    } catch {
      /* already gone */
    }
  }
  for (const m of [...r.moved].reverse()) {
    try {
      if (!fs.existsSync(m.from) && fs.existsSync(m.to)) {
        fs.mkdirSync(path.dirname(m.from), { recursive: true });
        fs.renameSync(m.to, m.from);
        n++;
      }
    } catch {
      /* moved again since; leave it */
    }
  }
  store.markUndone(r.at);
  syncTummyAfterUndo();
  react("idle", n ? `Undone. ${r.created.length ? "New files went to the Trash" : "Files moved back"}.` : "Those files were already gone.", { important: true });
}

// ============================================================ tidy

async function tidy(which: "Downloads" | "Desktop") {
  const dir = path.join(app.getPath("home"), which);
  try {
    assertAllowedFolder(dir, store.getSettings().allowedFolders);
  } catch (e) {
    return react("confused", (e as Error).message, { error: true });
  }
  const plan = await planTidy(dir);
  if (!plan.length) return react("happy", `Your ${which} folder is already tidy!`, { important: true });
  const counts = plan.reduce<Record<string, number>>((acc, m) => ((acc[m.folder] = (acc[m.folder] ?? 0) + 1), acc), {});
  const { response } = await dialog.showMessageBox({
    type: "question",
    buttons: ["Tidy up", "Cancel"],
    defaultId: 0,
    cancelId: 1,
    message: `Sort ${plan.length} files in ${which} into folders?`,
    detail: Object.entries(counts).map(([f, n]) => `${f}: ${n}`).join("\n") + "\n\nFiles are only moved, never deleted or overwritten. You can undo this.",
  });
  if (response !== 0) return;
  const moved = await applyTidy(dir, plan);
  const at = new Date().toISOString();
  store.addRecent({ at, trick: `Tidy ${which}`, outputs: [dir], created: [], moved });
  bumpStats({ tidied: 1, files: moved.length });
  recordActivity();
  awardXp(XP.tidy, "tidy");
  react("happy", `${line("happy")} Sorted ${moved.length} files.`, {
    important: true,
    actions: [{ label: "Show", kind: "open", payload: dir }, { label: "Undo", kind: "undo", payload: at }],
  });
}

// ============================================================ watcher (the pet notices things)

let stopWatching: (() => void) | null = null;
const lastSuggestion = new Map<string, number>();

function restartWatcher() {
  stopWatching?.();
  stopWatching = null;
  const s = store.getSettings();
  const folders = [s.watchDownloads && app.getPath("downloads"), s.watchDesktop && app.getPath("desktop")].filter(Boolean) as string[];
  if (!folders.length) return;
  stopWatching = watchFolders({
    folders,
    isOwnOutput: (p) => {
      const t = ownOutputs.get(p);
      return t !== undefined && Date.now() - t < 120_000;
    },
    onSuggest: (sg: Suggestion) => {
      const st = store.getSettings();
      if (st.ignoredSuggestions.includes(sg.kind) || isPaused() || inQuietHours() || focus.mode === "focus" || st.speech === "off") return;
      // Don't nag: at most one suggestion of a kind per 20 seconds.
      if (Date.now() - (lastSuggestion.get(sg.kind) ?? 0) < 20_000) return;
      lastSuggestion.set(sg.kind, Date.now());
      play?.react("surprised", 1400);
      send("pet:suggest", sg);
    },
  });
}

// ============================================================ focus & adventures

const focus: { mode: "idle" | "focus" | "adventure"; endsAt: number; minutes: number; timer?: NodeJS.Timeout } = { mode: "idle", endsAt: 0, minutes: 0 };

function startFocus(minutes = store.getSettings().focusMinutes) {
  if (focus.mode !== "idle") stopFocus(false);
  focus.mode = "focus";
  focus.minutes = Math.max(1, Math.min(180, Math.round(minutes)));
  focus.endsAt = Date.now() + focus.minutes * 60_000;
  clearTimeout(focus.timer);
  focus.timer = setTimeout(finishFocus, focus.minutes * 60_000);
  react("idle", `${line("focusStart")} (${focus.minutes} min)`, { important: true });
  pushState();
}

function stopFocus(announce = true) {
  clearTimeout(focus.timer);
  const wasAdventure = focus.mode === "adventure";
  focus.mode = "idle";
  focus.endsAt = 0;
  if (wasAdventure) togglePet(true);
  if (announce) react("idle", "Focus stopped. No worries, we'll try again later.", { important: true });
  pushState();
}

function finishFocus() {
  const minutes = focus.minutes;
  bumpStats({ focusMinutes: minutes });
  recordActivity();
  awardXp(minutes * XP.focusPerMinute, "focus");
  const breakMin = store.getSettings().breakMinutes;
  if (Notification.isSupported()) new Notification({ title: "Focus session done!", body: `${minutes} minutes. Take a ${breakMin}-minute break.` }).show();
  // Off on an adventure for the length of the break.
  react("happy", `${line("focusEnd")} I'm off on an adventure. Back in ${breakMin} min!`, { important: true });
  focus.mode = "adventure";
  focus.endsAt = Date.now() + breakMin * 60_000;
  pushState();
  setTimeout(() => focus.mode === "adventure" && pet?.hide(), 3500);
  focus.timer = setTimeout(() => returnFromAdventure(minutes), breakMin * 60_000);
}

function returnFromAdventure(focusMinutes: number) {
  const item = rollItem(focusMinutes);
  const p = store.getProgress();
  const firstTime = !p.collection[item.id];
  p.collection[item.id] = (p.collection[item.id] ?? 0) + 1;
  if (firstTime) p.newItems = [...new Set([...p.newItems, item.id])];
  p.stats.adventures += 1;
  store.setProgress(p);
  focus.mode = "idle";
  focus.endsAt = 0;
  togglePet(true);
  react("happy", `${line("back")} I found a ${item.name.toLowerCase()}${firstTime ? " (new!)" : ""}. Break's over!`, {
    important: true,
    actions: [{ label: "Backpack", kind: "run", payload: { open: "backpack" } }, { label: "Focus again", kind: "run", payload: { focus: true } }],
  });
  checkAchievements();
  broadcast("progress:changed");
  pushState();
}

// ============================================================ shelf

function addToShelf(files: string[]) {
  const existing = store.getShelf();
  store.setShelf([...existing, ...files.filter((f) => fs.existsSync(f))]);
  react("eating", `Holding ${store.getShelf().length} file${store.getShelf().length === 1 ? "" : "s"} for you. Drag them out of my shelf whenever.`, { important: true });
  pushState();
}

function shelfItems() {
  const alive = store.getShelf().filter((f) => fs.existsSync(f));
  if (alive.length !== store.getShelf().length) store.setShelf(alive);
  return alive.map((f) => ({ path: f, name: path.basename(f), size: fs.statSync(f).size }));
}

const thumbCache = new Map<string, string>();
async function thumbnail(file: string): Promise<string | null> {
  if (thumbCache.has(file)) return thumbCache.get(file)!;
  try {
    const img = await nativeImage.createThumbnailFromPath(file, { width: 96, height: 96 });
    const url = img.isEmpty() ? null : img.toDataURL();
    if (url) thumbCache.set(file, url);
    return url;
  } catch {
    return null;
  }
}


// ============================================================ feed the pet (files go to his tummy, never deleted)

const tummyDir = () => path.join(app.getPath("userData"), "tummy");

function tummyState() {
  const t = store.getTummy();
  const fullness = fullnessNow(t.fullness, t.updatedAt);
  return { ...t, fullness, mood: hungerLabel(fullness), favorite: favoriteFood(dayKey()) };
}

async function eatFiles(paths: string[]) {
  const files = expandInputs(paths).filter((f) => {
    try {
      return fs.statSync(f).isFile() && !f.startsWith(tummyDir());
    } catch {
      return false;
    }
  });
  if (!files.length) return react("confused", "There's nothing in there I can eat.", { error: true });
  const t = store.getTummy();
  let full = fullnessNow(t.fullness, t.updatedAt);
  if (full >= FULL - 2) return react("idle", "I'm stuffed! Come back in a bit and I'll eat more.", { important: true });
  const fav = favoriteFood(dayKey());
  const eaten: { food: string; emoji: string }[] = [];
  const moved: { from: string; to: string }[] = [];
  let favCount = 0;
  for (const f of files) {
    if (full >= FULL) break;
    const size = fs.statSync(f).size;
    const food = foodFor(path.basename(f), size);
    const id = randomUUID();
    try {
      const stored = await safeMove(f, path.join(tummyDir(), id), path.basename(f));
      t.entries.unshift({ id, original: f, stored, name: path.basename(f), size, food: food.id, eatenAt: Date.now() });
      moved.push({ from: f, to: stored });
      eaten.push({ food: food.id, emoji: food.emoji });
      full = Math.min(FULL, full + food.fill);
      if (food.id === fav.id) favCount++;
    } catch (e) {
      console.error(e);
    }
  }
  t.fullness = full;
  t.updatedAt = Date.now();
  store.setTummy(t);
  if (!eaten.length) return react("confused", "Hmm, I couldn't get those into my mouth.", { error: true });
  const at = new Date().toISOString();
  store.addRecent({ at, trick: `${store.getSettings().petName} ate ${eaten.length} snack${eaten.length > 1 ? "s" : ""}`, outputs: [], created: [], moved });
  bumpStats({ eaten: eaten.length });
  recordActivity();
  awardXp(eaten.length * 2 + favCount * 5, "eat");
  send("pet:munch", eaten.slice(0, 8).map((e) => e.food)); // food ids → icons in the pet window
  const left = files.length - eaten.length;
  const yum = favCount ? ` My favourite today is ${fav.name}! Bonus XP!` : "";
  const msg = left > 0 ? `Nom! Ate ${eaten.length}. I'm stuffed, saving the other ${left} for later.` : `Nom nom! ${eaten.length} snack${eaten.length > 1 ? "s" : ""} down.${yum}`;
  react("eating", msg, { important: true, actions: [{ label: "Spit it out (undo)", kind: "undo", payload: at }, { label: "Tummy", kind: "run", payload: { open: "world:tummy" } }] });
  broadcast("world:changed");
  setTimeout(() => react("happy"), 1600);
}

async function spitOut(id: string) {
  const t = store.getTummy();
  const e = t.entries.find((x) => x.id === id);
  if (!e) return false;
  try {
    await safeMove(e.stored, path.dirname(e.original), e.name);
  } catch {
    return false;
  }
  t.entries = t.entries.filter((x) => x.id !== id);
  store.setTummy(t);
  broadcast("world:changed");
  return true;
}

/** After the digest period, eaten files move to the system Trash (still recoverable there). */
async function digest() {
  const t = store.getTummy();
  const limit = Date.now() - t.digestDays * 86_400_000;
  const keep = [];
  for (const e of t.entries) {
    if (e.eatenAt < limit) {
      try {
        if (fs.existsSync(e.stored)) await shell.trashItem(e.stored);
        fs.rmSync(path.dirname(e.stored), { recursive: true, force: true }); // the now-empty holder folder
      } catch {
        keep.push(e);
      }
    } else keep.push(e);
  }
  if (keep.length !== t.entries.length) {
    t.entries = keep;
    store.setTummy(t);
  }
}

/** Remove tummy entries whose files were moved back by Undo. */
function syncTummyAfterUndo() {
  const t = store.getTummy();
  const alive = t.entries.filter((e) => fs.existsSync(e.stored));
  if (alive.length !== t.entries.length) {
    t.entries = alive;
    store.setTummy(t);
    broadcast("world:changed");
  }
}

function scanSnacks() {
  const allowed = store.getSettings().allowedFolders;
  const dirs = [app.getPath("desktop"), app.getPath("downloads")].filter((d) => {
    try {
      assertAllowedFolder(d, allowed);
      return true;
    } catch {
      return false;
    }
  });
  const files: FileInfo[] = [];
  for (const dir of dirs) {
    try {
      for (const name of fs.readdirSync(dir)) {
        const full = path.join(dir, name);
        const st = fs.statSync(full);
        if (st.isFile()) files.push({ path: full, name, dir, size: st.size, mtimeMs: st.mtimeMs });
      }
    } catch {
      /* unreadable folder */
    }
  }
  return findSnacks(files).slice(0, 200);
}

// ============================================================ expeditions

const expeditionActive = () => !!store.getWorld().expedition;

function sendExpedition(zoneId: string, lengthId: string) {
  const zone = ZONES.find((z) => z.id === zoneId);
  const len = LENGTHS.find((l) => l.id === lengthId);
  if (!zone || !len) return { ok: false, reason: "Unknown trip." };
  if (levelFor(store.getProgress().xp) < zone.level) return { ok: false, reason: `${zone.name} unlocks at level ${zone.level}.` };
  if (expeditionActive() || focus.mode !== "idle") return { ok: false, reason: `${store.getSettings().petName} is busy right now.` };
  const w = store.getWorld();
  const now = Date.now();
  w.expedition = { zone: zone.id, length: len.id, startAt: now, endAt: now + len.minutes * 60_000 };
  store.setWorld(w);
  play?.setMode("idle");
  react("happy", `Off to ${zone.name}! Back in ${len.minutes >= 60 ? `${len.minutes / 60} h` : `${len.minutes} min`}.`, { important: true });
  setTimeout(() => {
    if (!store.getWorld().expedition) return;
    play?.setMode("away");
    pet?.hide();
    refreshTray();
  }, 2600);
  broadcast("world:changed");
  pushState();
  return { ok: true };
}

function returnFromExpedition(early = false) {
  const w = store.getWorld();
  const ex = w.expedition;
  if (!ex) return;
  const fraction = early ? Math.min(1, (Date.now() - ex.startAt) / (ex.endAt - ex.startAt)) : 1;
  const r = rollExpedition(ex.zone, ex.length, Math.random, fraction);
  const p = store.getProgress();
  for (const it of r.items) {
    if (!p.collection[it.id]) p.newItems = [...new Set([...p.newItems, it.id])];
    p.collection[it.id] = (p.collection[it.id] ?? 0) + 1;
  }
  p.stats.expeditions += 1;
  store.setProgress(p);
  const now = Date.now();
  const story = early ? `Came home early from ${ZONES.find((z) => z.id === ex.zone)?.name}. ${r.items.length ? `Found ${r.items.map((i) => i.name.toLowerCase()).join(", ")}.` : "Didn't find much yet!"}` : r.story;
  w.postcards = [{ at: now, zone: ex.zone, story, items: r.items.map((i) => i.id) }, ...w.postcards].slice(0, 30);
  w.expedition = null;
  store.setWorld(w);
  recordActivity();
  awardXp(r.xp, "expedition");
  checkAchievements();
  // Walk back in from the side of the screen.
  if (pet) {
    const area = screen.getPrimaryDisplay().workArea;
    play?.setMode("idle");
    play?.teleport(area.x + 30, area.y + area.height - 200, 7);
    pet.showInactive();
  }
  setTimeout(() => react("happy", story, { important: true, actions: [{ label: "See loot", kind: "run", payload: { open: "world:explore" } }, { label: "Go again", kind: "run", payload: { open: "world:explore" } }] }), 900);
  broadcast("world:changed");
  broadcast("progress:changed");
  pushState();
}

/** Expedition timer (runs every few seconds and at startup). */
function checkWorld() {
  const w = store.getWorld();
  if (w.expedition && Date.now() >= w.expedition.endAt) returnFromExpedition(false);
}

// ============================================================ tray, menus, windows

// A tiny fallback icon (purple dot) for drags when no thumbnail is available.
const FALLBACK_ICON = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAwElEQVQ4ja1SQQ6CQAzkEeqrtI0GHuOWhCh8D+FAG+MrFD2jqUZcAmwAadJTM9NpZzxv7oq2+YpQEgLJCOWhbVBOBiXWmRNMwAEhl4Ty7G4uQyh8F7jqB9ckVYskest2bW62Qb7tg8vytx0lGQquG/hYExiQfCyBPtYmuI9WgFxaJ/Dg++0/WA5I9t8JKPEEBYfJNhLwNVqfF40shFD4Q4NEG9l1plFJ9Dmuzb3gb2nCNCSEnKq9H4s51ZtbsueoF9Odr9dsdnTQAAAAAElFTkSuQmCC";
function dragIcon(img: Electron.NativeImage | null) {
  if (img && !img.isEmpty()) return img;
  const t = trayIcon();
  return t.isEmpty() ? nativeImage.createFromDataURL(FALLBACK_ICON) : t;
}

function trayIcon() {
  const img = nativeImage.createFromPath(path.join(characterDir(), "preview.png"));
  return img.isEmpty() ? nativeImage.createEmpty() : img.resize({ width: 20, height: 20 });
}

function fmtCountdown(ms: number) {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function refreshTray() {
  const s = store.getSettings();
  if (!s.showTray) {
    tray?.destroy();
    tray = null;
    return;
  }
  if (!tray) {
    tray = new Tray(trayIcon());
    tray.on("click", () => tray?.popUpContextMenu());
  }
  const label = focus.mode === "focus" ? `Focus ${fmtCountdown(focus.endsAt - Date.now())}` : focus.mode === "adventure" ? `Away ${fmtCountdown(focus.endsAt - Date.now())}` : "";
  if (process.platform === "darwin") tray.setTitle(label);
  tray.setToolTip(`${s.petName}${label ? ` · ${label}` : ""}`);
  tray.setContextMenu(Menu.buildFromTemplate(mainMenuTemplate(true)));
}
setInterval(() => focus.mode !== "idle" && tray && process.platform === "darwin" && tray.setTitle(`${focus.mode === "focus" ? "Focus" : "Away"} ${fmtCountdown(focus.endsAt - Date.now())}`), 1000);

function mainMenuTemplate(inTray: boolean): MenuItemConstructorOptions[] {
  const s = store.getSettings();
  const taught = [...store.getTricks()].sort((a, b) => (b.runs ?? 0) - (a.runs ?? 0));
  const recent = store.getRecent().slice(0, 8);
  const shelf = store.getShelf();
  const p = store.getProgress();
  const lp = levelProgress(p.xp);
  return [
    ...(inTray ? [{ label: pet?.isVisible() ? `Hide ${s.petName}` : `Show ${s.petName}`, accelerator: "CommandOrControl+Alt+P", click: () => togglePet() }, { type: "separator" as const }] : []),
    { label: `Level ${lp.level} · ${lp.into}/${lp.needed} XP · ${p.streak.count}-day streak`, enabled: false },
    ...(running ? [{ label: "Cancel current job", click: cancelRunning }] : []),
    {
      label: "Focus",
      submenu: focus.mode === "idle"
        ? [
            ...[15, 25, 50].map((m) => ({ label: `${m} minutes`, click: () => startFocus(m) })),
            { label: `My usual (${s.focusMinutes} min)`, accelerator: "CommandOrControl+Alt+F", click: () => startFocus() },
          ]
        : [{ label: focus.mode === "focus" ? `Stop focus (${fmtCountdown(focus.endsAt - Date.now())} left)` : "Call back from adventure", click: () => (focus.mode === "adventure" ? returnFromAdventure(focus.minutes) : stopFocus()) }],
    },
    ...(store.getWorld().expedition
      ? [{ label: `Exploring ${ZONES.find((z) => z.id === store.getWorld().expedition!.zone)?.name} · back in ${fmtCountdown(store.getWorld().expedition!.endAt - Date.now())}`, enabled: false }, { label: "Call back early", click: () => returnFromExpedition(true) }]
      : []),
    { label: `${s.petName}'s World…`, click: () => openWorld("explore") },
    {
      label: "Feed",
      submenu: [
        { label: `Tummy: ${tummyState().mood} (${Math.round(tummyState().fullness)}%)`, enabled: false },
        { label: `Today's favourite: ${favoriteFood(dayKey()).name}`, enabled: false },
        { label: "Sniff out snacks…", click: () => openWorld("snacks") },
        { label: "What's in my tummy…", click: () => openWorld("tummy") },
        { type: "separator" },
        { label: "Tip: drop files on me and pick “Feed”", enabled: false },
      ],
    },
    {
      label: "Tricks",
      submenu: [
        { label: "Tidy Downloads", click: () => tidy("Downloads") },
        { label: "Tidy Desktop", click: () => tidy("Desktop") },
        { type: "separator" },
        ...(taught.length
          ? taught.map((t) => ({ label: `${t.disabled ? "(off) " : ""}${t.name}${t.trigger.type === "hotkey" ? `  (${t.trigger.keys})` : ""}`, enabled: !t.disabled, click: () => pickFilesAndRun(t) }))
          : [{ label: "No taught tricks yet", enabled: false }]),
        { type: "separator" },
        { label: "Tip: drop files on me to convert, compress, merge…", enabled: false },
      ],
    },
    {
      label: `Shelf (${shelf.length})`,
      submenu: [
        { label: "Show shelf", enabled: shelf.length > 0, click: () => send("pet:open-shelf") },
        ...shelf.slice(0, 10).map((f) => ({ label: path.basename(f), click: () => shell.showItemInFolder(f) })),
        { type: "separator" },
        { label: "Clear shelf", enabled: shelf.length > 0, click: () => (store.setShelf([]), pushState()) },
      ],
    },
    {
      label: "Recent",
      submenu: recent.length
        ? [
            ...recent.map((r) => ({ label: `${r.undone ? "↩︎ " : ""}${r.trick} · ${new Date(r.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`, click: () => r.outputs[0] && shell.showItemInFolder(r.outputs[0]) })),
            { type: "separator" },
            { label: "Undo last", click: () => undo() },
          ]
        : [{ label: "Nothing yet", enabled: false }],
    },
    { type: "separator" },
    { label: "Teach a Trick…", accelerator: "CommandOrControl+Alt+T", click: () => openTeach() },
    { label: "Backpack…", click: () => openBackpack() },
    { label: "Character Creator…", click: () => openCustomize() },
    {
      label: isPaused() ? "Resume (paused)" : "Pause for 1 hour",
      click: () => {
        store.updateSettings({ pausedUntil: isPaused() ? 0 : Date.now() + 3_600_000 });
        react("sleep", isPaused() ? "Pausing for an hour. Shh." : "I'm back!", { important: true });
        pushState();
      },
    },
    { label: "Reset position", click: resetPosition },
    { label: "Settings…", accelerator: "CommandOrControl+,", click: () => openSettings() },
    { type: "separator" },
    { label: `Quit ${s.petName}`, click: () => app.quit() },
  ];
}

function showContextMenu() {
  Menu.buildFromTemplate(mainMenuTemplate(false)).popup({ window: pet ?? undefined });
}

function openWindow(existing: BrowserWindow | null, view: string, title: string, w: number, h: number): BrowserWindow {
  if (existing && !existing.isDestroyed()) {
    if (existing.webContents.getURL().split("#")[1] !== view) rendererUrl(existing, view);
    existing.show();
    existing.focus();
    return existing;
  }
  const win = new BrowserWindow({
    width: w,
    height: h,
    title,
    minWidth: 380,
    minHeight: 400,
    backgroundColor: nativeTheme.shouldUseDarkColors ? "#1d1a21" : "#fbf8f4",
    webPreferences: { preload: preload(), contextIsolation: true, sandbox: false },
  });
  win.setMenuBarVisibility(false);
  rendererUrl(win, view);
  return win;
}

let worldWin: BrowserWindow | null = null;
const openWorld = (tab = "explore") => (worldWin = openWindow(worldWin, `world:${tab}`, `${store.getSettings().petName}'s World`, 760, 780));
let customizeWin: BrowserWindow | null = null;
const openCustomize = () => (customizeWin = openWindow(customizeWin, "customize", "Character Creator", 900, 780));
const openSettings = () => (settingsWin = openWindow(settingsWin, "settings", "Settings", 600, 760));
const openBackpack = () => {
  backpackWin = openWindow(backpackWin, "backpack", "Backpack", 620, 760);
  const p = store.getProgress();
  p.newItems = [];
  store.setProgress(p);
};
function openTeach(editId?: string) {
  teachWin = openWindow(teachWin, editId ? `teach:${editId}` : "teach", editId ? "Edit Trick" : "Teach a Trick", 560, 760);
  react("idle", line("teach"));
}

// ============================================================ hotkeys, login item, dock

function registerHotkeys() {
  globalShortcut.unregisterAll();
  const safe = (keys: string, fn: () => void) => {
    try {
      return globalShortcut.register(keys, fn);
    } catch {
      return false;
    }
  };
  safe("CommandOrControl+Alt+P", () => togglePet());
  safe("CommandOrControl+Alt+F", () => (focus.mode === "idle" ? startFocus() : stopFocus()));
  safe("CommandOrControl+Alt+T", () => openTeach());
  for (const t of store.getTricks()) {
    if (t.trigger.type !== "hotkey" || t.disabled) continue;
    if (!safe(t.trigger.keys, () => pickFilesAndRun(t))) {
      setTimeout(() => react("confused", `Couldn't use ${t.trigger.type === "hotkey" ? t.trigger.keys : ""} for “${t.name}”. Another app may own that shortcut.`, { error: true }), 4000);
    }
  }
}

async function pickFilesAndRun(trick: SavedTrick | Trick, id?: string) {
  const types = trick.trigger.fileTypes;
  const res = await dialog.showOpenDialog({
    title: `Choose files for “${trick.name}”`,
    properties: ["openFile", "multiSelections"],
    filters: types?.length ? [{ name: trick.name, extensions: types }] : undefined,
  });
  if (res.canceled || !res.filePaths.length) return;
  if ("id" in trick) enqueue({ id: trick.id, files: res.filePaths });
  else enqueue({ id: id ?? "test", files: res.filePaths, trick, label: trick.name });
}

function applySystemSettings() {
  const s = store.getSettings();
  try {
    // Only touch the login item when the choice actually changes.
    if (app.getLoginItemSettings().openAtLogin !== s.launchAtLogin) app.setLoginItemSettings({ openAtLogin: s.launchAtLogin });
  } catch {
    /* not supported in this environment */
  }
  if (process.platform === "darwin") {
    if (s.hideDockIcon) app.dock?.hide();
    else void app.dock?.show();
  }
  pet?.setOpacity(s.opacity);
  refreshTray();
}

// ============================================================ IPC

function warningsFor(trick: Trick, ignoreId?: string): { folder?: string; text: string }[] {
  const out: { folder?: string; text: string }[] = [];
  const allowed = store.getSettings().allowedFolders;
  for (const s of trick.steps) {
    if (s.action === "move" || s.action === "copy") {
      try {
        assertAllowedFolder(s.folder, allowed);
      } catch {
        out.push({ folder: s.folder, text: `${s.folder} isn't an allowed folder yet.` });
      }
    }
  }
  if (trick.trigger.type === "hotkey") {
    const keys = trick.trigger.keys;
    if (["CommandOrControl+Alt+P", "CommandOrControl+Alt+F", "CommandOrControl+Alt+T"].includes(keys)) out.push({ text: `${keys} is used by the app itself. Pick another shortcut.` });
    else if (store.getTricks().some((t) => t.id !== ignoreId && t.trigger.type === "hotkey" && t.trigger.keys === keys)) out.push({ text: `Another trick already uses ${keys}.` });
  }
  const steps = trick.steps.map((s) => s.action);
  if (steps.includes("merge_pdf") && trick.trigger.fileTypes?.length && !trick.trigger.fileTypes.some((t) => t === "pdf")) out.push({ text: "Merging needs PDFs (or images) as input." });
  return out;
}

function menuTricksFor(files: string[]) {
  const builtins = BUILTIN_TRICKS.filter((b) => trickMatches(b.trick, files) && (!b.accepts || b.accepts(files))).map((b) => ({
    id: b.id,
    name: b.trick.name,
    icon: b.icon,
    asksTargetMB: !!b.asksTargetMB,
  }));
  const taught = store
    .getTricks()
    .filter((t) => !t.disabled && t.trigger.type === "drop" && trickMatches(t, files))
    .sort((a, b) => (b.runs ?? 0) - (a.runs ?? 0)) // most-used first
    .map((t) => ({ id: t.id, name: t.name, icon: "wand", asksTargetMB: false }));
  return [...taught, ...builtins];
}

function registerIpc() {
  // --- pet window
  ipcMain.on("pet:hit-rects", (_e, rects: Rect[]) => (hitRects = Array.isArray(rects) ? rects.slice(0, 12) : []));
  // Picking the pet up and throwing him: the physics loop does the moving.
  ipcMain.on("pet:drag-start", () => play?.grabPet());
  ipcMain.on("pet:drag-end", () => play?.releasePet());
  ipcMain.on("pet:asleep", (_e, v: boolean) => play && (play.asleep = !!v));
  ipcMain.on("pet:context-menu", () => (touched(), showContextMenu()));
  ipcMain.on("pet:reveal", (_e, p: string) => p && shell.showItemInFolder(p));
  ipcMain.on("pet:open", (_e, p: string) => p && shell.openPath(p));
  ipcMain.on("pet:copy", (_e, t: string) => t && clipboard.writeText(String(t)));
  ipcMain.on("pet:undo", (_e, at?: string) => undo(at));
  ipcMain.on("pet:cancel", () => cancelRunning());
  ipcMain.on("pet:bubble-run", (_e, payload: { wearHat?: string; open?: string; focus?: boolean }) => {
    if (payload?.wearHat && unlockedHats(store.getProgress().xp).some((h) => h.id === payload.wearHat)) {
      store.updateSettings({ hat: payload.wearHat });
      pushState();
    }
    if (payload?.open === "backpack") openBackpack();
    if (payload?.open?.startsWith("world")) openWorld(payload.open.split(":")[1]);
    if (payload?.focus) startFocus();
  });
  ipcMain.on("pet:ignore-suggestion", (_e, kind: string) => {
    const s = store.getSettings();
    if (kind && !s.ignoredSuggestions.includes(kind)) store.updateSettings({ ignoredSuggestions: [...s.ignoredSuggestions, kind] });
    react("idle", "Okay, I won't ask about those again. (You can undo this in Settings.)", { important: true });
  });
  ipcMain.on("pet:petted", () => {
    const p = store.getProgress();
    const today = dayKey();
    if (p.petXpToday.day !== today) p.petXpToday = { day: today, xp: 0 };
    p.stats.pets += 1;
    const give = p.petXpToday.xp < XP.petDailyCap ? XP.pet : 0;
    p.petXpToday.xp += give;
    store.setProgress(p);
    react("happy", line("petted"));
    awardXp(give, "pet");
    checkAchievements();
  });
  ipcMain.handle("pet:init", () => {
    const s = store.getSettings();
    const p = store.getProgress();
    const today = dayKey();
    let hello = pickBark("hello", barkContext(), barkMemory) ?? line("hello");
    // First hello of the day: yesterday's summary too.
    if (p.lastGreetingDay !== today) {
      if (p.daily.day && p.daily.day !== today && p.daily.files > 0) hello += ` Last time we handled ${p.daily.files} file${p.daily.files === 1 ? "" : "s"}.`;
      p.lastGreetingDay = today;
      store.setProgress(p);
    }
    return { petName: s.petName, skin: loadCharacter(), hello: chatterAllowed() ? hello : null };
  });
  ipcMain.handle("pet:speech", (_e, ev: SpeechEvent) => {
    if ((ev as string) === "hello") {
      touched(); // a click on the pet
      return store.getSettings().speech === "off" ? null : pickBark("poke", barkContext(), barkMemory);
    }
    return chatterAllowed() ? line(ev) : null;
  });
  ipcMain.handle("pet:tricks-for", (_e, files: string[]) => {
    const expanded = expandInputs(files);
    const bytes = expanded.reduce((n, f) => {
      try {
        return n + fs.statSync(f).size;
      } catch {
        return n; // file vanished between the drop and now
      }
    }, 0);
    return { files: expanded, bytes, tricks: menuTricksFor(expanded), lastTargetMB: store.getSettings().lastTargetMB };
  });
  ipcMain.on("pet:run", (_e, a: { id: string; files: string[]; targetMB?: number; fromSuggestion?: boolean }) => {
    if (a.targetMB) store.updateSettings({ lastTargetMB: a.targetMB });
    enqueue({ id: a.id, files: a.files, targetMB: a.targetMB, fromSuggestion: a.fromSuggestion });
  });
  ipcMain.handle("hat:image", (_e, id: string) => {
    if (!HATS.some((h) => h.id === id)) return null;
    const f = path.join(assetsDir(), "hats", `${id}.png`);
    return fs.existsSync(f) ? `data:image/png;base64,${fs.readFileSync(f).toString("base64")}` : null;
  });

  // --- shelf
  ipcMain.on("shelf:add", (_e, files: string[]) => addToShelf(expandInputs(files)));
  ipcMain.handle("shelf:list", async () => Promise.all(shelfItems().map(async (i) => ({ ...i, thumb: await thumbnail(i.path) }))));
  ipcMain.on("shelf:remove", (_e, p: string) => (store.setShelf(store.getShelf().filter((f) => f !== p)), pushState()));
  ipcMain.on("shelf:clear", () => (store.setShelf([]), pushState()));
  ipcMain.on("shelf:drag", async (e, p: string) => {
    if (!store.getShelf().includes(p) || !fs.existsSync(p)) return;
    const thumb = await nativeImage.createThumbnailFromPath(p, { width: 64, height: 64 }).catch(() => null);
    e.sender.startDrag({ file: p, icon: dragIcon(thumb) });
  });

  // --- settings
  ipcMain.handle("settings:get", () => ({ settings: store.getSettings(), tricks: store.getTricks(), version: app.getVersion(), userData: app.getPath("userData") }));
  ipcMain.handle("settings:update", (_e, patch: unknown) => {
    const allowed = sanitizeSettingsPatch(patch, {
      unlockedHats: unlockedHats(store.getProgress().xp).map((h) => h.id),
      current: store.getSettings(),
    });
    store.updateSettings(allowed);
    if ("watchDownloads" in allowed || "watchDesktop" in allowed) restartWatcher();
    applySystemSettings();
    broadcast("settings:changed");
    pushState();
  });
  ipcMain.handle("settings:add-folder", async () => {
    const res = await dialog.showOpenDialog({ properties: ["openDirectory", "createDirectory"] });
    if (res.canceled || !res.filePaths[0]) return;
    const s = store.getSettings();
    if (!s.allowedFolders.includes(res.filePaths[0])) store.updateSettings({ allowedFolders: [...s.allowedFolders, res.filePaths[0]] });
  });
  ipcMain.handle("settings:allow-folder", (_e, folder: string) => {
    const abs = path.resolve(expandHome(String(folder)));
    const s = store.getSettings();
    if (!s.allowedFolders.includes(abs)) store.updateSettings({ allowedFolders: [...s.allowedFolders, abs] });
  });
  ipcMain.handle("settings:remove-folder", (_e, folder: string) => {
    store.updateSettings({ allowedFolders: store.getSettings().allowedFolders.filter((f) => f !== folder) });
  });
  ipcMain.handle("settings:reset", async () => {
    const { response } = await dialog.showMessageBox({ type: "warning", buttons: ["Reset", "Cancel"], cancelId: 1, message: "Reset all settings to default?", detail: "Your tricks, progress and collection are kept." });
    if (response !== 0) return false;
    store.resetSettings();
    applySystemSettings();
    restartWatcher();
    broadcast("settings:changed");
    pushState();
    return true;
  });
  ipcMain.handle("settings:export", async () => {
    const res = await dialog.showSaveDialog({ defaultPath: `desktop-pet-backup-${dayKey()}.json` });
    if (res.canceled || !res.filePath) return false;
    fs.writeFileSync(res.filePath, JSON.stringify(store.exportAll(), null, 2));
    return true;
  });
  ipcMain.handle("settings:import", async () => {
    const res = await dialog.showOpenDialog({ properties: ["openFile"], filters: [{ name: "Backup", extensions: ["json"] }] });
    if (res.canceled || !res.filePaths[0]) return false;
    try {
      const data = JSON.parse(fs.readFileSync(res.filePaths[0], "utf8"));
      const tricks = (Array.isArray(data.tricks) ? data.tricks : []).flatMap((t: SavedTrick) => {
        const parsed = TrickSchema.safeParse({ name: t.name, trigger: t.trigger, steps: t.steps });
        return parsed.success ? [{ ...parsed.data, id: String(t.id ?? ""), runs: 0, createdAt: new Date().toISOString() }] : [];
      });
      const settings = sanitizeSettingsPatch(data.settings, {
        unlockedHats: unlockedHats(typeof data.progress?.xp === "number" ? data.progress.xp : store.getProgress().xp).map((h) => h.id),
        current: store.getSettings(),
        allowFolders: true,
      });
      store.importAll({ ...data, settings }, tricks);
      registerHotkeys();
      applySystemSettings();
      broadcast("settings:changed");
      broadcast("progress:changed");
      return true;
    } catch {
      dialog.showErrorBox("Import failed", "That file isn't a Desktop Pet backup.");
      return false;
    }
  });
  ipcMain.handle("app:open-data", () => shell.openPath(app.getPath("userData")));

  // --- tricks
  ipcMain.handle("tricks:delete", (_e, id: string) => {
    store.deleteTrick(id);
    registerHotkeys();
    broadcast("settings:changed");
  });
  ipcMain.handle("tricks:toggle", (_e, id: string) => {
    const t = store.getTricks().find((x) => x.id === id);
    if (t) store.updateTrick(id, { disabled: !t.disabled });
    registerHotkeys();
    broadcast("settings:changed");
  });
  ipcMain.handle("tricks:duplicate", (_e, id: string) => {
    const t = store.getTricks().find((x) => x.id === id);
    if (!t) return;
    const { id: _id, runs: _r, lastRun: _l, createdAt: _c, ...rest } = t;
    const copy: Trick = { ...rest, name: `${t.name} copy`.slice(0, 60) };
    if (copy.trigger.type === "hotkey") copy.trigger = { type: "drop", fileTypes: copy.trigger.fileTypes?.length ? copy.trigger.fileTypes : ["png", "jpg"] };
    store.saveTrick(copy);
    broadcast("settings:changed");
  });
  ipcMain.handle("tricks:export", async (_e, id: string) => {
    const t = store.getTricks().find((x) => x.id === id);
    if (!t) return false;
    const res = await dialog.showSaveDialog({ defaultPath: `${t.name.replace(/[\\/:*?"<>|]/g, "-")}.pettrick` });
    if (res.canceled || !res.filePath) return false;
    fs.writeFileSync(res.filePath, JSON.stringify({ name: t.name, trigger: t.trigger, steps: t.steps }, null, 2));
    return true;
  });
  ipcMain.handle("tricks:import", async () => {
    const res = await dialog.showOpenDialog({ properties: ["openFile", "multiSelections"], filters: [{ name: "Pet tricks", extensions: ["pettrick", "json"] }] });
    if (res.canceled) return 0;
    let n = 0;
    for (const f of res.filePaths) {
      try {
        const parsed = TrickSchema.safeParse(JSON.parse(fs.readFileSync(f, "utf8")));
        if (parsed.success) {
          store.saveTrick(parsed.data);
          n++;
        }
      } catch {
        /* skip bad files */
      }
    }
    registerHotkeys();
    broadcast("settings:changed");
    react(n ? "happy" : "confused", n ? `Learned ${n} trick${n > 1 ? "s" : ""} from a file!` : "Those files didn't contain any tricks I can use.", { important: true });
    return n;
  });
  ipcMain.handle("tricks:edit", (_e, id: string) => openTeach(id));
  ipcMain.handle("tricks:get", (_e, id: string) => store.getTricks().find((t) => t.id === id) ?? null);

  // --- teach
  ipcMain.handle("teach:check", (_e, raw: unknown, editingId?: string) => {
    const parsed = TrickSchema.safeParse(raw);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      return { ok: false, reason: `${issue.path.join(" → ") || "trick"}: ${issue.message}` };
    }
    return { ok: true, trick: parsed.data, warnings: warningsFor(parsed.data, editingId) };
  });
  ipcMain.handle("teach:save", (_e, raw: unknown, editingId?: string) => {
    // Validate again: never trust what comes back from the renderer either.
    const parsed = TrickSchema.safeParse(raw);
    if (!parsed.success) {
      react("confused", line("confused"), { error: true });
      return { ok: false, reason: "That trick doesn't look right anymore." };
    }
    if (editingId && store.getTricks().some((t) => t.id === editingId)) {
      store.updateTrick(editingId, parsed.data);
      react("happy", `Updated “${parsed.data.name}”.`, { important: true });
    } else {
      const saved = store.saveTrick(parsed.data);
      bumpStats({ taught: 1 });
      recordActivity();
      awardXp(XP.teach, "teach");
      react("happy", `Learned “${saved.name}”!`, { important: true });
    }
    registerHotkeys();
    broadcast("settings:changed");
    return { ok: true };
  });
  ipcMain.handle("teach:test", async (_e, raw: unknown) => {
    const parsed = TrickSchema.safeParse(raw);
    if (!parsed.success) return false;
    await pickFilesAndRun(parsed.data, "test");
    return true;
  });

  // --- progress / backpack
  ipcMain.handle("progress:get", () => {
    const p = store.getProgress();
    return { progress: p, level: levelProgress(p.xp), hat: store.getSettings().hat, petName: store.getSettings().petName, focus: { mode: focus.mode, endsAt: focus.endsAt } };
  });
  ipcMain.handle("progress:hat-images", () =>
    Object.fromEntries(HATS.map((h) => [h.id, (() => {
      const f = path.join(assetsDir(), "hats", `${h.id}.png`);
      return fs.existsSync(f) ? `data:image/png;base64,${fs.readFileSync(f).toString("base64")}` : null;
    })()])),
  );
  // --- character creator
  ipcMain.handle("avatar:open", () => openCustomize());
  ipcMain.handle("avatar:get", () => store.getAvatar() ?? STARTER_AVATAR);
  ipcMain.handle("avatar:save", async (_e, raw: unknown) => {
    const config = sanitizeAvatar(raw); // only known parts and plain colours
    try {
      await renderAvatarSkin(config, customSkinsDir());
    } catch (e) {
      console.error(e);
      return { ok: false, reason: `Couldn't draw that character: ${(e as Error).message}` };
    }
    store.setAvatar(config);
    store.updateSettings({ skin: AVATAR_SKIN, petName: config.name });
    broadcast("settings:changed");
    refreshTray();
    react("happy", `Ta-da! I'm ${config.name} now.`, { important: true });
    return { ok: true };
  });
  // --- feed, world, catch
  ipcMain.on("pet:feed", (_e, files: string[]) => void eatFiles(Array.isArray(files) ? files : []));
  ipcMain.handle("world:get", () => {
    const p = store.getProgress();
    return {
      name: store.getSettings().petName,
      world: store.getWorld(),
      tummy: tummyState(),
      level: levelFor(p.xp),
      zones: ZONES,
      lengths: LENGTHS,
      now: Date.now(),
      collection: p.collection,
    };
  });
  ipcMain.handle("world:send", (_e, zone: string, length: string) => sendExpedition(zone, length));
  ipcMain.handle("world:recall", () => returnFromExpedition(true));
  ipcMain.handle("tummy:spit", (_e, id: string) => spitOut(id));
  ipcMain.handle("tummy:digest-days", (_e, days: number) => {
    const t = store.getTummy();
    t.digestDays = Math.min(60, Math.max(1, Math.round(Number(days) || 14)));
    store.setTummy(t);
    broadcast("world:changed");
  });
  ipcMain.handle("snacks:scan", () => scanSnacks());
  ipcMain.handle("focus:start", (_e, minutes?: number) => startFocus(minutes));
  ipcMain.handle("focus:stop", () => stopFocus());
  void ITEMS;
}

// ============================================================ app lifecycle

let onBattery = false;
/** Battery saver is on: always, or "auto" while running on battery. */
function saverOn() {
  const p = store.getSettings().powerSaver;
  return p === "on" || (p !== "off" && onBattery);
}
/** Screen locked or Mac asleep: nobody can see him, so stop everything. */
function setScreenOff(off: boolean) {
  screenOff = off;
  if (play) {
    play.paused = off;
    if (!off) play.kick();
  }
  send("pet:sleep-mode", off);
}
let screenOff = false;

process.on("uncaughtException", (e) => {
  console.error(e);
  react("confused", `Oops, something went wrong inside me: ${e.message}`, { error: true });
});

// A small sprite doesn't need the graphics card. Software rendering measured about half the
// energy use and ~25 MB less memory for the pet. `--gpu` turns hardware acceleration back on.
if (!process.argv.includes("--gpu")) app.disableHardwareAcceleration();
// Fewer helper processes. the pet is fully offline, so the network service (which only loads
// the app's own files) and the software compositor can live inside the main process.
// Measured: about 100 MB less memory in total. `--gpu` keeps the default process layout.
if (!process.argv.includes("--gpu")) {
  app.commandLine.appendSwitch("in-process-gpu");
  app.commandLine.appendSwitch("enable-features", "NetworkServiceInProcess2,NetworkServiceInProcess");
}
// Media keys aren't used: don't start the media-key listener.
app.commandLine.appendSwitch("disable-features", "HardwareMediaKeyHandling,MediaSessionService");
if (process.argv.includes("--debug-life")) {
  setTimeout(() => {
    const m = process.memoryUsage();
    const mb = (n: number) => Math.round(n / 1048576);
    console.log("MEM main", { rss: mb(m.rss), heapUsed: mb(m.heapUsed), heapTotal: mb(m.heapTotal), external: mb(m.external) });
    console.log("MEM procs", app.getAppMetrics().map((p) => `${p.type}:${Math.round(p.memory.workingSetSize / 1024)}MB`).join(" "));
  }, 20_000);
}

/**
 * The pet is the creator character. Brand-new users start with a plain starter (with a scarf,
 * so the scarf trail shows) and the Creator opens. Returns true on first run.
 */
async function ensureCharacter(): Promise<boolean> {
  const saved = store.getAvatar();
  const config = saved ?? STARTER_AVATAR;
  if (!saved) store.setAvatar(config);
  if (!characterReady()) {
    try {
      await renderAvatarSkin(config, customSkinsDir());
    } catch (e) {
      console.error("character render failed", e);
    }
  }
  store.updateSettings({ skin: AVATAR_SKIN, ...(saved ? {} : { petName: config.name }) });
  return !saved;
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", () => {
    togglePet(true);
    react("happy", "I'm already here!", { important: true });
  });
  app.whenReady().then(async () => {
    registerIpc();
    const firstRun = await ensureCharacter();
    createPet();
    if (firstRun) setTimeout(() => openCustomize(), 1500); // make your own runner
    startPlay();
    setInterval(checkWorld, 20_000); // trips last 15+ minutes: checking every 20 s is plenty
    setInterval(checkPresence, 10_000);
    scheduleAmbient();
    setInterval(() => void digest(), 3_600_000);
    void digest();
    checkWorld();
    // An expedition still running from before a restart: stay away until it's done.
    if (store.getWorld().expedition) setTimeout(() => {
      play?.setMode("away");
      pet?.hide();
    }, 500);
    // Re-render a saved creator character if its sheet predates new animations.
    const av = store.getAvatar();
    const man = path.join(customSkinsDir(), AVATAR_SKIN, "manifest.json");
    if (av && fs.existsSync(man) && !JSON.parse(fs.readFileSync(man, "utf8")).animations?.mantle?.necks) {
      void renderAvatarSkin(av, customSkinsDir()).then(() => broadcast("settings:changed"));
    }
    registerHotkeys();
    applySystemSettings();
    restartWatcher();
    // Keep the pet on a real screen when monitors are unplugged or rearranged.
    const keepOnScreen = () => {
      if (!pet) return;
      const b = pet.getBounds();
      const { x, y } = clampToScreen(b.x, b.y);
      pet.setPosition(Math.round(x) | 0, Math.round(y) | 0);
    };
    screen.on("display-removed", keepOnScreen);
    screen.on("display-metrics-changed", keepOnScreen);
    // Save CPU while the screen is locked or the Mac sleeps.
    powerMonitor.on("lock-screen", () => setScreenOff(true));
    powerMonitor.on("suspend", () => setScreenOff(true));
    powerMonitor.on("unlock-screen", () => (setScreenOff(false), reassertPet()));
    powerMonitor.on("resume", () => (setScreenOff(false), setTimeout(reassertPet, 1500)));
    // After the display sleeps, macOS can drop transparent always-on-top windows off screen
    // even though Electron still reports them as visible. Put the pet back whenever things wake up.
    powerMonitor.on("user-did-become-active", reassertPet);
    screen.on("display-added", () => setTimeout(reassertPet, 800));
    screen.on("display-removed", () => setTimeout(reassertPet, 800));
    setInterval(reassertPet, 60_000);
    // Battery saver follows the power cable (see saverOn).
    const battery = () => {
      onBattery = powerMonitor.isOnBatteryPower();
      pushState();
    };
    powerMonitor.on("on-battery", battery);
    powerMonitor.on("on-ac", battery);
    battery();
    setInterval(() => isPaused() || pushState(), 60_000); // pick up the end of "pause for 1 hour"
    // Developer aid: `electron . --open=customize|settings|teach|backpack` opens a window at start.
    const open = process.argv.find((a) => a.startsWith("--open="))?.slice(7);
    ({ customize: openCustomize, settings: openSettings, teach: () => openTeach(), backpack: openBackpack, world: () => openWorld("explore") } as Record<string, () => unknown>)[open ?? ""]?.();
  });
  app.on("before-quit", () => (quitting = true));
  app.on("will-quit", () => {
    play?.stop();
    globalShortcut.unregisterAll();
    stopWatching?.();
  });
  app.on("window-all-closed", () => {
    if (quitting) app.quit();
  });
}
