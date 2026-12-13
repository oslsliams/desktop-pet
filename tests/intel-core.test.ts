// Kile 2.0, milestone 1: router, action registry, executor (permissions, confirmations),
// secure keys, settings migration, system info parsing.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { ACTIONS, canonical, modelTools, needsConfirmation, toolSchema } from "../src/shared/intel/actions";
import { nextAt, parseClock, route, type RouteContext } from "../src/shared/intel/router";
import { Executor, type Handlers } from "../src/main/intel/executor";
import { SecretStore, plausibleKey, redact, type SafeStorageLike } from "../src/main/intel/keys";
import { applyAssistantPatch, DEFAULT_ASSISTANT, migrateAssistant } from "../src/shared/intel/settings";
import { describeFacts, parseFootprint, parsePmset, parseVmStat, parseWinBattery } from "../src/main/intel/sysinfo";
import { findApp, parseLsappinfo, type AppEntry } from "../src/main/intel/apps";

const ctx = (over: Partial<RouteContext> = {}): RouteContext => ({ now: new Date(2026, 11, 12, 14, 0), attachments: [], workflows: ["Study time"], workspaces: ["Homework"], devMode: false, ...over });
const r = (t: string, over: Partial<RouteContext> = {}) => route(t, ctx(over));

describe("command router (tier 1, no model)", () => {
  it("answers system questions with real system info", () => {
    expect(r("how much battery do I have?")).toEqual({ kind: "action", action: "system_info", params: { topic: "battery" } });
    expect(r("Hey Kile, what's my battery at")).toMatchObject({ params: { topic: "battery" } });
    expect(r("how much disk space is left")).toMatchObject({ params: { topic: "disk" } });
    expect(r("what's my cpu")).toMatchObject({ params: { topic: "cpu" } });
    expect(r("show system info")).toMatchObject({ params: { topic: "all" } });
    expect(r("I hate my battery")).toBeNull(); // not a question
  });
  it("opens apps, folders, links, workspaces and say-tricks", () => {
    expect(r("open Calculator")).toEqual({ kind: "action", action: "open_app", params: { name: "Calculator" } });
    expect(r("please launch VS Code")).toMatchObject({ action: "open_app", params: { name: "VS Code" } });
    expect(r("open my downloads folder")).toMatchObject({ action: "open_folder", params: { folder: "~/Downloads" } });
    expect(r("open https://example.com/x")).toMatchObject({ action: "open_url", params: { url: "https://example.com/x" } });
    expect(r("open homework workspace")).toMatchObject({ action: "open_workspace", params: { name: "Homework" } });
    expect(r("start study time")).toMatchObject({ action: "run_workflow", params: { name: "Study time" } });
    expect(r("study time")).toMatchObject({ action: "run_workflow", params: { name: "Study time" } });
    expect(r("Study time!")).toMatchObject({ action: "run_workflow" });
    expect(r("open your journal")).toBeNull(); // Kile's own window: the pocket brain has it
    expect(r("open the door")).toBeNull();
    expect(r("run around")).toBeNull(); // "run" only starts tricks
    expect(r("start Spotify")).toMatchObject({ action: "open_app", params: { name: "Spotify" } });
  });
  it("sets reminders at a clock time", () => {
    const out = r("remind me at 5pm to call Sam");
    expect(out).toMatchObject({ action: "set_reminder", params: { text: "call Sam".toLowerCase() } });
    expect(new Date((out as unknown as { params: { at: string } }).params.at).getHours()).toBe(17);
    const t = r("remind me to stretch tomorrow at 9am") as unknown as { params: { at: string } };
    expect(new Date(t.params.at).getDate()).toBe(13);
    expect(parseClock("5:30 pm")).toEqual({ h: 17, m: 30 });
    expect(parseClock("13pm")).toBeNull();
    // "at 3" said at 2pm means 3pm today, not 3am tomorrow
    expect(nextAt(new Date(2026, 11, 12, 14, 0), { h: 3, m: 0 }, false, false).getHours()).toBe(15);
  });
  it("lists and cancels reminders, remembers, recalls, focuses", () => {
    expect(r("what are my reminders")).toMatchObject({ action: "list_reminders" });
    expect(r("cancel all my timers")).toMatchObject({ action: "cancel_reminders", params: { all: true } });
    expect(r("remember that I like lo-fi while I study")).toMatchObject({ action: "remember", params: { text: "I like lo-fi while I study", kind: "preference" } });
    expect(r("what do you remember about me")).toEqual({ kind: "memories" });
    expect(r("forget everything")).toMatchObject({ action: "forget", params: { all: true } });
    expect(r("focus for 25 minutes")).toMatchObject({ action: "start_focus", params: { minutes: 25 } });
  });
  it("file tools in chat only act on attached files", () => {
    const files = ["/Users/x/Desktop/big.mov"];
    expect(r("compress this", { attachments: files })).toMatchObject({ action: "run_trick", params: { trick: "compress-email", files } });
    expect(r("shrink it to 8 mb", { attachments: files })).toMatchObject({ params: { trick: "compress-custom", targetMB: 8 } });
    expect(r("convert these to pdf", { attachments: files })).toMatchObject({ params: { trick: "convert-pdf" } });
    expect(r("compress this")).toBeNull(); // nothing attached
  });
  it("leaves dev commands off unless developer mode is on", () => {
    expect(r("git status")).toBeNull();
    expect(r("git status", { devMode: true })).toMatchObject({ action: "git_status" });
  });
});

