// Kile 2.0: push-to-talk protocol, memory rules, persistent reminders, and migration of a
// complete 0.14.2 save.
import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Voice, WINDOWS_DICTATION } from "../src/main/intel/voice";
import { Reminders, describeReminders, type Reminder } from "../src/main/intel/reminders";
import { addMemory, editMemory, importMemories, looksSecret, relevantMemories, type MemoryItem } from "../src/shared/intel/memory";
import { mergeSettings } from "../src/main/settings-sanitize";
import { TrickSchema } from "../src/shared/trick";
import { DEFAULT_ASSISTANT } from "../src/shared/intel/settings";

function fakeSpawn() {
  const calls: { cmd: string; args: string[]; stdin: string[]; proc: EventEmitter & { stdout: PassThrough; stdin: PassThrough; kill: () => void; killed: boolean } }[] = [];
  const spawnFn = ((cmd: string, args: string[]) => {
    const ee = new EventEmitter();
    const proc = Object.assign(ee, { stdout: new PassThrough(), stdin: new PassThrough(), killed: false, kill() { proc.killed = true; ee.emit("exit"); } });
    const entry = { cmd, args, stdin: [] as string[], proc };
    proc.stdin.on("data", (b: Buffer) => entry.stdin.push(b.toString().trim()));
    calls.push(entry);
    return proc;
  }) as never;
  return { calls, spawnFn };
}
const tick = () => new Promise((r) => setTimeout(r, 5));

describe("push-to-talk", () => {
  const helper = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "kile-voice-")), "listen-helper");
  fs.writeFileSync(helper, "");
  const make = (platform: NodeJS.Platform = "darwin", h: string | null = helper) => {
    const ev: string[] = [];
    const { calls, spawnFn } = fakeSpawn();
    const v = new Voice({ platform, helper: h, spawnFn, onState: (s) => ev.push(`state:${s}`), onPartial: (t) => ev.push(`partial:${t}`), onFinal: (t) => ev.push(`final:${t}`), onError: (m) => ev.push(`error:${m}`) });
    return { v, ev, calls };
  };

  it("does nothing while voice is off (no helper, no mic)", () => {
    const { v, ev, calls } = make();
    v.toggle();
    expect(calls).toHaveLength(0);
    expect(ev[0]).toMatch(/Voice is off/);
    expect(v.state()).toBe("off");
  });
  it("starts the helper on first press, streams partials, delivers the final text", async () => {
    const { v, ev, calls } = make();
    v.enabled = true;
    v.toggle();
    expect(calls).toHaveLength(1);
    expect(calls[0].cmd).toBe(helper);
    const out = calls[0].proc.stdout;
    out.write('{"ready":true,"available":true}\n{"state":"listening"}\n{"partial":"open calc"}\n');
    await tick();
    expect(v.state()).toBe("listening");
    expect(calls[0].stdin).toContain('{"cmd":"start"}');
    v.toggle(); // press again: stop
    await tick();
    expect(calls[0].stdin).toContain('{"cmd":"stop"}');
    out.write('{"state":"idle"}\n{"final":"open calculator"}\n');
    await tick();
    expect(ev).toEqual(["state:listening", "partial:open calc", "state:idle", "state:idle", "final:open calculator"]);
  });
  it("reports permission problems and unavailable speech plainly", async () => {
    const { v, ev, calls } = make();
    v.enabled = true;
    v.toggle();
    calls[0].proc.stdout.write('{"error":"denied","detail":"Allow Microphone in System Settings."}\n');
    await tick();
    expect(ev.at(-1)).toBe("error:Allow Microphone in System Settings.");
    const u = make();
    u.v.enabled = true;
    u.v.toggle();
    u.calls[0].proc.stdout.write('{"ready":true,"available":false,"reason":"on-device speech isn\'t available for this language"}\n');
    await tick();
    expect(u.v.state()).toBe("unavailable");
  });
  it("a missing helper means unavailable, never a crash", () => {
    const { v, calls } = make("darwin", "/nope/listen-helper");
    v.enabled = true;
    v.toggle();
    expect(calls).toHaveLength(0);
    expect(v.state()).toBe("unavailable");
  });
  it("switching voice off closes the mic and the helper", async () => {
    const { v, calls } = make();
    v.enabled = true;
    v.toggle();
    calls[0].proc.stdout.write('{"state":"listening"}\n');
    await tick();
    v.shutdown();
    expect(calls[0].stdin).toContain('{"cmd":"cancel"}');
    expect(calls[0].proc.killed).toBe(true);
    expect(v.state()).toBe("idle");
  });
  it("Windows uses one fixed offline dictation script with no user input in it", () => {
    const { v, calls } = make("win32", null);
    v.enabled = true;
    v.toggle();
    expect(calls[0].cmd).toBe("powershell.exe");
    expect(calls[0].args).toContain(WINDOWS_DICTATION);
    expect(WINDOWS_DICTATION).toMatch(/DictationGrammar/);
    expect(WINDOWS_DICTATION).not.toMatch(/Invoke-Expression|iex|Start-Process|Out-File|Save/i);
  });
});

