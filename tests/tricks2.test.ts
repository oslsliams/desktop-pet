// Tricks 2.0: same schema and engine, new triggers/steps/conditions/variables, dry run, schedule,
// untrusted imports, and the 0.14 tricks still working unchanged.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { TrickSchema, describeTrigger, isFileStep, trickMatches, type Trick } from "../src/shared/trick";
import { parseSentence } from "../src/shared/parse";
import { dryRun, fillVars, passes, scheduleDue, withVars } from "../src/shared/intel/workflow";
import { runTrick } from "../src/main/tricks/runner";

const ok = (t: unknown) => TrickSchema.safeParse(t).success;

describe("schema", () => {
  it("every 0.14 trick shape is still valid", () => {
    const old: Trick[] = [
      { name: "TikTok resize", trigger: { type: "drop", fileTypes: ["png", "jpg", "heic"] }, steps: [{ action: "resize", width: 1080, height: 1080, fit: "cover" }, { action: "convert", to: "jpg" }, { action: "move", folder: "~/Videos/TikTok" }] },
      { name: "Shot", trigger: { type: "screenshot" }, steps: [{ action: "clipboard" }] },
      { name: "Zip", trigger: { type: "hotkey", keys: "CommandOrControl+Shift+Z" }, steps: [{ action: "zip", name: "{date}" }] },
    ];
    for (const t of old) expect(TrickSchema.parse(t)).toEqual(t);
  });
  it("accepts say-it and scheduled tricks with desktop steps", () => {
    expect(ok({ name: "Study time", trigger: { type: "command", phrase: "study time" }, steps: [{ action: "open_app", app: "Notes" }, { action: "focus", minutes: 25 }, { action: "timer", minutes: 25, label: "break" }] })).toBe(true);
    expect(ok({ name: "Morning", trigger: { type: "schedule", at: "09:00", days: [1, 2, 3, 4, 5] }, steps: [{ action: "open_url", url: "https://calendar.example" }] })).toBe(true);
  });
  it("rejects file steps on tricks that have no files, and conditions without file steps", () => {
    expect(ok({ name: "x", trigger: { type: "command" }, steps: [{ action: "zip" }] })).toBe(false);
    expect(ok({ name: "x", trigger: { type: "schedule", at: "25:00" }, steps: [{ action: "say", text: "hi" }] })).toBe(false);
    expect(ok({ name: "x", trigger: { type: "command" }, conditions: [{ if: "larger_than", mb: 1 }], steps: [{ action: "say", text: "hi" }] })).toBe(false);
  });
  it("rejects malicious imports", () => {
    const base = { name: "x", trigger: { type: "command" } };
    for (const step of [
      { action: "run_shell", cmd: "rm -rf ~" },
      { action: "open_app", app: "/bin/sh" },
      { action: "open_app", app: "-n Terminal" },
      { action: "open_url", url: "javascript:alert(1)" },
      { action: "open_url", url: "file:///etc/passwd" },
      { action: "open_folder", folder: "~/$(whoami)" },
      { action: "say", text: "x".repeat(500) },
      { action: "timer", minutes: 99999 },
      { action: "open_app", app: "Notes", extra: "smuggled" },
    ]) expect(ok({ ...base, steps: [step] })).toBe(false);
    expect(ok({ ...base, steps: [{ action: "say", text: "hi" }], script: "evil()" })).toBe(false);
    expect(ok({ ...base, steps: [{ action: "say", text: "hi" }], variables: { date: "x" } })).toBe(false); // built-in names
    expect(ok({ ...base, steps: [{ action: "say", text: "hi" }], variables: { dir: "../../etc" } })).toBe(false);
    expect(ok({ ...base, steps: Array.from({ length: 13 }, () => ({ action: "say", text: "hi" })) })).toBe(false); // bounded
  });
  it("say-it tricks never show up in the drop menu", () => {
    const t = TrickSchema.parse({ name: "x", trigger: { type: "command" }, steps: [{ action: "say", text: "hi" }] });
    expect(trickMatches(t, ["/a.png"])).toBe(false);
    expect(describeTrigger(t.trigger)).toBe("When you say its name");
  });
});