describe("action registry", () => {
  it("every action has a schema, OS list, risk class and description", () => {
    for (const a of Object.values(ACTIONS)) {
      expect(["A", "B", "C", "D"]).toContain(a.risk);
      expect(typeof a.describe).toBe("function");
      if (a.risk !== "D") expect(a.os.length).toBeGreaterThan(0);
    }
  });
  it("never offers class-D actions to a model", () => {
    const tools = modelTools("darwin", () => true);
    expect(tools).not.toContain("delete_files");
    expect(tools).not.toContain("run_shell");
    expect(tools).not.toContain("forget"); // destructive memory ops only from your own words/buttons
    expect(modelTools("darwin", (p) => p !== "files")).not.toContain("run_trick");
  });
  it("produces JSON Schema tool definitions", () => {
    const t = toolSchema("open_app");
    expect(t.name).toBe("open_app");
    expect((t.parameters as { properties: Record<string, unknown> }).properties.name).toBeTruthy();
  });
  it("confirmation policy: C always, B when a model proposed it", () => {
    expect(needsConfirmation("A", "model")).toBe(false);
    expect(needsConfirmation("B", "user")).toBe(false);
    expect(needsConfirmation("B", "model")).toBe(true);
    expect(needsConfirmation("C", "user")).toBe(true);
    expect(needsConfirmation("C", "button")).toBe(false);
  });
  it("app names and links are validated", () => {
    expect(ACTIONS.open_app.params.safeParse({ name: "Calculator" }).success).toBe(true);
    for (const bad of ["/bin/sh", "-a evil", "calc; rm -rf ~", "$(whoami)", "a|b"]) expect(ACTIONS.open_app.params.safeParse({ name: bad }).success).toBe(false);
    expect(ACTIONS.open_url.params.safeParse({ url: "https://ok.example" }).success).toBe(true);
    for (const bad of ["file:///etc/passwd", "javascript:alert(1)", "http://plain.example", "https://user:pw@x.example"]) expect(ACTIONS.open_url.params.safeParse({ url: bad }).success).toBe(false);
  });
  it("canonical JSON ignores key order", () => {
    expect(canonical({ b: 1, a: [2, { d: 1, c: 2 }] })).toBe(canonical({ a: [2, { c: 2, d: 1 }], b: 1 }));
  });
});