describe("memory", () => {
  const now = new Date("2026-12-12T12:00:00Z");
  it("keeps what you asked, refuses secrets", () => {
    let items: MemoryItem[] = [];
    const r = addMemory(items, "I like lo-fi while I study", "preference", "1", now);
    expect(r.ok).toBe(true);
    if (r.ok) items = r.items;
    for (const secret of ["my password is hunter2", "card 4111 1111 1111 1111", "my api key is sk-abcdefghijklmnopqrstuvwx", "SSN 123-45-6789"]) {
      expect(looksSecret(secret)).not.toBeNull();
      expect(addMemory(items, secret, "fact", "x", now).ok).toBe(false);
    }
    expect(addMemory(items, "i like LO-FI while i study", "preference", "2", now)).toMatchObject({ ok: true, duplicate: true });
    expect(editMemory(items, "1", "my pin is 1234").ok).toBe(false);
  });
  it("only relevant memories go into a prompt", () => {
    const items: MemoryItem[] = [
      { id: "1", text: "I like lo-fi while I study", kind: "preference", createdAt: "", updatedAt: "", source: "you" },
      { id: "2", text: "My dog is called Biscuit", kind: "fact", createdAt: "", updatedAt: "", source: "you" },
    ];
    expect(relevantMemories(items, "what should my dog Biscuit eat?").map((m) => m.id)).toContain("2");
    expect(relevantMemories(items, "what's the capital of France?").map((m) => m.id)).not.toContain("2");
  });
  it("imports are validated like anything you type", () => {
    const r = importMemories([], { memories: [{ text: "I study in the morning", kind: "preference" }, { text: "password: hunter2" }, { text: 42 }, { kind: "evil", text: "ok note" }] }, () => Math.random().toString(36));
    expect(r.added).toBe(2);
    expect(r.skipped).toBe(2);
    expect(r.items.map((m) => m.kind).sort()).toEqual(["note", "preference"]);
  });
});

describe("persistent reminders", () => {
  afterEach(() => vi.useRealTimers());
  it("fire once, survive a restart, and deliver missed ones on launch", () => {
    vi.useFakeTimers();
    let t = Date.parse("2026-12-12T12:00:00Z");
    vi.setSystemTime(t);
    let saved: Reminder[] = [];
    const fired: string[] = [];
    const a = new Reminders(() => saved, (r) => (saved = r), (r, missed) => fired.push(`${r.text}${missed ? " (missed)" : ""}`), () => t);
    a.start();
    expect(a.add({ id: "1", at: t + 60_000, text: "stretch", kind: "reminder" }).ok).toBe(true);
    expect(a.add({ id: "2", at: t + 3_600_000, text: "water", kind: "reminder" }).ok).toBe(true);
    expect(a.add({ id: "3", at: t - 1, text: "past", kind: "reminder" }).ok).toBe(false);
    t += 61_000;
    vi.advanceTimersByTime(61_000);
    expect(fired).toEqual(["stretch"]);
    expect(saved.map((r) => r.id)).toEqual(["2"]);
    a.stop();
    // "Quit" and come back two hours later
    t += 2 * 3_600_000;
    const b = new Reminders(() => saved, (r) => (saved = r), (r, missed) => fired.push(`${r.text}${missed ? " (missed)" : ""}`), () => t);
    b.start();
    expect(fired).toEqual(["stretch", "water (missed)"]);
    expect(saved).toEqual([]);
    expect(describeReminders([])).toMatch(/No reminders/);
  });
});

