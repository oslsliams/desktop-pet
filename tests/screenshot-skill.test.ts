import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parseSentence } from "../src/shared/parse";
import { TrickSchema } from "../src/shared/trick";
import { runTrick } from "../src/main/tricks/runner";
import { SHOT_NAME, watchScreenshots } from "../src/main/screenshots";

describe("screenshot → clipboard skill", () => {
  it("understands it in plain English (several ways)", () => {
    for (const s of [
      "if i screenshot it copies to clipboard",
      "When I take a screenshot, copy it to my clipboard",
      "every screenshot should go on the clipboard",
      "whenever I screenshot put it on the clipboard",
    ]) {
      const r = parseSentence(s);
      expect(r.trick.trigger, s).toEqual({ type: "screenshot" });
      expect(r.trick.steps, s).toEqual([{ action: "clipboard" }]);
      expect(TrickSchema.safeParse(r.trick).success, s).toBe(true);
    }
  });

  it("keeps other steps and doesn't mistake the clipboard for a folder", () => {
    const r = parseSentence("when I take a screenshot, convert it to jpg and copy it to the clipboard");
    expect(r.trick.steps).toEqual([{ action: "convert", to: "jpg" }, { action: "clipboard" }]);
    expect(parseSentence("copy photos to ~/Pictures/Backup").trick.steps).toEqual([{ action: "copy", folder: "~/Pictures/Backup" }]);
  });

  it("copies to the clipboard without leaving any new files", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "shot-"));
    const file = path.join(dir, "Screenshot 2026-12-08 at 20.00.00.png");
    fs.copyFileSync(path.join("test-files", fs.readdirSync("test-files").find((f) => f.endsWith(".png"))!), file);
    const got: string[] = [];
    const r = await runTrick({ name: "t", trigger: { type: "screenshot" }, steps: [{ action: "clipboard" }] }, [file], {
      allowedFolders: [], ffmpegPath: "", label: "x",
      toClipboard: async (f) => void got.push(fs.readFileSync(f).length > 0 ? path.basename(f) : ""),
    });
    expect(got).toEqual([path.basename(file)]);
    expect(r.created).toEqual([]);
    expect(fs.readdirSync(dir)).toEqual([path.basename(file)]);
  });

  it("recognises screenshot names", () => {
    expect(SHOT_NAME.test("Screenshot 2026-12-08 at 20.00.00.png")).toBe(true);
    expect(SHOT_NAME.test("Screen Shot 2020-01-01 at 1.00.00 PM.png")).toBe(true);
    expect(SHOT_NAME.test("Screenshot (12).png")).toBe(true);
    expect(SHOT_NAME.test("holiday.png")).toBe(false);
  });

  it("notices a new screenshot once", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "shots-"));
    const seen: string[] = [];
    const stop = watchScreenshots(dir, (f) => seen.push(path.basename(f)));
    // macOS style: hidden temp file, then renamed into place.
    const tmp = path.join(dir, ".Screenshot tmp.png");
    fs.writeFileSync(tmp, Buffer.alloc(2048, 1));
    fs.renameSync(tmp, path.join(dir, "Screenshot 2026-12-08 at 21.00.00.png"));
    fs.writeFileSync(path.join(dir, "notes.png"), "x");
    await new Promise((r) => setTimeout(r, 3000));
    stop();
    expect(seen).toEqual(["Screenshot 2026-12-08 at 21.00.00.png"]);
  });
});
