// Wires Kile 2.0's intelligence into the app: the real action handlers (Electron shell, system
// info, reminders, memory, workspaces, developer mode), the providers, the key store, the
// executor and the chat assistant. index.ts creates one of these and passes in "hooks" for the
// pet things it owns (speech bubble, focus, the trick queue).
import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { app, safeStorage, shell } from "electron";
import * as store from "../store";
import { assertAllowedFolder, expandHome, TrickError } from "../safety";
import type { Brain } from "../brain";
import type { PocketReply } from "../../shared/pocket";
import type { Platform } from "../../shared/intel/actions";
import { addMemory, removeMemory, type MemoryItem } from "../../shared/intel/memory";
import { Assistant, type AssistState } from "./assistant";
import { Executor, type ActionResult, type Handlers } from "./executor";
import { SecretStore } from "./keys";
import { Reminders, describeReminders, type Reminder } from "./reminders";
import { describeFacts, facts, ownMemoryMB } from "./sysinfo";
import { findApp, launch, scanApps, type AppEntry } from "./apps";
import { AppleProvider } from "./providers/apple";
import { OllamaProvider } from "./providers/ollama";
import { OpenAICompatProvider } from "./providers/openai-compat";
import { AnthropicProvider } from "./providers/anthropic";
import type { Provider, ProviderId } from "./providers/types";

export interface Hooks {
  brain: Brain;
  /** A line in his speech bubble (+ animation). */
  say: (text: string, anim?: string) => void;
  /** An important bubble with buttons (reminders). */
  alert: (text: string) => void;
  notify: (title: string, body: string) => void;
  state: (s: AssistState, detail?: string) => void;
  chatUpdate: () => void;
  persona: () => string;
  shrug: () => string;
  pocket: (text: string) => PocketReply | null;
  onPocket: (r: PocketReply) => Promise<string>;
  doing: () => string;
  startFocus: (minutes: number) => void;
  /** Runs a built-in or saved trick through the normal queue; resolves when it's finished. */
  runTrick: (trick: string, files: string[], targetMB?: number) => Promise<ActionResult>;
  /** Runs a saved trick that has a "say" (command) trigger. */
  runWorkflow: (name: string) => Promise<ActionResult>;
  workflowNames: () => string[];
}

const platform = (process.platform === "win32" ? "win32" : "darwin") as Platform;
const ok = (text: string, verified = true): ActionResult => ({ ok: true, text, verified });
const fail = (text: string): ActionResult => ({ ok: false, text });

