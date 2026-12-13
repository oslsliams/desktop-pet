// Main process: windows, tray, menus, IPC, running tricks, the Downloads
// watcher, progress (XP/hats/streaks), focus + adventures and the shelf.
// All file processing happens here; the renderer only draws.
import "./profile"; // must stay first
import { usableArea } from "./play/area";
import fs from "node:fs";
import path from "node:path";
import {
  app, BrowserWindow, clipboard, ClipboardItem, dialog, globalShortcut, ipcMain, Menu, MenuItemConstructorOptions,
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
import { BarkContext, isMeetingApp, newMemory, pickBark } from "../shared/barks";
import { Activity, classifyApp, classifyTab, describeActivity, isBrowserApp, newTrack, track } from "../shared/activity";
import { macTab, stopForeground, winForeground } from "./tabs";
import { Usage, type UsageEvent, type UsageProps } from "./usage";
import { APTABASE_APP_KEY } from "./usage-key";
import { REPO, checkForUpdate, download, installMacZip, installWindows, type Update } from "./updater";
import { CONVERSATIONS, Memory, TalkContext, answer, bondLevel, BOND_LEVELS, favouriteApp, fillTalk, pickConversation, recordEvent, recordPresence, rollDay, sanitizeBond, writeJournal } from "../shared/bond";
import { randomUUID } from "node:crypto";
import { Brain } from "./brain";
import { screenshotFolder, watchScreenshots } from "./screenshots";
import { brainInstructions, pocketReply, shrug, type PocketContext, type PocketReply } from "../shared/pocket";
import { createIntel, type Intel } from "./intel/host";
import type { AssistState } from "./intel/assistant";
import type { ActionResult } from "./intel/executor";
import { Voice } from "./intel/voice";
import { safeMove } from "./safety";
import { ANIMS, STARTER_AVATAR, sanitizeAvatar } from "../shared/avatar";
import * as store from "./store";
import { sanitizeSettingsPatch } from "./settings-sanitize";
import { SavedTrick, Trick, TrickSchema, extOf, fileTypesOf, isFileStep, sameType, trickMatches, type DesktopStep } from "../shared/trick";
import { dryRun, scheduleDue } from "../shared/intel/workflow";
import { applyAssistantPatch } from "../shared/intel/settings";
import { editMemory, exportMemories, importMemories, removeMemory } from "../shared/intel/memory";
import { ACTIONS } from "../shared/intel/actions";
import { runningApps } from "./intel/apps";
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
  const area = usableArea(screen.getDisplayNearestPoint({ x: x + PET_W / 2, y: y + PET_H / 2 }));
  return {
    x: Math.min(Math.max(x, area.x - PET_W / 3), area.x + area.width - (PET_W * 2) / 3),
    y: Math.min(Math.max(y, area.y - PET_H / 2), area.y + area.height - PET_H),
  };
}

function createPet() {
  const workArea = usableArea(screen.getPrimaryDisplay());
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
    // Windows: keep a taskbar button, so he can always be found (and Win+D can't lose him for good).
    skipTaskbar: process.platform !== "win32",
    title: s.petName,
    icon: process.platform === "win32" ? appIcon() : undefined,
    alwaysOnTop: true,
    fullscreenable: false,
    minimizable: process.platform !== "win32",
    focusable: true,
    backgroundColor: "#00000000",
    webPreferences: { preload: preload(), contextIsolation: true, sandbox: false, spellcheck: false },
  });
  pet.setAlwaysOnTop(true, TOP_LEVEL);
  pet.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  pet.setIgnoreMouseEvents(true, { forward: true });
  if (process.platform === "win32") {
    // Windows minimises every window on Win+D / "Show desktop" and when its taskbar button is
    // clicked, and drops "always on top" when other apps grab it. Undo all of that straight away.
    pet.on("minimize", () => setTimeout(() => (pet?.restore(), reassertPet()), 50));
    pet.on("always-on-top-changed", (_e, on) => on || setTimeout(reassertPet, 50));
    pet.on("hide", () => hiddenOnPurpose || setTimeout(reassertPet, 300));
  }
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
    // While you're holding him, the window must keep catching the mouse, or your release goes
    // to the app underneath and he stays stuck to the cursor.
    const hit = !!play?.isHeld() || hitRects.some((r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h);
    if (hit !== interactive) {
      interactive = hit;
      pet.setIgnoreMouseEvents(!hit, { forward: true });
    }
    const near = x > -120 && y > -120 && x < b.width + 120 && y < b.height + 120;
    return near || interactive || play?.isHeld() ? 30 : saverOn() ? 400 : 250;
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
  const workArea = usableArea(screen.getPrimaryDisplay());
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
      remember(event, data);
      if (event === "arrived" || event === "direct-fail" || event === "follow-end") return void bark(event, {}, {});
      // Direct reactions always get a line; things he does on his own only sometimes.
      const prompted = ["grabbed", "thrown", "ride", "floor-gone", "dizzy"].includes(event);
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
  if (pet.isMinimized()) pet.restore();
  // Lost off every screen (unplugged monitor, DPI change on Windows)? Bring him back.
  const b = pet.getBounds();
  const onScreen = screen.getAllDisplays().some((d) => b.x + b.width > d.bounds.x + 20 && b.x < d.bounds.x + d.bounds.width - 20 && b.y + b.height > d.bounds.y + 20 && b.y < d.bounds.y + d.bounds.height - 20);
  if (!onScreen) {
    const p = clampToScreen(b.x, b.y);
    pet.setPosition(Math.round(p.x) | 0, Math.round(p.y) | 0);
    if (!screen.getAllDisplays().some((d) => p.x >= d.bounds.x - PET_W && p.x <= d.bounds.x + d.bounds.width)) resetPosition();
  }
  pet.setAlwaysOnTop(true, TOP_LEVEL);
  if (process.platform === "win32") pet.moveTop(); // above the taskbar again, after it was clicked
  pet.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  // Mac can report him visible after dropping him, so always re-show there; on Windows only when hidden.
  if (!hiddenOnPurpose && (process.platform !== "win32" || !pet.isVisible())) pet.showInactive(); // respect "Hide pet"
}
let hiddenOnPurpose = false;
/** Windows needs the strongest level to stay above the taskbar and full-screen apps. */
const TOP_LEVEL = process.platform === "win32" ? "screen-saver" : "floating";

/** The app icon (the logo), shipped in assets/icon. */
function appIcon() {
  const base = app.isPackaged ? path.join(process.resourcesPath, "assets") : path.join(app.getAppPath(), "assets");
  return nativeImage.createFromPath(path.join(base, "icon", "icon.png"));
}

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

type BubbleAction = { label: string; kind: "reveal" | "open" | "copy" | "undo" | "run" | "dismiss" | "ignore" | "reply" | "update"; payload?: unknown };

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
    app: frontAppName(),
    ...(activity?.a && activity.a.kind !== "private" ? { activity: activity.a.kind, site: activity.a.site, tags: activity.a.tags, onMinutes: activity.minutes } : {}),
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
  if (opts.unprompted && (!chatterAllowed() || Date.now() - lastUnprompted < 45_000 || isMeetingApp(frontAppName()) || activity?.a?.kind === "meeting")) return;
  if (!opts.unprompted && st.speech === "less" && !["back", "hello"].includes(event)) return;
  // A conversation is waiting for a reply: don't talk over it (and don't burn the line).
  if (openConv && Date.now() - openConv.at < 20_000) return;
  const text = pickBark(event, barkContext(extra), barkMemory);
  if (!text) return;
  if (opts.unprompted) lastUnprompted = Date.now();
  send("pet:say", { text, anim: opts.anim });
}

// You stepping away and coming back (system idle time, no keystroke logging).
let userAway: { since: number } | null = null;
let presenceTicks = 0;
function checkPresence() {
  // Developer aid: `--debug-awake` pretends you're always at the computer (for measuring while you're away).
  const idle = process.argv.includes("--debug-awake") ? 0 : powerMonitor.getSystemIdleTime();
  // Memory: count time you're here (once a minute) and notice when you're late or early.
  if (!userAway && idle < 120 && ++presenceTicks >= 6) {
    presenceTicks = 0;
    checkDay();
    const when = recordPresence(mem, new Date().getHours(), 1);
    memDirty = true;
    if (when === "late") lateToday = true;
    if (when) setTimeout(() => bark(when === "late" ? "late-today" : "early-today"), 4000);
  }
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
    lastAwayMinutes = minutes;
    setTimeout(() => (minutes >= 60 && startConversation("away")) || bark("back", { awayMinutes: minutes }, { anim: "wave" }), 600);
  }
}

