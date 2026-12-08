import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import ffmpegPath from "ffmpeg-static";
import { bumpStreak, levelFor, levelProgress, rollItem, unlockedHats, ITEMS, XP, type Streak } from "../src/shared/progress";
import { suggestFor } from "../src/main/watcher";
import { expandInputs, runTrick } from "../src/main/tricks/runner";
import type { Trick } from "../src/shared/trick";

const MB = 1024 * 1024;

describe("levels & hats", () => {
  it("levels grow with XP", () => {
    expect(levelFor(0)).toBe(1);
    expect(levelFor(49)).toBe(1);
    expect(levelFor(50)).toBe(2);
    expect(levelFor(200)).toBe(3);
    expect(levelProgress(125)).toMatchObject({ level: 2, into: 75, needed: 150 });
  });
  it("hats unlock by level", () => {
    expect(unlockedHats(0)).toHaveLength(0);
    expect(unlockedHats(50).map((h) => h.id)).toEqual(["sprout"]);
  });
  it("trick XP is capped", () => {
    expect(XP.trick(1)).toBe(12);
    expect(XP.trick(500)).toBe(50);
  });
});

describe("forgiving streak", () => {
  const s0 = { count: 0, lastDay: null, best: 0, freezes: 0 };
  it("starts, continues, ignores same day", () => {
    const a = bumpStreak(s0, "2026-12-01");
    expect(a.event).toBe("started");
    expect(bumpStreak(a.streak, "2026-12-01").event).toBe("same-day");
    const b = bumpStreak(a.streak, "2026-12-02");
    expect(b).toMatchObject({ event: "continued", streak: { count: 2 } });
  });
  it("earns a freeze at 7 days and uses it for a missed day", () => {
    let s: Streak = { count: 6, lastDay: "2026-12-06", best: 6, freezes: 0 };
    s = bumpStreak(s, "2026-12-07").streak;
    expect(s).toMatchObject({ count: 7, freezes: 1 });
    const r = bumpStreak(s, "2026-12-09"); // missed the 8th
    expect(r).toMatchObject({ event: "froze", usedFreezes: 1, streak: { count: 8, freezes: 0 } });
  });
  it("restarts gently with no freezes, keeping the best", () => {
    const r = bumpStreak({ count: 5, lastDay: "2026-12-01", best: 9, freezes: 0 }, "2026-12-05");
    expect(r).toMatchObject({ event: "restarted", streak: { count: 1, best: 9 } });
  });
});

describe("adventure items", () => {
  it("rolls a real item; low rolls are legendary", () => {
    expect(ITEMS).toContainEqual(rollItem(25));
    expect(rollItem(60, () => 0).rarity).toBe("legendary");
    expect(rollItem(0, () => 0.99).rarity).toBe("common");
  });
});

describe("downloads watcher suggestions", () => {
  it("HEIC → JPG", () => expect(suggestFor("/d/IMG_1.HEIC", 3 * MB)?.options[0].trickId).toBe("convert-jpg"));
  it("big video → shrink", () => expect(suggestFor("/d/clip.mov", 300 * MB)?.kind).toBe("big-video"));
  it("small video → nothing", () => expect(suggestFor("/d/clip.mov", 3 * MB)).toBeNull());
  it("several PDFs → merge", () => expect(suggestFor("/d/c.pdf", MB, ["/d/a.pdf", "/d/b.pdf"])?.kind).toBe("pdfs"));
  it("ordinary files → nothing", () => expect(suggestFor("/d/notes.txt", 100)).toBeNull());
});

describe("runner extras", () => {
  it("expands folders and skips hidden files", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pet-exp-"));
    fs.writeFileSync(path.join(dir, "a.png"), "x");
    fs.writeFileSync(path.join(dir, ".DS_Store"), "x");
    fs.mkdirSync(path.join(dir, "sub"));
    expect(expandInputs([dir, path.join(dir, ".DS_Store")])).toEqual([path.join(dir, "a.png")]);
  });
  it("reports created and moved files for Undo", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pet-undo-"));
    fs.copyFileSync("test-files/sample.png", path.join(dir, "pic.png"));
    const dest = path.join(dir, "out");
    fs.mkdirSync(dest);
    const opts = { allowedFolders: [dir], ffmpegPath: ffmpegPath as unknown as string, label: "t" };
    const a = await runTrick({ name: "c", trigger: { type: "drop", fileTypes: ["png"] }, steps: [{ action: "convert", to: "jpg" }] } as Trick, [path.join(dir, "pic.png")], opts);
    expect(a.created).toEqual([path.join(dir, "pic (t).jpg")]);
    const b = await runTrick({ name: "m", trigger: { type: "drop", fileTypes: ["png"] }, steps: [{ action: "move", folder: dest }] } as Trick, [path.join(dir, "pic.png")], opts);
    expect(b.moved).toEqual([{ from: path.join(dir, "pic.png"), to: path.join(dest, "pic.png") }]);
  });
  it("can be cancelled", async () => {
    const ac = new AbortController();
    ac.abort();
    await expect(
      runTrick({ name: "c", trigger: { type: "drop", fileTypes: ["png"] }, steps: [{ action: "convert", to: "jpg" }] } as Trick, ["test-files/sample.png"], {
        allowedFolders: [], ffmpegPath: "", label: "t", signal: ac.signal,
      }),
    ).rejects.toThrow(/Cancelled/);
  });
});

describe("watching a folder live", () => {
  it("suggests once a new file has finished arriving, and ignores our own outputs", async () => {
    const { watchFolders } = await import("../src/main/watcher");
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pet-watch-"));
    const got: string[] = [];
    const stop = watchFolders({ folders: [dir], isOwnOutput: (p) => p.endsWith("(converted).webp"), onSuggest: (s) => got.push(s.kind) });
    await new Promise((r) => setTimeout(r, 500)); // macOS file events can miss changes made the instant a watch starts
    fs.copyFileSync("test-files/sample.webp", path.join(dir, "new.webp"));
    fs.copyFileSync("test-files/sample.webp", path.join(dir, "new (converted).webp"));
    fs.writeFileSync(path.join(dir, "half.webp.crdownload"), "x");
    // Poll instead of a fixed wait, so a busy machine doesn't make this flaky.
    for (let t = 0; t < 40 && !got.length; t++) await new Promise((r) => setTimeout(r, 250));
    await new Promise((r) => setTimeout(r, 2000)); // give the ignored files time to (not) show up
    stop();
    expect(got).toEqual(["webp"]);
  }, 20000);
});