describe("natural-language builder", () => {
  it("builds the study workflow from one sentence", () => {
    const r = parseSentence("When I say study time, open Notes and Calculator, start a 25 minute focus and remind me in 25 minutes to take a break");
    expect(r.trick).toEqual({
      name: "Study time",
      trigger: { type: "command", phrase: "study time" },
      steps: [{ action: "open_app", app: "Notes" }, { action: "open_app", app: "Calculator" }, { action: "focus", minutes: 25 }, { action: "timer", minutes: 25, label: "take a break" }],
    });
    expect(ok(r.trick)).toBe(true);
  });
  it("reads schedules, folders and links", () => {
    const r = parseSentence("Every weekday at 9am open Mail and https://calendar.google.com");
    expect(r.trick.trigger).toEqual({ type: "schedule", at: "09:00", days: [1, 2, 3, 4, 5] });
    expect(r.trick.steps).toEqual([{ action: "open_app", app: "Mail" }, { action: "open_url", url: "https://calendar.google.com" }]);
    expect(parseSentence("open my downloads folder and Spotify").trick.steps).toEqual([{ action: "open_folder", folder: "~/Downloads" }, { action: "open_app", app: "Spotify" }]);
  });
  it("leaves 0.14 file sentences exactly as before", () => {
    const r = parseSentence("When I drop photos, make them 1080x1080, save as JPG in ~/Pictures/TikTok");
    expect(r.trick.trigger.type).toBe("drop");
    expect(r.trick.steps.map((s) => s.action)).toEqual(["resize", "convert", "move"]);
  });
});