// Rare ambient remarks.
function scheduleAmbient() {
  setTimeout(() => {
    if (!userAway && pet?.isVisible() && play?.mode === "idle") {
      // Now and then, start a conversation instead of a one-liner (at most every 20 minutes).
      if (Date.now() - lastConvAt > 20 * 60_000 && Math.random() < 0.35 && chatterAllowed()) startConversation();
      else void senseActivity().then((a) => {
        // Something to say about what you're doing? That beats a generic line.
        if (a && a.kind !== "private" && a.kind !== "browsing" && Math.random() < 0.6) {
          const before = lastUnprompted;
          bark(activity!.minutes >= 30 ? "activity-long" : "activity", {}, { unprompted: true });
          if (lastUnprompted !== before) return;
        }
        bark("ambient", {}, { unprompted: true });
      });
    }
    scheduleAmbient();
  }, (3 + Math.random() * 4) * 60_000);
}

// ============================================================ what you're doing
// Opt-out (Settings → "Comment on what I'm doing"). On a Mac the front app's name is
// already known for free; a browser's front tab is read (AppleScript) only when that
// browser is in front. On Windows one small PowerShell reader tells us the foreground
// window. Readings are turned into a category at once: URLs and titles are never kept.

let activity: { a: Activity | null; minutes: number; at: number } | null = null;
const actTrack = newTrack();
let winFront = ""; // Windows: last foreground process name
let lastActComment = 0;
let pendingKey = "";

/** The front app's name: Mac from the window helper, Windows from the foreground reader. */
function frontAppName(): string {
  return process.platform === "win32" ? winFront : play?.frontApp() ?? "";
}

// Developer aid: `--fake-tab="https://youtube.com/watch|Some title"` pretends the front tab.
const fakeTab = process.argv.find((a) => a.startsWith("--fake-tab="))?.slice(11);

/** How much he may notice: 0 nothing, 1 the front app, 2 + website category, 3 + what you share in chat. */
function awarenessLevel(): number {
  const s = store.getSettings();
  return s.watchActivity ? s.assistant.awareness : 0;
}

async function senseActivity(): Promise<Activity | null> {
  const level = awarenessLevel();
  if (level === 0) return (activity = null);
  if (activity && Date.now() - activity.at < 15_000) return activity.a;
  let a: Activity | null = null;
  if (fakeTab) {
    const [url, title] = fakeTab.split("|");
    a = classifyTab({ url: url || undefined, title });
  } else if (process.platform === "win32") {
    const fg = await winForeground();
    winFront = fg?.app ?? "";
    a = fg ? (isBrowserApp(fg.app) ? (level >= 2 ? classifyTab({ title: fg.title }) : { kind: "browsing", tags: [] }) : classifyApp(fg.app)) : null;
  } else {
    const app = play?.frontApp() ?? "";
    if (isBrowserApp(app)) {
      // Level 1: just "a browser". Only level 2+ reads the front tab (and macOS asks you first).
      const tab = level >= 2 ? await macTab(app) : null;
      a = tab ? classifyTab(tab) : { kind: "browsing", tags: [] };
    } else a = classifyApp(app);
  }
  const minutes = track(actTrack, a);
  activity = { a, minutes, at: Date.now() };
  return a;
}

/**
 * Every 45 s while you're at the computer: notice when you settle into something new
 * (seen twice in a row, so quick tab flicks don't count) and say something about it now
 * and then, plus a nudge when you've been at one thing a long time.
 */
async function activityTick() {
  if (screenOff || userAway || !pet?.isVisible() || awarenessLevel() === 0) return;
  if (powerMonitor.getSystemIdleTime() > 90) return;
  const a = await senseActivity();
  if (!a || a.kind === "private" || a.kind === "browsing" || a.kind === "meeting") return void (pendingKey = "");
  const key = actTrack.key;
  const settled = pendingKey === key;
  pendingKey = key;
  if (Date.now() - lastActComment < 4 * 60_000) return;
  const minutes = activity?.minutes ?? 0;
  const mark = minutes >= 30 ? `long-${Math.floor(minutes / 30)}` : "start";
  if (actTrack.commented.includes(mark)) return;
  if (mark === "start" && (!settled || Math.random() > 0.45)) return; // not every switch
  const before = lastUnprompted;
  bark(mark === "start" ? "activity" : "activity-long", {}, { unprompted: true });
  actTrack.commented.push(mark); // a skipped moment isn't retried
  if (lastUnprompted !== before) (lastActComment = Date.now()), stat("activity_comment", { kind: a.kind });
}

// ============================================================ updates
// Checked once a minute after launch and then daily (Settings → "Check for updates").
// One anonymous request to GitHub's public releases API; nothing about you is sent.

let pendingUpdate: Update | null = null;
let updating = false;
// Developer aid: `--fake-version=0.9.0` pretends to be an older version.
const currentVersion = () => process.argv.find((a) => a.startsWith("--fake-version="))?.slice(15) || app.getVersion();

async function checkUpdates(manual = false) {
  if (!manual && !store.getSettings().checkUpdates) return;
  try {
    const u = await checkForUpdate(currentVersion(), process.platform, process.arch);
    const isNew = u && u.version !== pendingUpdate?.version;
    pendingUpdate = u;
    refreshTray();
    broadcast("settings:changed");
    if (u && (isNew || manual)) {
      react("wave", `Version ${u.version} is out! Want it?`, { important: true, actions: [{ label: "Update now", kind: "update" }, { label: "What's new", kind: "open", payload: u.page }, { label: "Later", kind: "dismiss" }] });
    } else if (manual) react("happy", `You're on the newest version (${currentVersion()}).`, { important: true });
  } catch {
    if (manual) react("confused", "I couldn't reach GitHub to check. Are you online?", { important: true, error: true });
  }
}

async function installUpdate() {
  const u = pendingUpdate;
  if (!u || updating) return;
  // Running from source, or nothing to download for this computer: open the release page instead.
  if (!app.isPackaged || !u.asset || process.argv.some((a) => a.startsWith("--fake-version="))) return void shell.openExternal(u.page);
  updating = true;
  let shown = -1;
  try {
    const file = await download(u.asset, path.join(app.getPath("temp"), "desktop-pet-update", u.version), (p) => {
      const step = Math.floor(p * 5);
      if (step !== shown) (shown = step), react("think", `Downloading the update… ${step * 20}%`, { important: true });
    });
    if (process.platform === "win32") {
      react("happy", "Installing! I'll be right back.", { important: true });
      stat("update_installed", { to: u.version });
      installWindows(file);
      setTimeout(() => app.quit(), 1500);
    } else if (file.endsWith(".zip")) {
      try {
        await installMacZip(file, path.resolve(process.execPath, "../../.."), process.pid);
        stat("update_installed", { to: u.version });
        react("happy", "Restarting to update. Back in a sec!", { important: true });
        setTimeout(() => app.quit(), 1500);
      } catch {
        // Can't write to the Applications folder: hand over the new app instead.
        shell.showItemInFolder(file);
        react("look", "Unzip it and drag me into Applications to finish.", { important: true });
      }
    } else {
      void shell.openPath(file);
      react("look", "Drag me into Applications to finish updating.", { important: true });
    }
  } catch (e) {
    react("confused", `The update didn't download: ${(e as Error).message}`, { important: true, error: true, actions: [{ label: "Open the download page", kind: "open", payload: u.page }] });
  } finally {
    updating = false;
  }
}

// ============================================================ anonymous usage stats
// Off until the user says yes (Kile asks once, a little after launch). See src/main/usage.ts
// for exactly what is sent. Without an app key in src/main/usage-key.ts nothing happens at all.

let usage: Usage | null = null;
const stat = (name: UsageEvent, props?: UsageProps) => usage?.track(name, props);
function usageHeartbeat() {
  if (usage) store.setUsage(usage.heartbeat(store.getUsage()));
}
function startUsage(firstRun: boolean) {
  store.setUsage(store.getUsage()); // remembers the install date the first time
  usage = new Usage(APTABASE_APP_KEY, {
    appVersion: app.getVersion(),
    osName: process.platform === "darwin" ? "macOS" : process.platform === "win32" ? "Windows" : process.platform,
    osVersion: process.getSystemVersion(),
    locale: app.getLocale(),
    engineVersion: process.versions.electron,
    isDebug: !app.isPackaged,
  }, () => store.getSettings().usageStats === true);
  if (!usage.configured) return;
  stat("app_open");
  usageHeartbeat();
  setInterval(usageHeartbeat, 3_600_000); // a new day or week while he's running
  // Ask once (again next launch if the bubble was ignored). Not during the first-run character setup.
  if (store.getSettings().usageStats === null) setTimeout(askUsage, firstRun || process.argv.includes("--ask-usage") ? (process.argv.includes("--ask-usage") ? 4000 : 4 * 60_000) : 45_000);
}
function askUsage() {
  if (store.getSettings().usageStats !== null) return;
  react("wave", "Can I send my maker anonymous usage counts, like how often I'm opened and which tricks get used? No names, files or websites. Ever.", {
    important: true,
    actions: [{ label: "Sure", kind: "run", payload: { usage: true } }, { label: "No thanks", kind: "run", payload: { usage: false } }],
  });
}
function setUsageChoice(on: boolean) {
  store.updateSettings({ usageStats: on });
  broadcast("settings:changed");
  if (on) {
    stat("stats_on");
    stat("app_open");
    usageHeartbeat();
    react("happy", "Thanks! You can change this in Settings any time.", { important: true });
  } else react("idle", "No problem. Nothing gets sent.", { important: true });
}