describe("migrating a 0.14.2 save", () => {
  // A complete settings block as 0.14.2 writes it (no assistant field), plus its tricks.
  const saved014 = {
    settings: {
      petName: "Kile", skin: "my-character", personality: "hype", allowedFolders: ["/Users/x/Downloads", "/Users/x/Pictures"], position: { x: 1200, y: 640 },
      scale: 1.25, opacity: 0.9, walking: true, walkSpeed: 3, sleepAfterMin: 5, speech: "less", powerSaver: "auto", reduceMotion: false, snapToBottom: true,
      quietHours: { enabled: true, from: 22, to: 7 }, pausedUntil: 0, watchDownloads: true, watchDesktop: false, ignoredSuggestions: ["heic"], lastTargetMB: 8,
      notifyLongTasks: true, outfitOfDay: true, focusMinutes: 30, breakMinutes: 5, launchAtLogin: true, hideDockIcon: false, showTray: true,
      watchActivity: false, checkUpdates: true, usageStats: true, hat: "sprout",
    },
    tricks: [
      { id: "a", name: "TikTok", trigger: { type: "drop", fileTypes: ["png", "jpg"] }, steps: [{ action: "resize", width: 1080, height: 1080, fit: "cover" }, { action: "convert", to: "jpg" }], runs: 12, lastRun: "2026-12-01T10:00:00.000Z" },
      { id: "b", name: "Shot", trigger: { type: "screenshot" }, steps: [{ action: "clipboard" }], runs: 3, disabled: true },
    ],
  };
  const defaults = { ...saved014.settings, petName: "Buddy", personality: "sarcastic", watchActivity: true, usageStats: null, hat: null, assistant: DEFAULT_ASSISTANT } as never;

  it("keeps every existing setting exactly and adds assistant defaults that match old behaviour", () => {
    const merged = mergeSettings(defaults, saved014.settings) as unknown as Record<string, unknown> & { assistant: typeof DEFAULT_ASSISTANT };
    for (const [k, v] of Object.entries(saved014.settings)) expect(merged[k]).toEqual(v);
    // They had "Comment on what I'm doing" off: awareness becomes 0, nothing new switched on.
    expect(merged.assistant).toEqual({ ...DEFAULT_ASSISTANT, awareness: 0 });
    expect(merged.assistant.voice.enabled).toBe(false);
    expect(merged.assistant.cloudConsentAt).toBeNull();
  });
  it("keeps every saved trick valid, with its run counts and on/off state", () => {
    for (const t of saved014.tricks) {
      const { id, runs, lastRun, disabled, ...trick } = t as typeof t & { disabled?: boolean; lastRun?: string };
      expect(TrickSchema.parse(trick)).toEqual(trick);
      expect({ id, runs, lastRun, disabled }).toEqual({ id: t.id, runs: t.runs, lastRun: (t as { lastRun?: string }).lastRun, disabled: (t as { disabled?: boolean }).disabled });
    }
  });
  it("tolerates a damaged or empty save", () => {
    expect(mergeSettings(defaults, null)).toMatchObject({ petName: "Buddy", assistant: DEFAULT_ASSISTANT });
    expect((mergeSettings(defaults, { assistant: "garbage" }) as unknown as { assistant: unknown }).assistant).toEqual(DEFAULT_ASSISTANT);
  });
});
