// Generates small sample files in /test-files for the action tests.
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import sharp from "sharp";
import ffmpegPath from "ffmpeg-static";
import { PDFDocument, StandardFonts } from "pdf-lib";

const dir = path.resolve("test-files");
fs.mkdirSync(dir, { recursive: true });

const svg = (w, h, color) =>
  Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">
  <defs><linearGradient id="g"><stop offset="0" stop-color="${color}"/><stop offset="1" stop-color="#222"/></linearGradient></defs>
  <rect width="100%" height="100%" fill="url(#g)"/><circle cx="${w / 2}" cy="${h / 2}" r="${h / 4}" fill="#fff"/></svg>`);

await sharp(svg(800, 600, "#ff6b6b")).png().toFile(path.join(dir, "sample.png"));
// A noisy, large JPG so compress-to-target has work to do.
const noise = Buffer.alloc(2000 * 1500 * 3);
for (let i = 0; i < noise.length; i++) noise[i] = (Math.random() * 255) | 0;
await sharp(noise, { raw: { width: 2000, height: 1500, channels: 3 } }).jpeg({ quality: 98 }).toFile(path.join(dir, "big.jpg"));
await sharp(svg(640, 480, "#4dabf7")).jpeg().toFile(path.join(dir, "sample.jpg"));
await sharp(svg(400, 400, "#69db7c")).webp().toFile(path.join(dir, "sample.webp"));

const ff = (...args) => execFileSync(ffmpegPath, ["-hide_banner", "-loglevel", "error", "-y", ...args]);
ff("-f", "lavfi", "-i", "testsrc=size=640x360:rate=25:duration=3", "-f", "lavfi", "-i", "sine=frequency=440:duration=3",
  "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", path.join(dir, "sample.mp4"));
ff("-f", "lavfi", "-i", "sine=frequency=330:duration=3", "-c:a", "libmp3lame", path.join(dir, "sample.mp3"));

for (const [name, text] of [["one.pdf", "Page one"], ["two.pdf", "Page two"]]) {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  pdf.addPage([300, 200]).drawText(text, { x: 40, y: 100, size: 24, font });
  fs.writeFileSync(path.join(dir, name), await pdf.save());
}
console.log("Test files written to", dir);