// ============================================================ memory, bond, conversations, journal
// Everything here is event-driven: no timers of its own besides a once-a-minute save
// (only when something changed) and the presence check that already runs.

let mem: Memory = sanitizeBond(store.getBondRaw(), dayKey());
let memDirty = false;
let lastConvAt = 0;
let lateToday = false;
let lastAwayMinutes = 0;
let openConv: { id: string; at: number } | null = null;

function saveMem(force = false) {
  if (!memDirty && !force) return;
  store.setBondRaw(mem);
  memDirty = false;
}

/** Day changed: close out yesterday and write it into the journal. */
function checkDay() {
  const done = rollDay(mem, dayKey());
  if (!done) return;
  lateToday = false;
  const text = writeJournal(done, mem, store.getSettings().petName);
  mem.journal = [{ day: done.day, text }, ...mem.journal].slice(0, 60);
  memDirty = true;
  outfitOfTheDay();
  setTimeout(() => react("look", "Wrote yesterday down in my journal.", { actions: [{ label: "Read it", kind: "run", payload: { open: "world:journal" } }, { label: "Later", kind: "dismiss" }] }), 3000);
}

/** New day: wear a different saved look (one sprite-sheet render a day, nothing in between). */
function outfitOfTheDay() {
  if (!store.getSettings().outfitOfDay) return;
  const current = JSON.stringify(store.getAvatar());
  const options = store.getLooks().filter((l) => JSON.stringify(l.config) !== current);
  if (!options.length) return;
  const look = options[Math.floor(Math.random() * options.length)];
  setTimeout(() => void wearAvatar(look.config).then((r) => r.ok && setTimeout(() => send("pet:say", { text: `Outfit of the day: ${look.name}. Thoughts?`, anim: "happy" }), 3500)), 6000);
}

function remember(event: string, data?: Record<string, number | string>) {
  checkDay();
  const moment = recordEvent(mem, event, (data ?? {}) as { app?: string; from?: string; dist?: number });
  if (["jump", "stick", "ledge", "walljump", "landed", "climb", "thrown", "mantle", "landed-window"].includes(event)) memDirty = true;
  if (moment) setTimeout(() => send("pet:say", { text: moment }), 900);
}

function talkContext(extra: Partial<TalkContext> = {}): TalkContext {
  const s = store.getSettings();
  return {
    hour: new Date().getHours(),
    bond: mem.bond,
    windows: play?.windowCount() ?? 0,
    runsToday: mem.today.runs,
    favApp: favouriteApp(mem),
    best: mem.best.jump,
    you: mem.you,
    name: s.petName,
    lateToday,
    awayMinutes: lastAwayMinutes,
    journalCount: mem.journal.length,
    ...extra,
  };
}

/** Open a quick-reply conversation (three answers). Returns false if nothing fits right now. */
function startConversation(onlyId?: string): boolean {
  if (store.getSettings().speech === "off" || isPaused() || !pet?.isVisible()) return false;
  checkDay();
  const ctx = talkContext();
  const conv = pickConversation(ctx, mem, Date.now(), Math.random, onlyId);
  if (!conv) return false;
  lastConvAt = Date.now();
  openConv = { id: conv.id, at: Date.now() };
  const opener = fillTalk(conv.opener[Math.floor(Math.random() * conv.opener.length)], ctx);
  react("look", opener, { important: true, actions: conv.replies.map((r, i) => ({ label: r.label, kind: "reply" as const, payload: { conv: conv.id, i } })) });
  return true;
}

function replyTo(convId: string, i: number) {
  const conv = CONVERSATIONS.find((c) => c.id === convId);
  if (!conv || !openConv || openConv.id !== convId) return;
  openConv = null;
  touched();
  const before = bondLevel(mem.bond);
  const r = answer(conv, i, talkContext(), mem, Date.now());
  memDirty = true;
  send("pet:say", { text: r.text });
  const after = bondLevel(mem.bond);
  if (after > before) setTimeout(() => send("pet:say", { text: bondUpLine(after), anim: "happy" }), 2600);
  if (r.effect) setTimeout(() => applyEffect(r.effect!), 700);
}

function bondUpLine(level: number): string {
  return [
    "",
    "Okay. You're alright. (Bond: Buddies)",
    "We're crew now. Don't make it weird. (Bond: Crew)",
    "...Best friends. Fine. Yes. (Bond: Best friends)",
  ][level] ?? `(Bond: ${BOND_LEVELS[level]?.name})`;
}

function applyEffect(effect: string) {
  switch (effect) {
    case "run": case "sit": case "perch": case "climb":
      if (!play?.doNow(effect)) bark("direct-fail");
      break;
    case "direct": openDirect(); break;
    case "follow": startFollow(); break;
    case "nap":
      send("pet:force-sleep", true);
      setTimeout(() => send("pet:force-sleep", false), 3 * 60_000);
      break;
    case "journal": openWorld("journal"); break;
    case "setname": openWorld("journal"); break;
  }
}

// ---- chat: type (or talk) to the pet. Kile 2.0 answers in three tiers (src/main/intel/assistant.ts):
// desktop commands, the pocket brain, then only the model you picked in Settings → Assistant.
// The Apple helper only runs while you're chatting and quits itself a few minutes later.

let chatWin: BrowserWindow | null = null;
const brain = new Brain(
  process.platform !== "darwin" ? null : app.isPackaged ? path.join(process.resourcesPath, "native", "brain-helper") : path.join(app.getAppPath(), "native", "bin", "brain-helper"),
);
let intel: Intel | null = null;
let centerWin: BrowserWindow | null = null;
let voice: Voice | null = null;

function pocketContext(): PocketContext {
  const s = store.getSettings();
  return {
    name: s.petName, you: mem.you, personality: s.personality,
    bondName: BOND_LEVELS[bondLevel(mem.bond)]?.name ?? "Strangers",
    runsToday: mem.today.runs, bestJump: mem.best.jump, favApp: favouriteApp(mem) ?? "", now: new Date(),
    doing: describeActivity(activity?.a ?? null, activity?.minutes ?? 0),
  };
}

function chatState() {
  const a = intel?.assistant;
  const s = store.getSettings().assistant;
  return { log: a?.log ?? [], busy: !!a?.busy, brain: s.enabled ? s.brain : "none", appleStatus: brain.status, voice: voiceState(), awareness: s.awareness };
}

function chatPush() {
  if (chatWin && !chatWin.isDestroyed()) chatWin.webContents.send("chat:update", chatState());
  centerWin?.webContents.send("chat:update", chatState());
}

function openChat() {
  void senseActivity();
  if (chatWin && !chatWin.isDestroyed()) {
    chatWin.show();
    chatWin.focus();
    return;
  }
  const pb = pet?.getBounds();
  const display = usableArea(screen.getDisplayMatching(pb ?? { x: 0, y: 0, width: 1, height: 1 }));
  const W = 360, H = 480;
  let x = pb ? pb.x + pb.width - 40 : display.x + display.width - W - 40;
  if (x + W > display.x + display.width) x = (pb?.x ?? display.x + display.width) - W + 40;
  x = Math.max(display.x, Math.min(x, display.x + display.width - W));
  const y = Math.max(display.y, Math.min((pb ? pb.y + pb.height / 2 : display.y + 80) - H / 2, display.y + display.height - H));
  chatWin = new BrowserWindow({
    x: Math.round(x), y: Math.round(y), width: W, height: H, minWidth: 300, minHeight: 320,
    title: `Chat with ${store.getSettings().petName}`, alwaysOnTop: true, fullscreenable: false,
    backgroundColor: nativeTheme.shouldUseDarkColors ? "#1d1a21" : "#fbf8f4",
    webPreferences: { preload: preload(), contextIsolation: true, sandbox: false },
  });
  chatWin.setMenuBarVisibility(false);
  rendererUrl(chatWin, "chat");
  chatWin.on("closed", () => (chatWin = null));
  bark("chat-open");
  // Start the on-device model while you type, so the first answer comes quicker (only if it is the brain you picked).
  const a = store.getSettings().assistant;
  if (a.enabled && a.brain === "apple") brain.warm();
}

function chatSay(text: string, anim = "happy") {
  // Mirror short answers in his speech bubble too.
  const short = text.length > 90 ? text.slice(0, 87).replace(/\s+\S*$/, "") + "…" : text;
  send("pet:say", { text: short, anim });
}