describe("workflow helpers", () => {
  it("conditions pick files", () => {
    expect(passes({ path: "/a/big.mov", size: 30 * 1024 * 1024 }, [{ if: "larger_than", mb: 20 }])).toBe(true);
    expect(passes({ path: "/a/small.mov", size: 1024 }, [{ if: "larger_than", mb: 20 }])).toBe(false);
    expect(passes({ path: "/a/Screenshot 1.png", size: 1 }, [{ if: "name_contains", text: "screenshot" }, { if: "type_is", types: ["png"] }])).toBe(true);
  });
  it("variables fill text fields only", () => {
    expect(fillVars("~/Documents/{project}/{unknown}", { project: "Biology" })).toBe("~/Documents/Biology/{unknown}");
    expect(withVars({ action: "move", folder: "~/Docs/{p}" }, { p: "X" })).toEqual({ action: "move", folder: "~/Docs/X" });
    expect(withVars({ action: "convert", to: "jpg" }, { p: "X" })).toEqual({ action: "convert", to: "jpg" });
  });
  it("dry run explains without touching anything", () => {
    const t = TrickSchema.parse({ name: "x", trigger: { type: "drop", fileTypes: ["mov"] }, conditions: [{ if: "larger_than", mb: 20 }], steps: [{ action: "compress", targetMB: 20 }, { action: "move", folder: "/nowhere" }] });
    const plan = dryRun(t, [{ path: "/a/big.mov", size: 50 * 1024 * 1024 }, { path: "/a/tiny.mov", size: 10 }], { allowed: (f) => f !== "/nowhere" });
    expect(plan.files).toEqual({ kept: ["/a/big.mov"], skipped: ["/a/tiny.mov"] });
    expect(plan.warnings).toEqual(["/nowhere isn't an allowed folder yet."]);
    expect(plan.steps.at(-1)).toMatch(/originals are never changed/);
    const desk = TrickSchema.parse({ name: "s", trigger: { type: "command" }, steps: [{ action: "open_app", app: "Nope" }] });
    expect(dryRun(desk, [], { allowed: () => true, appExists: () => false }).warnings[0]).toMatch(/can't find an app/);
  });
  it("schedules fire once in their window", () => {
    const t = TrickSchema.parse({ name: "m", trigger: { type: "schedule", at: "09:00", days: [1] }, steps: [{ action: "say", text: "hi" }] });
    const mon9 = new Date(2026, 11, 14, 9, 1); // Monday
    expect(scheduleDue(t, mon9)).toBe(true);
    expect(scheduleDue(t, new Date(2026, 11, 14, 9, 5))).toBe(false); // missed window
    expect(scheduleDue(t, new Date(2026, 11, 15, 9, 1))).toBe(false); // Tuesday
    expect(scheduleDue(t, mon9, new Date(2026, 11, 14, 9, 0, 30).toISOString())).toBe(false); // already ran
  });
});

describe("engine (same runner as 0.14)", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kile-tricks2-"));
  const a = path.join(dir, "a.txt");
  const b = path.join(dir, "big.txt");
  fs.writeFileSync(a, "small");
  fs.writeFileSync(b, "x".repeat(4096));
  const opts = { allowedFolders: [dir], ffmpegPath: "", label: "test" };

  it("desktop steps go through the app's executor and pass files through", async () => {
    const seen: string[] = [];
    const t = TrickSchema.parse({ name: "s", trigger: { type: "command" }, variables: { who: "Sam" }, steps: [{ action: "open_app", app: "Notes" }, { action: "say", text: "hi {who}" }] });
    const r = await runTrick(t, [], { ...opts, desktop: async (s) => (seen.push(JSON.stringify(s)), { ok: true, text: s.action }) });
    expect(seen).toEqual([JSON.stringify({ action: "open_app", app: "Notes" }), JSON.stringify({ action: "say", text: "hi Sam" })]);
    expect(r.said).toEqual(["open_app", "say"]);
  });
  it("stops at a refused desktop step", async () => {
    const t = TrickSchema.parse({ name: "s", trigger: { type: "command" }, steps: [{ action: "open_app", app: "Notes" }, { action: "say", text: "after" }] });
    const seen: string[] = [];
    await expect(runTrick(t, [], { ...opts, desktop: async (s) => (seen.push(s.action), { ok: false, text: "Apps are switched off." }) })).rejects.toThrow("Apps are switched off.");
    expect(seen).toEqual(["open_app"]);
    await expect(runTrick(t, [], opts)).rejects.toThrow(/can't run here/);
  });
  it("conditions skip files; originals are untouched; variables name the output", async () => {
    const t = TrickSchema.parse({ name: "z", trigger: { type: "drop", fileTypes: ["txt"] }, conditions: [{ if: "larger_than", mb: 0.001 }], variables: { tag: "kept" }, steps: [{ action: "zip", name: "{tag}-{date}" }] });
    const r = await runTrick(t, [a, b], opts);
    expect(r.skipped).toEqual([a]);
    expect(r.outputs).toHaveLength(1);
    expect(path.basename(r.outputs[0])).toMatch(/^kept-\d{4}-\d{2}-\d{2} \(test\)\.zip$/);
    expect(fs.readFileSync(a, "utf8")).toBe("small");
    expect(fs.readFileSync(b, "utf8")).toHaveLength(4096);
  });
  it("refuses when no file passes the conditions", async () => {
    const t = TrickSchema.parse({ name: "z", trigger: { type: "drop", fileTypes: ["txt"] }, conditions: [{ if: "larger_than", mb: 999 }], steps: [{ action: "zip" }] });
    await expect(runTrick(t, [a], opts)).rejects.toThrow(/conditions/);
  });
  it("isFileStep tells file steps from desktop steps", () => {
    expect(isFileStep({ action: "zip" })).toBe(true);
    expect(isFileStep({ action: "open_app" })).toBe(false);
  });
});