function makeExec(over: Partial<ConstructorParameters<typeof Executor>[0]> = {}) {
  const ran: string[] = [];
  const handlers: Handlers = {
    system_info: async (p) => (ran.push(`info:${p.topic}`), { ok: true, text: "Battery is at 50%." }),
    open_app: async (p) => (ran.push(`open:${p.name}`), { ok: true, text: `Opened ${p.name}.`, verified: true }),
    run_trick: async (p) => (ran.push(`trick:${p.trick}:${p.files.join(",")}`), { ok: true, text: "Done." }),
    remember: async (p) => (ran.push(`remember:${p.text}`), { ok: true, text: "Noted." }),
    set_timer: async () => new Promise(() => {}), // never finishes
  };
  let t = 1_000_000;
  const exec = new Executor({ platform: "darwin", allowed: () => true, handlers, now: () => t, ...over });
  return { exec, ran, tick: (ms: number) => (t += ms) };
}

describe("executor", () => {
  it("runs read-only actions straight away", async () => {
    const { exec, ran } = makeExec();
    const out = await exec.propose("system_info", { topic: "battery" }, "model");
    expect(out.status).toBe("done");
    expect(ran).toEqual(["info:battery"]);
  });
  it("asks before a model-proposed app launch and runs it once on yes", async () => {
    const { exec, ran } = makeExec();
    const out = await exec.propose("open_app", { name: "Calculator" }, "model");
    expect(out.status).toBe("confirm");
    expect(ran).toEqual([]);
    const token = (out as { token: string }).token;
    expect((await exec.confirm(token)).status).toBe("done");
    expect(ran).toEqual(["open:Calculator"]);
    // replaying the same yes does nothing
    expect((await exec.confirm(token)).status).toBe("refused");
    expect(ran).toEqual(["open:Calculator"]);
  });
  it("runs an app launch you typed yourself without asking", async () => {
    const { exec, ran } = makeExec();
    expect((await exec.propose("open_app", { name: "Notes" }, "user")).status).toBe("done");
    expect(ran).toEqual(["open:Notes"]);
  });
  it("binds a yes to the exact parameters (no swapping files after approval)", async () => {
    const { exec, ran } = makeExec();
    const out = (await exec.propose("run_trick", { trick: "compress-email", files: ["/a.mov"] }, "user")) as { token: string };
    const swapped = await exec.confirm(out.token, { trick: "compress-email", files: ["/etc/passwd"] });
    expect(swapped.status).toBe("refused");
    expect(ran).toEqual([]);
    // and the token is spent: even the right params can't reuse it
    expect((await exec.confirm(out.token, { trick: "compress-email", files: ["/a.mov"] })).status).toBe("refused");
  });
  it("accepts the matching parameters in any key order", async () => {
    const { exec, ran } = makeExec();
    const out = (await exec.propose("run_trick", { trick: "x", files: ["/a.png"], targetMB: 5 }, "user")) as { token: string };
    expect((await exec.confirm(out.token, { targetMB: 5, files: ["/a.png"], trick: "x" })).status).toBe("done");
    expect(ran).toEqual(["trick:x:/a.png"]);
  });
  it("lets a yes expire", async () => {
    const { exec, ran, tick } = makeExec();
    const out = (await exec.propose("remember", { text: "I like tea" }, "model")) as { token: string };
    tick(10 * 60_000);
    expect((await exec.confirm(out.token)).status).toBe("refused");
    expect(ran).toEqual([]);
  });
  it("refuses forged tokens, unknown actions, class D, and button-only actions from models", async () => {
    const { exec, ran } = makeExec();
    expect((await exec.confirm("deadbeef")).status).toBe("refused");
    expect((await exec.propose("format_disk", {}, "model")).status).toBe("invalid");
    expect((await exec.propose("delete_files", { files: ["/x"] }, "user")).status).toBe("refused");
    expect((await exec.propose("run_shell", { cmd: "rm -rf ~" }, "model")).status).toBe("refused");
    expect((await exec.propose("forget", { all: true }, "model")).status).toBe("refused");
    expect(ran).toEqual([]);
  });
  it("validates parameters before anything runs", async () => {
    const { exec, ran } = makeExec();
    const out = await exec.propose("open_app", { name: "calc; rm -rf ~" }, "user");
    expect(out.status).toBe("invalid");
    expect(await exec.propose("system_info", { topic: "battery", extra: 1 }, "user")).toMatchObject({ status: "invalid" });
    expect(ran).toEqual([]);
  });
  it("respects Settings permissions, also at confirmation time", async () => {
    let filesOn = true;
    const { exec, ran } = makeExec({ allowed: (p) => p !== "files" || filesOn });
    const out = (await exec.propose("run_trick", { trick: "x", files: ["/a"] }, "user")) as { token: string };
    filesOn = false;
    expect((await exec.confirm(out.token)).status).toBe("refused");
    expect((await exec.propose("run_trick", { trick: "x", files: ["/a"] }, "user")).status).toBe("refused");
    expect(ran).toEqual([]);
  });
  it("refuses actions this OS doesn't support", async () => {
    const { exec } = makeExec({ platform: "linux" as never });
    expect((await exec.propose("open_app", { name: "Calculator" }, "user")).status).toBe("refused");
  });
  it("stops runaway model tool loops", async () => {
    const { exec } = makeExec({ modelRatePerMin: 3 });
    for (let i = 0; i < 3; i++) expect((await exec.propose("system_info", { topic: "cpu" }, "model")).status).toBe("done");
    expect((await exec.propose("system_info", { topic: "cpu" }, "model")).status).toBe("refused");
  });
  it("times out a stuck action", async () => {
    vi.useFakeTimers();
    try {
      const { exec } = makeExec();
      const p = exec.propose("set_timer", { seconds: 5 }, "user");
      await vi.advanceTimersByTimeAsync(5000);
      expect((await p).status).toBe("error");
    } finally {
      vi.useRealTimers();
    }
  });
  it("keeps an audit trail without contents", async () => {
    const { exec } = makeExec();
    await exec.propose("system_info", { topic: "battery" }, "user");
    await exec.propose("delete_files", {}, "model");
    expect(exec.history().map((h) => h.status)).toEqual(["refused", "done"]);
  });
});

