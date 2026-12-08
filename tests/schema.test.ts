import { describe, expect, it } from "vitest";
import { TrickSchema, trickMatches } from "../src/shared/trick";
import { parseSentence } from "../src/shared/parse";

describe("TrickSchema", () => {
  it("accepts the example from the brief", () => {
    const r = TrickSchema.safeParse({
      name: "TikTok resize",
      trigger: { type: "drop", fileTypes: ["png", "jpg", "heic"] },
      steps: [
        { action: "resize", width: 1080, height: 1080, fit: "cover" },
        { action: "convert", to: "jpg" },
        { action: "move", folder: "~/Videos/TikTok" },
      ],
    });
    expect(r.success).toBe(true);
  });
  it("rejects unknown actions, extra fields and shell-looking folders", () => {
    const base = { name: "x", trigger: { type: "drop", fileTypes: ["png"] } };
    expect(TrickSchema.safeParse({ ...base, steps: [{ action: "shell", cmd: "rm -rf ~" }] }).success).toBe(false);
    expect(TrickSchema.safeParse({ ...base, steps: [{ action: "convert", to: "jpg", cmd: "x" }] }).success).toBe(false);
    expect(TrickSchema.safeParse({ ...base, steps: [{ action: "move", folder: "~/$(whoami)" }] }).success).toBe(false);
    expect(TrickSchema.safeParse({ ...base, steps: [] }).success).toBe(false);
  });
  it("matches dropped files by type (jpeg = jpg)", () => {
    const t = TrickSchema.parse({ name: "x", trigger: { type: "drop", fileTypes: ["jpg"] }, steps: [{ action: "zip" }] });
    expect(trickMatches(t, ["/a/b.JPEG"])).toBe(true);
    expect(trickMatches(t, ["/a/b.png"])).toBe(false);
  });
});

describe("offline sentence parser", () => {
  const steps = (t: string) => parseSentence(t).trick.steps;
  it("TikTok example: resize, convert, move", () => {
    const r = parseSentence("When I drop photos, make them 1080x1080 for TikTok, save as JPG in ~/Pictures/TikTok");
    expect(r.trick.steps).toEqual([
      { action: "resize", width: 1080, height: 1080, fit: "cover" },
      { action: "convert", to: "jpg" },
      { action: "move", folder: "~/Pictures/TikTok" },
    ]);
    expect(r.trick.trigger).toMatchObject({ type: "drop" });
    expect(TrickSchema.safeParse(r.trick).success).toBe(true);
  });
  it("Discord video shrink", () => {
    expect(steps("Shrink videos to 8 MB so I can send them on Discord")).toEqual([{ action: "compress", targetMB: 8 }]);
    expect(parseSentence("Shrink videos to 8 MB").trick.trigger).toEqual({ type: "drop", fileTypes: ["mp4", "mov", "m4v", "webm", "mkv", "avi"] });
  });
  it("hotkey + zip with date", () => {
    const r = parseSentence("When I press Ctrl+Shift+Z, zip the files I pick and name it with today's date");
    expect(r.trick.trigger).toMatchObject({ type: "hotkey", keys: "CommandOrControl+Shift+Z" });
    expect(r.trick.steps).toEqual([{ action: "zip", name: "{date}" }]);
  });
  it("email size, merge, mp3", () => {
    expect(steps("make my pictures small enough to email")).toEqual([{ action: "compress", targetMB: 20 }]);
    expect(steps("merge my pdfs")).toEqual([{ action: "merge_pdf" }]);
    expect(steps("get the mp3 from my videos")).toEqual([{ action: "extract_audio" }]);
  });
  it("my X folder and copy", () => {
    expect(steps("copy screenshots to my Desktop folder")).toEqual([{ action: "copy", folder: "~/Desktop" }]);
    expect(steps("turn HEIC photos into png and put them in my Pictures folder")).toEqual([
      { action: "convert", to: "png" },
      { action: "move", folder: "~/Pictures" },
    ]);
  });
  it("gives no steps for nonsense, so the builder starts empty", () => {
    expect(steps("bake me a cake")).toEqual([]);
  });
});