/** Side effects of a pocket-brain reply (your name, pet moves, timers). Returns the text to show. */
async function onPocket(quick: PocketReply): Promise<string> {
  let text = quick.text;
  if (quick.setYou) {
    mem.you = quick.setYou;
    memDirty = true;
  }
  if (quick.remind) {
    // Timers and "in 10 min" reminders now go through the action registry and survive restarts.
    const intel = useIntel();
    const out = quick.remind.what
      ? await intel.executor.propose("set_reminder", { at: new Date(Date.now() + quick.remind.ms).toISOString(), text: quick.remind.what }, "user")
      : await intel.executor.propose("set_timer", { seconds: Math.round(quick.remind.ms / 1000) }, "user");
    if (out.status !== "done" || !out.result.ok) text = out.status === "done" ? out.result.text : "reason" in out ? out.reason : text;
  }
  if (quick.effect) {
    const e = quick.effect;
    setTimeout(() => (e === "teach" ? openTeach() : e === "customize" ? openCustomize() : e === "settings" ? openSettings() : applyEffect(e)), 600);
  }
  return text;
}

function chatAsk(raw: string, attachments: string[] = []) {
  const intel = useIntel();
  touched();
  const s = store.getSettings().assistant;
  stat("chat", { brain: s.enabled && s.brain !== "none" ? (s.brain === "apple" ? "big" : s.brain) : "pocket" });
  void intel.assistant.ask(raw, attachments);
}

function chatClear() {
  if (!intel || intel.assistant.busy) return; // nothing to clear yet, or wait for the answer in flight
  intel.assistant.clear();
  brain.reset(brainInstructions(pocketContext()));
  chatPush();
}

/** The character shows what the assistant is doing (listening, thinking, waiting for your OK…). */
let assistState: AssistState = "idle";
let assistTimer: ReturnType<typeof setTimeout> | undefined;
function setAssistState(st: AssistState, detail?: string) {
  assistState = st;
  send("pet:assist", { state: st, detail });
  centerWin?.webContents.send("assist:state", { state: st, detail });
  clearTimeout(assistTimer);
  // success / error are moments, not states: fall back to idle.
  if (st === "success" || st === "error") assistTimer = setTimeout(() => setAssistState("idle"), 2500);
}

/** The assistant, created on first use (chat, Command Center, AI settings) or at launch only if reminders are waiting. */
function useIntel(): Intel {
  return intel ?? startIntel();
}

function startIntel(): Intel {
  intel = createIntel({
    brain,
    say: (text, anim) => chatSay(text, anim),
    alert: (text) => react("wave", text, { important: true, actions: [{ label: "Got it", kind: "dismiss" }] }),
    notify: (title, body) => {
      // He tells you himself; the system notification is for when he's hidden or you're elsewhere.
      if (Notification.isSupported() && (!pet?.isVisible() || focus.mode !== "idle" || powerMonitor.getSystemIdleTime() > 60)) new Notification({ title, body }).show();
    },
    state: setAssistState,
    chatUpdate: chatPush,
    persona: () => brainInstructions(pocketContext()),
    shrug: () => shrug(pocketContext()),
    pocket: (text) => pocketReply(text, pocketContext()),
    onPocket,
    doing: () => pocketContext().doing ?? "",
    startFocus: (minutes) => startFocus(minutes),
    runTrick: (trick, files, targetMB) =>
      new Promise<ActionResult>((resolve) => {
        const known = BUILTIN_TRICKS.some((b) => b.id === trick) || store.getTricks().some((t) => t.id === trick && !t.disabled);
        if (!known) return resolve({ ok: false, text: `I don't know a trick called “${trick}”.` });
        enqueue({ id: trick, files, targetMB, done: resolve });
      }),
    runWorkflow: (name) => runWorkflowByName(name),
    workflowNames: () => store.getTricks().flatMap((t) => (!t.disabled && t.trigger.type === "command" ? [t.name, ...(t.trigger.phrase ? [t.trigger.phrase] : [])] : [])),
  });
  intel.reminders.start();
  return intel;
}

/** Voice state without starting voice: "idle" means ready to listen on the first press. */
function voiceState(): string {
  if (voice) return voice.state();
  const a = store.getSettings().assistant;
  return a.enabled && a.voice.enabled ? "idle" : "off";
}

/** Push-to-talk, created the first time it's used (the helper process starts only on the first press). */
function useVoice(): Voice {
  if (voice) return voice;
  voice = new Voice({
    platform: process.platform,
    helper: process.platform !== "darwin" ? null : app.isPackaged ? path.join(process.resourcesPath, "native", "listen-helper") : path.join(app.getAppPath(), "native", "bin", "listen-helper"),
    onState: (st, detail) => {
      // The red mic badge on the pet is on for exactly as long as the microphone is.
      setAssistState(st === "listening" ? "listening" : assistState === "listening" ? "idle" : assistState, detail);
      chatPush();
    },
    onPartial: (text) => send("pet:say", { text: `“${text.slice(-80)}”`, anim: "look" }),
    onFinal: (text) => {
      openChat();
      chatAsk(text);
    },
    onError: (msg) => react("confused", msg, { important: true }),
  });
  syncVoice();
  return voice;
}

/** Voice follows Settings: on only if the assistant and voice are both on. */
function syncVoice() {
  if (!voice) return;
  const a = store.getSettings().assistant;
  voice.enabled = a.enabled && a.voice.enabled;
  if (!voice.enabled) voice.shutdown();
}

// ---- point and direct: a see-through overlay you click once

let directWin: BrowserWindow | null = null;
function openDirect() {
  if (!pet || !play) return;
  if (directWin && !directWin.isDestroyed()) return directWin.focus();
  const display = screen.getDisplayMatching(pet.getBounds());
  directWin = new BrowserWindow({
    ...display.bounds, transparent: true, frame: false, resizable: false, movable: false, hasShadow: false, skipTaskbar: true,
    alwaysOnTop: true, fullscreenable: false, backgroundColor: "#00000000",
    webPreferences: { preload: preload(), contextIsolation: true, sandbox: false, spellcheck: false },
  });
  directWin.setAlwaysOnTop(true, "screen-saver");
  directWin.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  rendererUrl(directWin, "direct");
  directWin.on("closed", () => (directWin = null));
}

function startFollow() {
  play?.startFollow(60_000);
  bark("follow");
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

interface Job {
  id: string; files: string[]; targetMB?: number; fromSuggestion?: boolean; trick?: Trick; label?: string; screenshot?: boolean;
  /** Called once with the outcome (chat file tools wait for it). */
  done?: (r: ActionResult) => void;
}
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
  if (!job.files.length) {
    job.done?.({ ok: false, text: "I couldn't find any files in that." });
    return react("confused", "I couldn't find any files in that.", { error: true });
  }
  queue.push(job);
  if (running && !job.screenshot) react("eating", `Got it, that's next in line (${queue.length} waiting).`, { important: true });
  pushState();
  void pump();
}

async function pump() {
  if (running || !queue.length) return;
  const job = queue.shift()!;
  // Screenshot jobs: skip files we made ourselves (a convert/resize output saved next to the
  // screenshot looks like a screenshot too, and would trigger the trick again, forever), and
  // files an earlier screenshot trick already moved away.
  if (job.screenshot && job.files.some((f) => ownOutputs.has(f) || !fs.existsSync(f))) return void pump();
  const resolved = resolveTrick(job);
  if (!resolved) {
    job.done?.({ ok: false, text: "I don't know that trick." });
    react("confused", line("confused"), { error: true });
    return pump();
  }
  const abort = new AbortController();
  running = { job, abort };
  pushState();
  if (!job.screenshot) send("pet:progress", `Working on ${job.files.length} file${job.files.length > 1 ? "s" : ""}…`);
  const started = Date.now();
  try {
    const r = await runTrick(resolved.trick, job.files, {
      allowedFolders: store.getSettings().allowedFolders,
      ffmpegPath,
      label: resolved.label,
      signal: abort.signal,
      onProgress: (step, total) => !job.screenshot && send("pet:progress", total > 1 ? `Step ${step} of ${total}…` : "Working…"),
      toClipboard,
      desktop: desktopStep,
    });
    store.addWorkflowRun({ at: new Date().toISOString(), trick: resolved.trick.name, trigger: job.screenshot ? "screenshot" : resolved.trick.trigger.type, ok: true, dryRun: false, summary: `${job.files.length - r.skipped.length} file(s) in, ${r.outputs.length} out${r.skipped.length ? `, ${r.skipped.length} skipped by conditions` : ""}` });
    const now = Date.now();
    r.created.forEach((p) => ownOutputs.set(p, now));
    const at = new Date().toISOString();
    store.addRecent({ at, trick: resolved.trick.name, outputs: r.outputs, created: r.created, moved: r.moved });
    if (resolved.saved) store.updateTrick(resolved.saved.id, { runs: (resolved.saved.runs ?? 0) + 1, lastRun: at });
    const compressing = resolved.trick.steps.some((s) => s.action === "compress");
    const saved = compressing ? Math.max(0, r.inputBytes - r.outputBytes) : 0;
    bumpStats({ files: job.files.length, tricks: 1, bytesSaved: saved });
    recordActivity();
    stat("trick_run", { kind: resolved.saved ? "taught" : "built-in", trigger: job.screenshot ? "screenshot" : "drop", files: Math.min(job.files.length, 50) });
    awardXp(XP.trick(job.files.length) + (job.fromSuggestion ? XP.suggestionBonus : 0), "trick");
    // Clipboard-only result (e.g. screenshot → clipboard): a quick camera flash and a line, no file buttons.
    if (r.copied && !r.created.length && !r.moved.length) {
      job.done?.({ ok: true, text: "Copied to your clipboard." });
      if (job.screenshot) {
        send("pet:react", { anim: "snap" });
        bark("screenshot");
      } else react("happy", "Copied to your clipboard.", { important: true });
      return;
    }
    const what = r.outputs.length === 1 ? path.basename(r.outputs[0]) : `${r.outputs.length} files`;
    const savedText = saved > 0.1 * MB ? ` Saved ${(saved / MB).toFixed(1)} MB.` : "";
    // Verified: every output exists, and every original is still there unless a move step moved it.
    const verified = r.outputs.every((o) => fs.existsSync(o)) && job.files.every((f) => fs.existsSync(f) || r.moved.some((m) => m.from === f));
    job.done?.({ ok: true, text: `Made ${what}.${savedText} ${r.moved.length ? "" : "Your original is untouched. "}Undo is in my speech bubble.`.trim(), verified, data: { outputs: r.outputs } });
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
    job.done?.({ ok: false, text: msg });
    store.addWorkflowRun({ at: new Date().toISOString(), trick: resolved.trick.name, trigger: job.screenshot ? "screenshot" : resolved.trick.trigger.type, ok: false, dryRun: false, summary: msg.slice(0, 120) });
    react("confused", msg, { error: true });
  } finally {
    running = null;
    send("pet:progress", null);
    pushState();
    void pump();
  }
}