function fakeSafe(available = true): SafeStorageLike & { calls: number } {
  return {
    calls: 0,
    async isAsyncEncryptionAvailable() {
      return available;
    },
    async encryptStringAsync(s: string) {
      this.calls++;
      return Buffer.from(`ENC(${Buffer.from(s).reverse().toString("hex")})`);
    },
    async decryptStringAsync(b: Buffer) {
      const hex = /^ENC\(([0-9a-f]*)\)$/.exec(b.toString())?.[1] ?? "";
      return { result: Buffer.from(hex, "hex").reverse().toString(), shouldReEncrypt: false };
    },
  };
}

describe("secure key store", () => {
  const key = "sk-ant-api03-" + "x".repeat(40);
  it("stores keys encrypted, never in plain text, and only reports whether one is set", async () => {
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "kile-keys-")), "secrets.json");
    const s = new SecretStore(file, fakeSafe());
    expect(await s.set("anthropic", key)).toEqual({ ok: true });
    expect(fs.readFileSync(file, "utf8")).not.toContain(key);
    expect(s.status()).toEqual({ anthropic: true, openai: false });
    expect(await s.get("anthropic")).toBe(key);
    s.remove("anthropic");
    expect(await s.get("anthropic")).toBeNull();
  });
  it("refuses to store a key when the OS can't encrypt", async () => {
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "kile-keys-")), "secrets.json");
    const s = new SecretStore(file, fakeSafe(false));
    expect((await s.set("anthropic", key)).ok).toBe(false);
    expect(fs.existsSync(file)).toBe(false);
  });
  it("rejects junk and unknown providers", async () => {
    const s = new SecretStore(path.join(os.tmpdir(), "kile-never.json"), fakeSafe());
    expect(plausibleKey("anthropic", "hello")).toBe(false);
    expect((await s.set("evil", key)).ok).toBe(false);
    expect((await s.set("openai", "sk-has spaces in it which is wrong")).ok).toBe(false);
  });
  it("redacts keys from text that could be logged", () => {
    expect(redact(`failed with ${key}`)).not.toContain("x".repeat(20));
    expect(redact("x-api-key: abc123")).toBe("x-api-key: [hidden]");
  });
});

