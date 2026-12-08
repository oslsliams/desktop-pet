// One small test per action, run through the real trick runner on copies of
// the sample files in /test-files (run `npm run test-files` to create them).
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import sharp from "sharp";
import ffmpegPath from "ffmpeg-static";
import { PDFDocument } from "pdf-lib";
import { runTrick } from "../src/main/tricks/runner";
import { planTidy, applyTidy } from "../src/main/tricks/tidy";
import type { Step, Trick } from "../src/shared/trick";

const FIXTURES = path.resolve("test-files");
let dir: string; // fresh copy of the fixtures for each test
let allowed: string;

const f = (name: string) => path.join(dir, name);
const run = (steps: Step[], files: string[], label = "test") =>
  runTrick({ name: "t", trigger: { type: "drop", fileTypes: ["png"] }, steps } as Trick, files.map(f), {
    allowedFolders: [allowed],
    ffmpegPath: ffmpegPath as unknown as string,
    label,
  });
const size = (p: string) => fs.statSync(p).size;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "pet-test-"));
  for (const n of fs.readdirSync(FIXTURES)) if (fs.statSync(path.join(FIXTURES, n)).isFile()) fs.copyFileSync(path.join(FIXTURES, n), f(n));
  allowed = path.join(dir, "allowed");
  fs.mkdirSync(allowed);
});

describe("convert", () => {
  it("png → jpg next to the original, original untouched", async () => {
    const before = fs.readFileSync(f("sample.png"));
    const { outputs } = await run([{ action: "convert", to: "jpg" }], ["sample.png"], "converted");
    expect(outputs).toEqual([f("sample (converted).jpg")]);
    expect((await sharp(outputs[0]).metadata()).format).toBe("jpeg");
    expect(fs.readFileSync(f("sample.png")).equals(before)).toBe(true);
  });
  it("never overwrites an existing output name", async () => {
    fs.writeFileSync(f("sample (converted).jpg"), "keep me");
    const { outputs } = await run([{ action: "convert", to: "jpg" }], ["sample.png"], "converted");
    expect(outputs[0]).toBe(f("sample (converted) 2.jpg"));
    expect(fs.readFileSync(f("sample (converted).jpg"), "utf8")).toBe("keep me");
  });
  it("webp → png and images → one PDF", async () => {
    const a = await run([{ action: "convert", to: "png" }], ["sample.webp"]);
    expect((await sharp(a.outputs[0]).metadata()).format).toBe("png");
    const b = await run([{ action: "convert", to: "pdf" }], ["sample.png", "sample.jpg"]);
    const pdf = await PDFDocument.load(fs.readFileSync(b.outputs[0]));
    expect(pdf.getPageCount()).toBe(2);
  });
});

describe("resize", () => {
  it("cover-crops to exact size", async () => {
    const { outputs } = await run([{ action: "resize", width: 100, height: 100, fit: "cover" }], ["sample.jpg"]);
    const m = await sharp(outputs[0]).metadata();
    expect([m.width, m.height]).toEqual([100, 100]);
  });
});

describe("compress", () => {
  it("gets an image under the target size", async () => {
    const { outputs } = await run([{ action: "compress", targetMB: 1 }], ["big.jpg"]);
    expect(size(outputs[0])).toBeLessThanOrEqual(1024 * 1024);
  });
  it("compresses a video to mp4", async () => {
    const { outputs } = await run([{ action: "compress", targetMB: 0.5 }], ["sample.mp4"]);
    expect(path.extname(outputs[0])).toBe(".mp4");
    expect(size(outputs[0])).toBeLessThanOrEqual(0.5 * 1024 * 1024);
  });
});

describe("merge_pdf", () => {
  it("merges PDFs in order", async () => {
    const { outputs } = await run([{ action: "merge_pdf" }], ["one.pdf", "two.pdf"]);
    expect((await PDFDocument.load(fs.readFileSync(outputs[0]))).getPageCount()).toBe(2);
  });
});

describe("audio", () => {
  it("extract_audio: video → mp3", async () => {
    const { outputs } = await run([{ action: "extract_audio" }], ["sample.mp4"]);
    expect(outputs[0].endsWith(".mp3")).toBe(true);
    expect(size(outputs[0])).toBeGreaterThan(1000);
  });
  it("audio_to_video: mp3 + image → mp4", async () => {
    const { outputs } = await run([{ action: "audio_to_video" }], ["sample.mp3", "sample.png"]);
    expect(outputs[0].endsWith(".mp4")).toBe(true);
    expect(size(outputs[0])).toBeGreaterThan(1000);
  });
});

describe("rename / move / copy / zip", () => {
  it("rename uses {name} {n} {date} and keeps the extension, with no suffix", async () => {
    const { outputs } = await run([{ action: "convert", to: "jpg" }, { action: "rename", pattern: "{date} {name} {n}" }], ["sample.png"]);
    expect(path.basename(outputs[0])).toMatch(/^\d{4}-\d{2}-\d{2} sample 1\.jpg$/);
  });
  it("move puts outputs into an allowed folder", async () => {
    const { outputs } = await run([{ action: "convert", to: "jpg" }, { action: "move", folder: allowed }], ["sample.png"]);
    expect(outputs[0]).toBe(path.join(allowed, "sample.jpg"));
    expect(fs.existsSync(outputs[0])).toBe(true);
    expect(fs.existsSync(f("sample.png"))).toBe(true);
  });
  it("move refuses folders that aren't allowed", async () => {
    await expect(run([{ action: "move", folder: path.join(dir, "elsewhere") }], ["sample.png"])).rejects.toThrow(/not allowed/);
    expect(fs.existsSync(f("sample.png"))).toBe(true);
  });
  it("copy leaves the original and doesn't overwrite", async () => {
    fs.writeFileSync(path.join(allowed, "sample.png"), "existing");
    const { outputs } = await run([{ action: "copy", folder: allowed }], ["sample.png"]);
    expect(outputs[0]).toBe(path.join(allowed, "sample 2.png"));
    expect(fs.readFileSync(path.join(allowed, "sample.png"), "utf8")).toBe("existing");
    expect(fs.existsSync(f("sample.png"))).toBe(true);
  });
  it("zip bundles files", async () => {
    const { outputs } = await run([{ action: "zip", name: "bundle" }], ["one.pdf", "two.pdf"]);
    expect(path.basename(outputs[0])).toBe("bundle (test).zip");
    expect(fs.readFileSync(outputs[0]).subarray(0, 2).toString()).toBe("PK");
  });
});

describe("tidy downloads", () => {
  it("sorts by type without overwriting", async () => {
    fs.mkdirSync(f("Images"));
    fs.writeFileSync(f("Images/sample.png"), "already here");
    const plan = await planTidy(dir, 0);
    expect(plan.find((p) => p.from === f("one.pdf"))?.folder).toBe("Documents");
    await applyTidy(dir, plan);
    expect(fs.existsSync(f("Documents/one.pdf"))).toBe(true);
    expect(fs.readFileSync(f("Images/sample.png"), "utf8")).toBe("already here");
    expect(fs.existsSync(f("Images/sample 2.png"))).toBe(true);
  });
});