/** Images go on the clipboard as images (paste straight into chats/docs); anything else as its path. */
async function toClipboard(file: string) {
  const png = /\.png$/i.test(file) ? fs.readFileSync(file) : null; // PNG screenshots: copy the bytes as they are
  const img = png ? null : nativeImage.createFromPath(file);
  if (!png && img!.isEmpty()) return clipboard.writeText(file);
  const data = png ?? img!.toPNG();
  await clipboard.write([new ClipboardItem({ "image/png": new Blob([new Uint8Array(data)], { type: "image/png" }) })]);
}

// ---- screenshot tricks: the folder watcher only exists while at least one is switched on.
let stopShots: (() => void) | null = null;
function refreshScreenshotWatch() {
  const tricks = store.getTricks().filter((t) => !t.disabled && t.trigger.type === "screenshot");
  stopShots?.();
  stopShots = null;
  if (!tricks.length) return;
  const dir = screenshotFolder();
  stopShots = watchScreenshots(dir, (file) => {
    if (isPaused()) return;
    // Our own outputs carry a "(label)" suffix; real screenshots don't (Windows numbers them "(12)").
    if (ownOutputs.has(file) || /\((?!\d+\))[^)]*\)\.[a-z0-9]+$/i.test(path.basename(file))) return;
    for (const t of store.getTricks().filter((x) => !x.disabled && x.trigger.type === "screenshot")) {
      const types = fileTypesOf(t.trigger);
      if (types?.length && !types.some((ty) => sameType(ty, extOf(file)))) continue;
      enqueue({ id: t.id, files: [file], screenshot: true });
    }
  });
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

// ---- Tricks 2.0: desktop steps, "say it" tricks and scheduled tricks (same engine, same Executor)

/** One desktop step of a trick, through the Executor like a command you typed (source "workflow"). */
async function desktopStep(step: DesktopStep): Promise<{ ok: boolean; text: string }> {
  if (step.action === "say") {
    chatSay(step.text, "talk");
    return { ok: true, text: step.text };
  }
  const intel = useIntel();
  const [id, params] =
    step.action === "open_app" ? ["open_app", { name: step.app }]
    : step.action === "open_url" ? ["open_url", { url: step.url }]
    : step.action === "open_folder" ? ["open_folder", { folder: step.folder }]
    : step.action === "timer" ? ["set_timer", { seconds: step.minutes * 60, ...(step.label ? { label: step.label } : {}) }]
    : ["start_focus", { minutes: step.minutes }];
  const out = await intel.executor.propose(id, params, "workflow");
  if (out.status === "done") return { ok: out.result.ok, text: out.result.text };
  return { ok: false, text: out.status === "confirm" ? "That step needs your OK, so I stopped." : out.reason };
}

const desktopRunning = new Set<string>();
/** Run a trick that has only desktop steps (no files). Bounded: one run of a trick at a time. */
async function runDesktopTrick(trick: Trick | SavedTrick, trigger: string): Promise<ActionResult> {
  if (desktopRunning.has(trick.name)) return { ok: false, text: `“${trick.name}” is already running.` };
  desktopRunning.add(trick.name);
  setAssistState("processing", trick.name);
  try {
    const r = await runTrick(trick, [], { allowedFolders: store.getSettings().allowedFolders, ffmpegPath, label: trick.name, desktop: desktopStep });
    const at = new Date().toISOString();
    if ("id" in trick) store.updateTrick(trick.id, { runs: (trick.runs ?? 0) + 1, lastRun: at });
    store.addWorkflowRun({ at, trick: trick.name, trigger, ok: true, dryRun: false, summary: r.said.join(" · ").slice(0, 160) });
    react("happy", `“${trick.name}” done.`, { important: true });
    setAssistState("success");
    stat("trick_run", { kind: "taught", trigger, files: 0 });
    return { ok: true, text: `Ran “${trick.name}”: ${r.said.join(" ")}`.trim(), verified: true };
  } catch (e) {
    const msg = e instanceof TrickError ? e.message : `Something broke: ${(e as Error).message}`;
    store.addWorkflowRun({ at: new Date().toISOString(), trick: trick.name, trigger, ok: false, dryRun: false, summary: msg.slice(0, 120) });
    react("confused", `“${trick.name}” stopped: ${msg}`, { error: true });
    setAssistState("error");
    return { ok: false, text: `“${trick.name}” stopped: ${msg}` };
  } finally {
    desktopRunning.delete(trick.name);
  }
}

function runWorkflowByName(name: string): Promise<ActionResult> {
  const n = name.trim().toLowerCase();
  const t = store.getTricks().find((x) => !x.disabled && x.trigger.type === "command" && [x.name, x.trigger.phrase ?? ""].some((p) => p.toLowerCase() === n));
  if (!t) return Promise.resolve({ ok: false, text: `I don't have a trick called “${name}” that you can start by saying it.` });
  return runDesktopTrick(t, "command");
}

// Scheduled tricks: a 30 s check, only while at least one scheduled trick is switched on.
let scheduleTimer: ReturnType<typeof setInterval> | null = null;
function refreshSchedules() {
  const any = store.getTricks().some((t) => !t.disabled && t.trigger.type === "schedule");
  if (any && !scheduleTimer) {
    scheduleTimer = setInterval(() => {
      if (isPaused()) return;
      const now = new Date();
      for (const t of store.getTricks()) if (!t.disabled && scheduleDue(t, now, t.lastRun)) void runDesktopTrick(t, "schedule");
    }, 30_000);
  } else if (!any && scheduleTimer) {
    clearInterval(scheduleTimer);
    scheduleTimer = null;
  }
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
  stat("focus_started", { minutes: Math.round(minutes) });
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
    const area = usableArea(screen.getPrimaryDisplay());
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
  let img = nativeImage.createFromPath(path.join(characterDir(), "preview.png"));
  if (img.isEmpty()) img = appIcon(); // never an empty (invisible) tray icon
  const size = process.platform === "win32" ? 16 : 20;
  return img.isEmpty() ? nativeImage.createEmpty() : img.resize({ width: size, height: size, quality: "best" });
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
    tray.on("double-click", () => togglePet(true));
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
    { label: "Send me somewhere…", accelerator: "CommandOrControl+Alt+G", click: () => openDirect() },
    { label: "Follow me", click: () => startFollow() },
    { label: "Chat…", accelerator: "CommandOrControl+Alt+K", click: () => openChat() },
    { label: "Talk", click: () => startConversation() || react("look", "Nothing to say right now. Ask me later.", { important: true }) },
    { type: "separator" },
    { label: "Teach a Trick…", accelerator: "CommandOrControl+Alt+T", click: () => openTeach() },
    { label: "Backpack…", click: () => openBackpack() },
    { label: "Character Creator…", click: () => openCustomize() },
    {
      label: "Outfits",
      submenu: store.getLooks().length
        ? store.getLooks().map((l) => ({ label: l.name, click: () => void wearAvatar(l.config) }))
        : [{ label: "Save looks in the Character Creator", enabled: false }],
    },
    ...(store.getLooks().length >= 2
      ? [{ label: "Outfit of the day", type: "checkbox" as const, checked: !!store.getSettings().outfitOfDay, click: () => (store.updateSettings({ outfitOfDay: !store.getSettings().outfitOfDay }), refreshTray()) }]
      : []),
    {
      label: isPaused() ? "Resume (paused)" : "Pause for 1 hour",
      click: () => {
        store.updateSettings({ pausedUntil: isPaused() ? 0 : Date.now() + 3_600_000 });
        react("sleep", isPaused() ? "Pausing for an hour. Shh." : "I'm back!", { important: true });
        pushState();
      },
    },
    { label: "Reset position", click: resetPosition },
    { label: "Command Center…", accelerator: "CommandOrControl+Alt+J", click: () => openCenter() },
    { label: "Settings…", accelerator: "CommandOrControl+,", click: () => openSettings() },
    pendingUpdate
      ? { label: `Update to ${pendingUpdate.version}…`, click: () => void installUpdate() }
      : { label: "Check for updates…", click: () => void checkUpdates(true) },
    { type: "separator" },
    { label: `Quit ${s.petName}`, click: () => app.quit() },
  ];
}