describe("assistant settings", () => {
  it("defaults keep 0.14 behaviour and migrate the old activity switch", () => {
    expect(migrateAssistant(undefined)).toEqual(DEFAULT_ASSISTANT);
    expect(migrateAssistant(undefined, false).awareness).toBe(0);
    expect(migrateAssistant({ brain: "skynet", awareness: 9, allow: { apps: "yes" } }).brain).toBe("apple");
  });
  it("never keeps a cloud brain without a recorded yes", () => {
    expect(migrateAssistant({ brain: "anthropic" }).brain).toBe("apple");
    const cur = migrateAssistant(undefined);
    expect(applyAssistantPatch(cur, { brain: "openai" }).brain).toBe("apple");
    const yes = applyAssistantPatch(cur, { brain: "anthropic", cloudConsent: true }, new Date("2026-12-12T10:00:00Z"));
    expect(yes.brain).toBe("anthropic");
    expect(yes.cloudConsentAt).toBe("2026-12-12T10:00:00.000Z");
    // switching away and back needs a fresh yes
    const back = applyAssistantPatch(applyAssistantPatch(yes, { brain: "apple" }), { brain: "anthropic" });
    expect(back.brain).toBe("apple");
  });
  it("keeps local servers on this computer and the dev repo out of the renderer's reach", () => {
    const cur = migrateAssistant(undefined);
    expect(applyAssistantPatch(cur, { ollama: { url: "http://evil.example:11434" } }).ollama.url).toBe(cur.ollama.url);
    expect(applyAssistantPatch(cur, { ollama: { url: "http://127.0.0.1:9999/" } }).ollama.url).toBe("http://127.0.0.1:9999");
    expect(applyAssistantPatch(cur, { devRepo: "/" }).devRepo).toBeNull();
    expect(applyAssistantPatch(cur, { voice: { hotkey: "A" } }).voice.hotkey).toBe(cur.voice.hotkey);
  });
});