export function createIntel(h: Hooks) {
  const settings = () => store.getSettings().assistant;
  const keys = new SecretStore(path.join(app.getPath("userData"), "secrets.json"), safeStorage);

  // ---- installed apps, re-scanned at most once a minute
  let appCache: { at: number; apps: AppEntry[] } | null = null;
  const apps = () => (appCache && Date.now() - appCache.at < 60_000 ? appCache.apps : (appCache = { at: Date.now(), apps: scanApps() }).apps);
  async function openAppByName(name: string): Promise<ActionResult> {
    const m = findApp(name, apps());
    if (!m) return fail(`I couldn't find an app called “${name}” on this computer.`);
    if ("candidates" in m) return fail(`Which one? ${m.candidates.map((c) => c.name).join(", ")}.`);
    const r = await launch(m.app, { openPath: (p) => shell.openPath(p), openExternal: (u) => shell.openExternal(u) });
    if (!r.ok) return fail(`I couldn't open ${m.app.name}${r.error ? ` (${r.error})` : ""}.`);
    return r.verified ? ok(`Opened ${m.app.name}.`) : ok(`Asked ${platform === "darwin" ? "macOS" : "Windows"} to open ${m.app.name}.`, false);
  }

  async function openFolder(folder: string): Promise<ActionResult> {
    let abs: string;
    try {
      abs = assertAllowedFolder(expandHome(folder), store.getSettings().allowedFolders);
    } catch (e) {
      return fail(e instanceof TrickError ? e.message : "I can't open that folder.");
    }
    if (!fs.existsSync(abs) || !fs.statSync(abs).isDirectory()) return fail(`${folder} doesn't exist.`);
    const err = await shell.openPath(abs);
    return err ? fail(`Couldn't open ${folder}: ${err}`) : ok(`Opened ${folder}.`);
  }

  // ---- reminders (persisted, one timer)
  const reminders = new Reminders(store.getReminders, store.setReminders, (r: Reminder, missed: boolean) => {
    const text = r.kind === "timer" ? `Time's up!${r.text ? ` (${r.text})` : ""}` : `Reminder: ${r.text}`;
    h.alert(missed ? `${text} (This was due while I was closed.)` : text);
    h.notify(store.getSettings().petName, text);
  });

  // ---- memory
  const remember = (text: string, kind: MemoryItem["kind"] = "fact", source: MemoryItem["source"] = "you"): ActionResult => {
    const r = addMemory(store.getMemories(), text, kind, randomUUID(), new Date(), source);
    if (!r.ok) return fail(r.reason);
    if (!r.duplicate) store.setMemories(r.items);
    return ok(r.duplicate ? "I already remember that." : `Got it. I'll remember: “${r.item.text}”. (Command Center → Memory to see or change it.)`);
  };

  // ---- developer mode: read-only git status of the folder you picked
  const gitStatus = (): Promise<ActionResult> =>
    new Promise((resolve) => {
      const repo = settings().devRepo;
      if (!repo || !fs.existsSync(path.join(repo, ".git"))) return resolve(fail("Pick your repo in Command Center → System → Developer mode first."));
      execFile("git", ["-C", repo, "status", "--porcelain=v1", "--branch"], { timeout: 8000, windowsHide: true, maxBuffer: 512 * 1024 }, (e, out) => {
        if (e) return resolve(fail("Couldn't read git status (is git installed?)."));
        const lines = String(out).split("\n").filter(Boolean);
        const branch = /^## (\S+?)(?:\.\.\.(\S+))?(?: \[(.+)\])?$/.exec(lines[0] ?? "");
        const changes = lines.slice(1);
        const untracked = changes.filter((l) => l.startsWith("??")).length;
        resolve(ok(`${path.basename(repo)} on ${branch?.[1] ?? "?"}${branch?.[3] ? ` (${branch[3]})` : ""}: ${changes.length ? `${changes.length - untracked} changed, ${untracked} untracked` : "clean"}.`));
      });
    });

  // ---- workspaces
  async function openWorkspace(name: string): Promise<ActionResult> {
    const ws = store.getWorkspaces().find((w) => w.name.toLowerCase() === name.toLowerCase());
    if (!ws) return fail(`There's no workspace called “${name}”. Make one in Command Center → Workspaces.`);
    const done: string[] = [];
    const problems: string[] = [];
    for (const a of ws.apps.slice(0, 10)) {
      const r = await openAppByName(a);
      (r.ok ? done : problems).push(r.ok ? a : r.text);
    }
    for (const f of ws.folders.slice(0, 10)) {
      const r = await openFolder(f);
      (r.ok ? done : problems).push(r.ok ? path.basename(f) : r.text);
    }
    for (const u of ws.urls.slice(0, 10)) {
      if (!/^https:\/\//i.test(u)) continue;
      await shell.openExternal(u);
      done.push(new URL(u).hostname);
    }
    return { ok: problems.length === 0, text: `${ws.name}: opened ${done.join(", ") || "nothing"}.${problems.length ? ` ${problems.join(" ")}` : ""}`, verified: problems.length === 0 };
  }

  const handlers: Handlers = {
    system_info: async (p) => ok(describeFacts(await facts(p.topic, () => ownMemoryMB(app.getAppMetrics().map((m) => ({ pid: m.pid, workingSetKB: m.memory.workingSetSize, privateKB: m.memory.privateBytes })))))),
    open_app: async (p) => openAppByName(p.name),
    open_url: async (p) => (await shell.openExternal(p.url), ok(`Opened ${new URL(p.url).hostname}.`, false)),
    open_folder: async (p) => openFolder(p.folder),
    set_timer: async (p) => {
      const r = reminders.add({ id: randomUUID(), at: Date.now() + p.seconds * 1000, text: p.label ?? "", kind: "timer" });
      return r.ok ? ok(`Timer set for ${p.seconds >= 3600 ? `${+(p.seconds / 3600).toFixed(1)} h` : p.seconds >= 120 ? `${Math.round(p.seconds / 60)} min` : `${p.seconds} s`}.`) : fail(r.reason);
    },
    set_reminder: async (p) => {
      const at = Date.parse(p.at);
      const r = reminders.add({ id: randomUUID(), at, text: p.text, kind: "reminder" });
      return r.ok ? ok(`Okay. I'll remind you “${p.text}” ${new Date(at).toLocaleString([], { weekday: "short", hour: "numeric", minute: "2-digit" })}. I remember reminders even if you restart me.`) : fail(r.reason);
    },
    list_reminders: async () => ok(describeReminders(reminders.all())),
    cancel_reminders: async (p) => {
      const n = reminders.cancel(p.all ? undefined : p.id);
      return ok(n ? `Cancelled ${n} reminder${n > 1 ? "s" : ""}.` : "There was nothing to cancel.");
    },
    start_focus: async (p) => (h.startFocus(p.minutes), ok(`Focus mode: ${p.minutes} minutes. Go!`)),
    run_trick: async (p) => h.runTrick(p.trick, p.files, p.targetMB),
    remember: async (p) => remember(p.text, p.kind ?? "fact"),
    forget: async (p) => {
      if (p.all) {
        const n = store.getMemories().length;
        store.setMemories([]);
        return ok(n ? `Forgotten. I don't remember anything about you now (${n} memories gone).` : "There was nothing to forget.");
      }
      const before = store.getMemories();
      store.setMemories(removeMemory(before, p.id!));
      return ok(before.length !== store.getMemories().length ? "Forgotten." : "That memory was already gone.");
    },
    open_workspace: async (p) => openWorkspace(p.name),
    run_workflow: async (p) => h.runWorkflow(p.name),
    git_status: async () => gitStatus(),
  };

  const executor = new Executor({
    platform,
    allowed: (p) => {
      const s = settings();
      if (p === "none") return true;
      if (p === "dev") return s.devMode && !!s.devRepo;
      if (p === "apps" || p === "files" || p === "memory") return s.allow[p];
      return false;
    },
    handlers,
    onAudit: (e) => store.addActionLog(e),
  });

  // ---- providers (created once; they read Settings on every call)
  const s = () => settings();
  const providers: Record<ProviderId, Provider> = {
    apple: new AppleProvider(h.brain),
    ollama: new OllamaProvider(() => s().ollama.url, () => s().ollama.model),
    lmstudio: new OpenAICompatProvider("lmstudio", "LM Studio (on this computer)", () => s().lmstudio.url, () => s().lmstudio.model, async () => null),
    anthropic: new AnthropicProvider(() => keys.get("anthropic"), () => s().anthropic.model),
    openai: new OpenAICompatProvider("openai", "OpenAI (your key)", () => "https://api.openai.com/v1", () => s().openai.model, () => keys.get("openai")),
  };

  const assistant = new Assistant({
    platform,
    executor,
    settings,
    provider: (id) => providers[id] ?? null,
    routeContext: () => ({ workflows: h.workflowNames(), workspaces: store.getWorkspaces().map((w) => w.name), devMode: settings().devMode && !!settings().devRepo }),
    pocket: h.pocket,
    onPocket: h.onPocket,
    shrug: h.shrug,
    persona: h.persona,
    memories: store.getMemories,
    doing: h.doing,
    readText: async (f) => {
      const st = await fs.promises.stat(f);
      if (!st.isFile() || st.size > 512 * 1024) return null;
      return fs.promises.readFile(f, "utf8");
    },
    onState: h.state,
    onUpdate: h.chatUpdate,
    say: h.say,
  });

  return {
    assistant,
    executor,
    reminders,
    keys,
    providers,
    remember,
    handlers,
    appExists: (name: string) => {
      const m = findApp(name, apps());
      return !!m && "app" in m;
    },
    /** Free model resources now (Assistant switched off, or quitting). */
    stopModels() {
      assistant.stop();
      for (const p of Object.values(providers)) p.stop?.();
    },
  };
}

export type Intel = ReturnType<typeof createIntel>;