function showContextMenu() {
  Menu.buildFromTemplate(mainMenuTemplate(false)).popup({ window: pet ?? undefined });
}

function openWindow(existing: BrowserWindow | null, view: string, title: string, w: number, h: number): BrowserWindow {
  if (existing && !existing.isDestroyed()) {
    const cur = existing.webContents.getURL().split("#")[1] ?? "";
    if (cur !== view && cur.split(":")[0] !== view) rendererUrl(existing, view);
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
/** Kile 2.0 Command Center: one window for chat, commands, workflows, workspaces, reminders, memory… */
function openCenter(tab?: string) {
  const fresh = !centerWin || centerWin.isDestroyed();
  // A new window reads its first section from the address (#center:Memory); an open one gets a message.
  centerWin = openWindow(centerWin, fresh && tab ? `center:${tab}` : "center", `${store.getSettings().petName} · Command Center`, 900, 680);
  if (fresh) centerWin.on("closed", () => (centerWin = null));
  if (tab && !fresh) {
    const w = centerWin;
    const go = () => w.webContents.send("center:tab", tab);
    if (w.webContents.isLoading()) w.webContents.once("did-finish-load", go);
    else go();
  }
}
function openTeach(editId?: string) {
  teachWin = openWindow(teachWin, editId ? `teach:${editId}` : "teach", editId ? "Edit Trick" : "Teach a Trick", 560, 760);
  react("idle", line("teach"));
}

// ============================================================ hotkeys, login item, dock

function registerHotkeys() {
  refreshScreenshotWatch(); // tricks changed: start or stop the screenshot watcher too
  refreshSchedules();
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
  safe("CommandOrControl+Alt+G", () => openDirect());
  safe("CommandOrControl+Alt+K", () => openChat());
  safe("CommandOrControl+Alt+J", () => openCenter());
  const va = store.getSettings().assistant;
  if (va.enabled && va.voice.enabled && !safe(va.voice.hotkey, () => useVoice().toggle())) {
    setTimeout(() => react("confused", `Couldn't use ${va.voice.hotkey} for push-to-talk. Another app may own it. Pick another in Command Center → Settings.`, { error: true }), 4000);
  }
  for (const t of store.getTricks()) {
    if (t.trigger.type !== "hotkey" || t.disabled) continue;
    if (!safe(t.trigger.keys, () => pickFilesAndRun(t))) {
      setTimeout(() => react("confused", `Couldn't use ${t.trigger.type === "hotkey" ? t.trigger.keys : ""} for “${t.name}”. Another app may own that shortcut.`, { error: true }), 4000);
    }
  }
}

async function pickFilesAndRun(trick: SavedTrick | Trick, id?: string) {
  // A trick with only desktop steps (open apps, timers…) needs no files.
  if (!trick.steps.some(isFileStep)) return void runDesktopTrick(trick, "hotkey");
  const types = fileTypesOf(trick.trigger);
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
  const ft = fileTypesOf(trick.trigger);
  if (steps.includes("merge_pdf") && ft?.length && !ft.some((t) => t === "pdf")) out.push({ text: "Merging needs PDFs (or images) as input." });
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
  ipcMain.on("pet:open", (_e, p: string) => {
    if (typeof p !== "string" || !p) return;
    // The only web page a bubble opens is this project's release page.
    if (p.startsWith(`https://github.com/${REPO}/`)) return void shell.openExternal(p);
    if (!/^[a-z]{2,}:/i.test(p)) void shell.openPath(p); // a file path (C:\ is fine), not some other URL
  });
  ipcMain.on("pet:copy", (_e, t: string) => t && clipboard.writeText(String(t)));
  ipcMain.on("pet:undo", (_e, at?: string) => undo(at));
  ipcMain.on("pet:cancel", () => cancelRunning());
  ipcMain.on("pet:bubble-run", (_e, payload: { wearHat?: string; open?: string; focus?: boolean; usage?: boolean }) => {
    if (payload?.wearHat && unlockedHats(store.getProgress().xp).some((h) => h.id === payload.wearHat)) {
      store.updateSettings({ hat: payload.wearHat });
      pushState();
    }
    if (payload?.open === "backpack") openBackpack();
    if (payload?.open?.startsWith("world")) openWorld(payload.open.split(":")[1]);
    if (payload?.focus) startFocus();
    if (typeof payload?.usage === "boolean") setUsageChoice(payload.usage);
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
    react("love", pickBark("petted", barkContext(), barkMemory) ?? line("petted"));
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
      if (store.getSettings().speech === "off") return null;
      // A click starts a conversation if there's one to have (not more than every 90 s); otherwise a quick line.
      if (Date.now() - lastConvAt > 90_000 && pickConversation(talkContext(), mem, Date.now())) {
        setTimeout(() => startConversation(), 250);
        return null;
      }
      return pickBark("poke", barkContext(), barkMemory);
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
  ipcMain.handle("settings:get", () => ({ settings: store.getSettings(), tricks: store.getTricks(), version: currentVersion(), update: pendingUpdate?.version ?? null, userData: app.getPath("userData") }));
  ipcMain.handle("update:check", () => checkUpdates(true));
  ipcMain.on("update:install", () => void installUpdate());
  ipcMain.handle("settings:update", (_e, patch: unknown) => {
    const allowed = sanitizeSettingsPatch(patch, {
      unlockedHats: unlockedHats(store.getProgress().xp).map((h) => h.id),
      current: store.getSettings(),
    });
    // The classic "Comment on what I'm doing" switch and the Command Center's awareness level stay in step.
    const cur = store.getSettings();
    if (allowed.watchActivity === true && cur.assistant.awareness === 0) store.updateSettings({ ...allowed, assistant: { ...cur.assistant, awareness: 2 } });
    else store.updateSettings(allowed);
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
    // Switching on an imported trick is you saying you've looked at it.
    if (t) store.updateTrick(id, { disabled: !t.disabled, ...(t.disabled ? { imported: false } : {}) });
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
        // Imported tricks are untrusted: validated like any other, then kept switched OFF until
        // you've looked at them (Settings → Tricks shows every step).
        const parsed = TrickSchema.safeParse(JSON.parse(fs.readFileSync(f, "utf8")));
        if (parsed.success) {
          const saved = store.saveTrick(parsed.data);
          store.updateTrick(saved.id, { disabled: true, imported: true });
          n++;
        }
      } catch {
        /* skip bad files */
      }
    }
    registerHotkeys();
    broadcast("settings:changed");
    react(n ? "happy" : "confused", n ? `Got ${n} trick${n > 1 ? "s" : ""} from a file. ${n > 1 ? "They're" : "It's"} switched off until you check ${n > 1 ? "them" : "it"} in Settings → Tricks.` : "Those files didn't contain any tricks I can use.", { important: true });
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
      stat("trick_taught", { trigger: parsed.data.trigger.type, steps: parsed.data.steps.length });
      recordActivity();
      awardXp(XP.teach, "teach");
      react("happy", `Learned “${saved.name}”!`, { important: true });
    }
    registerHotkeys();
    broadcast("settings:changed");
    return { ok: true };
  });
  ipcMain.handle("teach:dry-run", async (_e, raw: unknown, pick?: boolean) => {
    const parsed = TrickSchema.safeParse(raw);
    if (!parsed.success) return { ok: false, reason: parsed.error.issues[0].message };
    let files: { path: string; size: number }[] = [];
    if (pick && parsed.data.steps.some(isFileStep)) {
      const res = await dialog.showOpenDialog({ title: "Pick files to try it on (nothing is changed)", properties: ["openFile", "multiSelections"] });
      if (res.canceled) return { ok: false, reason: "cancelled" };
      files = res.filePaths.slice(0, 50).map((p) => ({ path: p, size: fs.statSync(p).size }));
    }
    const allowed = store.getSettings().allowedFolders;
    const plan = dryRun(parsed.data, files, {
      allowed: (f) => {
        try {
          assertAllowedFolder(f, allowed);
          return true;
        } catch {
          return false;
        }
      },
      appExists: (n) => useIntel().appExists(n),
    });
    store.addWorkflowRun({ at: new Date().toISOString(), trick: parsed.data.name, trigger: parsed.data.trigger.type, ok: true, dryRun: true, summary: `${plan.steps.length} steps, ${plan.warnings.length} warnings` });
    return { ok: true, plan: { ...plan, files: { kept: plan.files.kept.map((f) => path.basename(f)), skipped: plan.files.skipped.map((f) => path.basename(f)) } } };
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
  ipcMain.handle("avatar:get", () => sanitizeAvatar(store.getAvatar() ?? STARTER_AVATAR));
  // ---- wardrobe: saved looks you can switch between from the right-click menu
  ipcMain.handle("looks:list", () => store.getLooks());
  ipcMain.handle("looks:save", (_e, raw: unknown, name: unknown) => {
    const config = sanitizeAvatar(raw);
    const looks = store.getLooks();
    const label = String(name ?? "").trim().slice(0, 30) || `Look ${looks.length + 1}`;
    store.setLooks([{ id: randomUUID(), name: label, config, savedAt: new Date().toISOString() }, ...looks.filter((l) => l.name !== label)]);
    refreshTray();
    return store.getLooks();
  });
  ipcMain.handle("looks:delete", (_e, id: unknown) => {
    store.setLooks(store.getLooks().filter((l) => l.id !== id));
    refreshTray();
    return store.getLooks();
  });
  ipcMain.handle("avatar:save", async (_e, raw: unknown) => wearAvatar(raw));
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
  ipcMain.handle("chat:init", () => ({ ...chatState(), name: store.getSettings().petName }));
  ipcMain.on("chat:open", () => openChat());
  ipcMain.on("chat:ask", (_e, payload: unknown) => {
    // Old renderer: a string. Kile 2.0: { text, files } where files are paths of things you dropped or picked.
    const p = typeof payload === "string" ? { text: payload, files: [] } : (payload as { text?: unknown; files?: unknown }) ?? {};
    const files = Array.isArray(p.files) ? p.files.filter((f): f is string => typeof f === "string").slice(0, 20) : [];
    chatAsk(String(p.text ?? ""), files);
  });
  ipcMain.on("chat:clear", () => chatClear());
  ipcMain.on("chat:stop", () => intel?.assistant.stop());
  ipcMain.on("chat:decide", (_e, p: { token?: unknown; yes?: unknown }) => {
    if (intel && p && typeof p.token === "string") void intel.assistant.decide(p.token, p.yes === true);
  });
  ipcMain.handle("chat:pick-files", async () => {
    const res = await dialog.showOpenDialog({ title: "Show Kile some files", properties: ["openFile", "multiSelections"] });
    return res.canceled ? [] : res.filePaths.slice(0, 20);
  });
  ipcMain.on("talk:reply", (_e, p: { conv: string; i: number }) => p && replyTo(String(p.conv), Number(p.i) || 0));
  ipcMain.handle("direct:init", () => ({ windows: play?.snapshot() ?? [], name: store.getSettings().petName, origin: directWin?.getBounds() ?? { x: 0, y: 0 } }));
  ipcMain.on("direct:pick", (_e, p: { x: number; y: number }) => {
    directWin?.close();
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) return;
    touched();
    play?.stopFollow();
    if (play?.goTo(p.x, p.y)) bark("direct");
    else bark("direct-fail");
  });
  ipcMain.on("direct:cancel", () => directWin?.close());
  ipcMain.handle("talk:set-you", (_e, name: unknown) => {
    mem.you = typeof name === "string" ? name.trim().slice(0, 30) : "";
    memDirty = true;
    saveMem();
    return mem.you;
  });
  ipcMain.handle("journal:get", () => ({
    entries: mem.journal,
    moments: mem.moments,
    bond: { level: bondLevel(mem.bond), name: BOND_LEVELS[bondLevel(mem.bond)].name, next: BOND_LEVELS[bondLevel(mem.bond) + 1]?.name ?? null },
    today: mem.today,
    best: mem.best,
    totals: mem.totals,
    you: mem.you,
  }));
  ipcMain.handle("focus:start", (_e, minutes?: number) => startFocus(minutes));
  ipcMain.handle("focus:stop", () => stopFocus());
  void ITEMS;
}

// ============================================================ Kile 2.0 IPC (assistant, memory, reminders, workspaces)

async function assistantInfo() {
  const s = store.getSettings();
  return {
    settings: s.assistant,
    watchActivity: s.watchActivity,
    keys: useIntel().keys.status(),
    canEncrypt: await useIntel().keys.available(),
    appleStatus: brain.status,
    platform: process.platform,
    voice: voiceState(),
  };
}

function registerIntelIpc() {
  const okStr = (v: unknown, max = 300) => (typeof v === "string" ? v.slice(0, max) : "");
  ipcMain.handle("assistant:get", () => assistantInfo());
  ipcMain.handle("assistant:update", async (_e, patch: unknown) => {
    const cur = store.getSettings();
    const next = applyAssistantPatch(cur.assistant, patch);
    // The old "Comment on what I'm doing" switch and the awareness level stay in step.
    store.updateSettings({ assistant: next, watchActivity: next.awareness > 0 });
    if (!next.enabled || (cur.assistant.brain === "apple" && next.brain !== "apple")) intel?.stopModels();
    syncVoice();
    registerHotkeys();
    broadcast("settings:changed");
    chatPush();
    return assistantInfo();
  });
  ipcMain.handle("assistant:set-key", async (_e, id: unknown, key: unknown) => {
    const r = await useIntel().keys.set(okStr(id, 20), okStr(key, 400));
    return { ...r, info: await assistantInfo() };
  });
  ipcMain.handle("assistant:remove-key", async (_e, id: unknown) => {
    useIntel().keys.remove(okStr(id, 20));
    return assistantInfo();
  });
  ipcMain.handle("assistant:detect", async (_e, id: unknown) => {
    const p = useIntel().providers[okStr(id, 20) as keyof Intel["providers"]];
    if (!p) return { available: false, reason: "Unknown." };
    try {
      return await p.detect();
    } catch {
      return { available: false, reason: "Couldn't check." };
    }
  });
  ipcMain.handle("assistant:pick-dev-repo", async () => {
    const res = await dialog.showOpenDialog({ title: "Pick a git repository (read-only)", properties: ["openDirectory"] });
    if (res.canceled || !res.filePaths[0]) return assistantInfo();
    const dir = res.filePaths[0];
    if (!fs.existsSync(path.join(dir, ".git"))) {
      await dialog.showMessageBox({ type: "info", message: "That folder isn't a git repository.", detail: "Pick the folder that contains the .git folder." });
      return assistantInfo();
    }
    store.updateSettings({ assistant: { ...store.getSettings().assistant, devRepo: dir } });
    return assistantInfo();
  });
  // Buttons in the Command Center: your click is the confirmation (source "button").
  ipcMain.handle("assistant:run", async (_e, id: unknown, params: unknown) => {
    const out = await useIntel().executor.propose(okStr(id, 40), params, "button");
    // The Command Center shows the result itself; the character just reacts.
    if (out.status === "done") setAssistState(out.result.ok ? "success" : "error");
    return out;
  });
  ipcMain.on("voice:toggle", () => useVoice().toggle());
  ipcMain.on("window:open", (_e, which: unknown) => {
    ({ settings: openSettings, teach: () => openTeach(), customize: openCustomize, backpack: openBackpack, world: () => openWorld("explore"), journal: () => openWorld("journal"), chat: openChat } as Record<string, () => unknown>)[String(which)]?.();
  });
  // "Run now" from the Command Center: your click starts it (desktop tricks run, file tricks ask for files).
  ipcMain.handle("tricks:run-now", async (_e, id: unknown) => {
    const t = store.getTricks().find((x) => x.id === id);
    if (!t) return { ok: false, text: "That trick is gone." };
    if (t.disabled) return { ok: false, text: "Turn it on first." };
    if (!t.steps.some(isFileStep)) return runDesktopTrick(t, "button");
    await pickFilesAndRun(t);
    return { ok: true, text: "Pick the files to run it on." };
  });
  ipcMain.on("center:open", (_e, tab?: unknown) => openCenter(typeof tab === "string" ? tab : undefined));
  ipcMain.handle("assistant:history", () => ({ actions: store.getActionLog(), workflows: store.getWorkflowRuns() }));
  ipcMain.handle("assistant:clear-history", () => (store.clearActionLog(), true));

  // memory
  ipcMain.handle("memory:list", () => store.getMemories());
  ipcMain.handle("memory:add", (_e, text: unknown, kind: unknown) => {
    if (!store.getSettings().assistant.allow.memory) return { ok: false, text: "Memory is switched off." };
    return useIntel().remember(okStr(text), (["preference", "fact", "note"] as const).find((k) => k === kind) ?? "note");
  });
  ipcMain.handle("memory:edit", (_e, id: unknown, text: unknown) => {
    const r = editMemory(store.getMemories(), okStr(id, 64), okStr(text));
    if (r.ok) store.setMemories(r.items);
    return r.ok ? { ok: true } : r;
  });
  ipcMain.handle("memory:delete", (_e, id: unknown) => (store.setMemories(removeMemory(store.getMemories(), okStr(id, 64))), true));
  ipcMain.handle("memory:clear", async () => {
    const { response } = await dialog.showMessageBox({ type: "warning", buttons: ["Forget everything", "Cancel"], cancelId: 1, message: "Forget everything Kile remembers about you?", detail: "This can't be undone. Export first if you want a copy." });
    if (response !== 0) return false;
    store.setMemories([]);
    return true;
  });
  ipcMain.handle("memory:export", async () => {
    const res = await dialog.showSaveDialog({ defaultPath: `kile-memories-${dayKey()}.json` });
    if (res.canceled || !res.filePath) return false;
    fs.writeFileSync(res.filePath, JSON.stringify(exportMemories(store.getMemories()), null, 2));
    return true;
  });
  ipcMain.handle("memory:import", async () => {
    const res = await dialog.showOpenDialog({ properties: ["openFile"], filters: [{ name: "Kile memories", extensions: ["json"] }] });
    if (res.canceled || !res.filePaths[0]) return null;
    try {
      const r = importMemories(store.getMemories(), JSON.parse(fs.readFileSync(res.filePaths[0], "utf8")), () => randomUUID());
      store.setMemories(r.items);
      return { added: r.added, skipped: r.skipped };
    } catch {
      return { added: 0, skipped: 0, error: "That file isn't a memory export." };
    }
  });

  // reminders
  ipcMain.handle("reminders:list", () => useIntel().reminders.all());
  ipcMain.handle("reminders:cancel", (_e, id: unknown) => useIntel().reminders.cancel(okStr(id, 64) || undefined));

  // workspaces
  ipcMain.handle("workspaces:list", () => store.getWorkspaces());
  ipcMain.handle("workspaces:save", (_e, raw: unknown) => {
    const w = (raw ?? {}) as Partial<store.Workspace>;
    const name = okStr(w.name, 40).trim();
    if (!name) return { ok: false, reason: "Give it a name." };
    const list = (v: unknown, f: (x: string) => boolean) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && f(x)).map((x) => x.slice(0, 260)).slice(0, 10) : []);
    const ws: store.Workspace = {
      id: typeof w.id === "string" && w.id ? w.id.slice(0, 64) : randomUUID(),
      name,
      apps: list(w.apps, (a) => ACTIONS.open_app.params.safeParse({ name: a }).success),
      folders: list(w.folders, (f) => f.length > 0 && !/[$`|;&<>*?"]/.test(f)),
      urls: list(w.urls, (u) => ACTIONS.open_url.params.safeParse({ url: u }).success),
      createdAt: typeof w.createdAt === "string" ? w.createdAt : new Date().toISOString(),
    };
    const others = store.getWorkspaces().filter((x) => x.id !== ws.id && x.name.toLowerCase() !== name.toLowerCase());
    store.setWorkspaces([ws, ...others]);
    return { ok: true, workspace: ws };
  });
  ipcMain.handle("workspaces:delete", (_e, id: unknown) => (store.setWorkspaces(store.getWorkspaces().filter((w) => w.id !== id)), true));
  ipcMain.handle("workspaces:running-apps", async () => (await runningApps()).map((a) => a.name));
  ipcMain.handle("workspaces:pick-folder", async () => {
    const res = await dialog.showOpenDialog({ properties: ["openDirectory"] });
    return res.canceled ? null : res.filePaths[0] ?? null;
  });

  // developer notes (plain text, local)
  ipcMain.handle("notes:list", () => store.getNotes());
  ipcMain.handle("notes:add", (_e, text: unknown) => {
    const t = okStr(text, 2000).trim();
    if (!t) return store.getNotes();
    store.setNotes([{ id: randomUUID(), text: t, at: new Date().toISOString() }, ...store.getNotes()]);
    return store.getNotes();
  });
  ipcMain.handle("notes:delete", (_e, id: unknown) => (store.setNotes(store.getNotes().filter((n) => n.id !== id)), store.getNotes()));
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
/** True when the saved sprite sheet has every animation this version knows (new versions add some). */
function sheetHasAllAnims(): boolean {
  try {
    const m = JSON.parse(fs.readFileSync(path.join(characterDir(), "manifest.json"), "utf8"));
    return Object.keys(ANIMS).every((k) => k in (m.animations ?? {}));
  } catch {
    return false;
  }
}

/** Draw and switch to a character (from the creator or a saved look). Keeps your pet's name. */
async function wearAvatar(raw: unknown): Promise<{ ok: boolean; reason?: string }> {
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
  stat("outfit_saved");
  return { ok: true };
}

async function ensureCharacter(): Promise<boolean> {
  const raw = store.getAvatar();
  // Older saves lack newer fields (e.g. hatColor): fill them in so drawing never sees undefined.
  const saved = raw ? sanitizeAvatar(raw) : null;
  const config = saved ?? STARTER_AVATAR;
  if (!saved) store.setAvatar(config);
  if (!characterReady() || !sheetHasAllAnims()) {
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
  // Windows: needed for notifications and so the taskbar groups his windows under one icon.
  if (process.platform === "win32") app.setAppUserModelId("com.desktoppet.app");
  app.whenReady().then(async () => {
    registerIpc();
    registerIntelIpc();
    // Nothing of the assistant runs at launch, unless saved reminders need their timer.
    if (store.getReminders().length) startIntel();
    const firstRun = await ensureCharacter();
    startUsage(firstRun);
    createPet();
    if (firstRun) setTimeout(() => openCustomize(), 1500); // make your own runner
    startPlay();
    setInterval(checkWorld, 20_000); // trips last 15+ minutes: checking every 20 s is plenty
    setInterval(checkPresence, 10_000);
    setInterval(() => void activityTick(), 45_000); // what you're doing (cheap: see activityTick)
    setTimeout(() => void checkUpdates(process.argv.includes("--check-update")), process.argv.includes("--check-update") ? 3000 : 60_000);
    setInterval(() => void checkUpdates(), 24 * 3_600_000);
    if (!app.isPackaged && process.platform === "darwin") app.dock?.setIcon(appIcon()); // the logo while running from source
    setInterval(() => saveMem(), 60_000); // memory: written at most once a minute, only if changed
    checkDay();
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
      void renderAvatarSkin(sanitizeAvatar(av), customSkinsDir()).then(() => broadcast("settings:changed"));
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
    setInterval(reassertPet, process.platform === "win32" ? 5_000 : 60_000); // Windows loses him more easily; each check is a few cheap calls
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
    // Developer aid: `--chat-ask="q1|q2"` opens the chat and asks each question in turn, logging answers.
    const asks = process.argv.find((a) => a.startsWith("--chat-ask="))?.slice(11).split("|").filter(Boolean);
    if (asks?.length) {
      setTimeout(openChat, 1500);
      let i = 0;
      const next = () => {
        if (intel?.assistant.busy) return void setTimeout(next, 300);
        if (i > 0) { const log = intel?.assistant.log ?? []; const m = log[log.length - 1]; console.log(`[chat] ${asks[i - 1]} -> (${m?.brain}) ${m?.text}${m?.confirm ? ` [confirm: ${m.confirm.summary}]` : ""}`); }
        if (i < asks.length) { chatAsk(asks[i++]); setTimeout(next, 500); return; }
        const shot = process.argv.find((a) => a.startsWith("--chat-shot="))?.slice(12);
        if (shot) setTimeout(() => chatWin?.webContents.capturePage().then((img) => fs.writeFileSync(shot, img.toPNG())), 800);
      };
      setTimeout(next, 3000);
    }
    // Developer aid: `--shot=path.png` saves a picture of the window that --open opened (for docs and the portfolio).
    const shot = process.argv.find((a) => a.startsWith("--shot="))?.slice(7);
    if (shot) setTimeout(() => {
      const w = BrowserWindow.getAllWindows().filter((x) => x !== pet && x.isVisible()).pop();
      void w?.webContents.capturePage().then((img) => (fs.writeFileSync(shot, img.toPNG()), console.log("[shot]", shot)));
    }, 6000);
    ({ center: () => openCenter(process.argv.find((a) => a.startsWith("--center-tab="))?.slice(13)), customize: openCustomize, settings: openSettings, teach: () => openTeach(), backpack: openBackpack, world: () => openWorld("explore"), journal: () => openWorld("journal"), direct: () => setTimeout(openDirect, 2500), talk: () => setTimeout(() => startConversation(), 2500), chat: () => setTimeout(openChat, 1500) } as Record<string, () => unknown>)[open ?? ""]?.();
  });
  app.on("before-quit", () => (quitting = true));
  app.on("will-quit", () => {
    saveMem(true);
    intel?.stopModels();
    intel?.reminders.stop();
    voice?.shutdown();
    brain.stop();
    stopForeground();
    play?.stop();
    globalShortcut.unregisterAll();
    stopWatching?.();
    stopShots?.();
  });
  app.on("window-all-closed", () => {
    if (quitting) app.quit();
  });
}