describe("system info", () => {
  it("reads macOS pmset output", () => {
    const out = "Now drawing from 'AC Power'\n -InternalBattery-0 (id=22347875)\t94%; charging; 0:41 remaining present: true";
    expect(parsePmset(out)).toEqual({ percent: 94, charging: true, plugged: true, minutesLeft: 41 });
    expect(parsePmset("Now drawing from 'Battery Power'\n -InternalBattery-0 (id=1)\t57%; discharging; 3:12 remaining present: true")).toEqual({ percent: 57, charging: false, plugged: false, minutesLeft: 192 });
    expect(parsePmset("Now drawing from 'AC Power'\n -InternalBattery-0 (id=1)\t100%; charged; 0:00 remaining present: true")?.plugged).toBe(true);
  });
  it("reads the Windows battery query", () => {
    expect(parseWinBattery('{"EstimatedChargeRemaining":63,"BatteryStatus":1,"EstimatedRunTime":140}')).toEqual({ percent: 63, charging: false, plugged: false, minutesLeft: 140 });
    expect(parseWinBattery('{"EstimatedChargeRemaining":80,"BatteryStatus":6,"EstimatedRunTime":71582788}')).toMatchObject({ charging: true, minutesLeft: null });
    expect(parseWinBattery("")).toBeNull();
  });
  it("describes facts from real numbers only", () => {
    expect(describeFacts({ battery: { percent: 50, charging: false, plugged: false, minutesLeft: 90 } })).toBe("Battery is at 50%, on battery. About 1 h 30 min left.");
    expect(describeFacts({ battery: null })).toContain("No battery");
    expect(describeFacts({ battery: { percent: 99, charging: false, plugged: true, minutesLeft: 16 } })).toBe("Battery is at 99%, plugged in.");
    expect(describeFacts({ battery: { percent: 40, charging: true, plugged: true, minutesLeft: 16 } })).toBe("Battery is at 40% and charging. About 16 min until full.");
    expect(describeFacts({ memory: { totalGB: 17.2, usedGB: 10.7, usedPercent: 62, kileMB: 380 } })).toBe("Memory: 10.7 GB of 17.2 GB used by apps and the system (62%), 380 MB of it by me.");
  });
  it("counts memory like Activity Monitor: file cache is not 'used'", () => {
    const vm = [
      "Mach Virtual Memory Statistics: (page size of 16384 bytes)",
      "Pages free:                                    18005.",
      "Pages inactive:                               391801.",
      "Pages wired down:                             135587.",
      "Pages purgeable:                               20259.",
      "File-backed pages:                            313014.",
      "Anonymous pages:                              475581.",
      "Pages occupied by compressor:                  64195.",
    ].join("\n");
    expect(parseVmStat(vm)).toBe((475581 - 20259 + 135587 + 64195) * 16384);
    expect(parseVmStat("garbage")).toBeNull();
    expect(parseFootprint("Desktop Pet [19178]: 64-bit    Footprint: 137 MB (16384 bytes per page)")).toBe(137);
    expect(parseFootprint("windows-helper [19185]: 64-bit    Footprint: 5120 KB (16384 bytes per page)")).toBe(5);
    expect(parseFootprint("nope")).toBeNull();
  });
});

describe("apps", () => {
  const apps: AppEntry[] = ["Calculator", "Notes", "Google Chrome", "Visual Studio Code", "System Settings", "Spotify", "Numbers Creator Studio", "Pages Creator Studio"].map((n) => ({ name: n, target: `/Applications/${n}.app`, kind: "bundle" }));
  it("finds installed apps by name, alias or a unique prefix", () => {
    expect(findApp("calculator", apps)).toMatchObject({ app: { name: "Calculator" } });
    expect(findApp("calc", apps)).toMatchObject({ app: { name: "Calculator" } });
    expect(findApp("chrome", apps)).toMatchObject({ app: { name: "Google Chrome" } });
    expect(findApp("vs code", apps)).toMatchObject({ app: { name: "Visual Studio Code" } });
    expect(findApp("settings", apps)).toMatchObject({ app: { name: "System Settings" } });
    expect(findApp("numbers", apps)).toMatchObject({ app: { name: "Numbers Creator Studio" } });
    expect(findApp("creator studio", apps)).toMatchObject({ candidates: [{}, {}] });
    expect(findApp("photoshop", apps)).toBeNull();
  });
  it("reads open apps from lsappinfo", () => {
    const out = ` 1) "loginwindow" ASN:0x0-0x3003:\n    bundle path="/System/Library/CoreServices/loginwindow.app"\n    pid = 403 type="UIElement"\n 7) "Notes" ASN:0x0-0x1:\n    bundle path="/System/Applications/Notes.app"\n    pid = 9 type="Foreground"\n 8) "Desktop Pet" ASN:0x0-0x2:\n    bundle path="/Applications/Desktop Pet.app"\n    pid = 10 type="Foreground"`;
    expect(parseLsappinfo(out)).toEqual([{ name: "Notes", target: "/System/Applications/Notes.app", kind: "bundle" }]);
  });
});
