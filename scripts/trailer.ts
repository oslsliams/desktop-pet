// Renders a short beat-synced trailer for Kile, frame by frame, from his own drawing code
// plus app screenshots, then muxes it with a song.
// Usage: node trailer.cjs <avatar.json> <song.mp3> <out.mp4> <width> <height> <footage-dir> <icon.png>
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import sharp from "sharp";
import ffmpeg from "ffmpeg-static";
import { ANIMS, AnimName, AvatarConfig, STYLES, avatarFrameSvg, randomAvatar, sanitizeAvatar } from "../src/shared/avatar";

const [avatarFile, song, outFile, wArg, hArg, footage, iconFile] = process.argv.slice(2);
const W = Number(wArg), H = Number(hArg);
const PORTRAIT = H > W;
const U = Math.min(W, H) / 1080; // layout unit
const FPS = 30;
const DUR = 8.54;
const kile = sanitizeAvatar(JSON.parse(fs.readFileSync(avatarFile, "utf8")));

// Strong hits in the song (seconds), found by onset detection. Cuts land on these.
const CUTS = [0, 1.06, 1.65, 2.40, 3.17, 3.75, 4.13, 4.71, 5.29, 6.25, 6.82, 7.20, 7.78];
// The quick hi-hat grid (~0.193 s) used for outfit swaps.
const TICK = 0.1935;

// ------------------------------------------------------------------ helpers
const ease = (x: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3);
const back = (x: number) => { const c = 1.9; x = Math.min(1, Math.max(0, x)); return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2); };
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");

const cache = new Map<string, Promise<Buffer>>();
function memo(key: string, make: () => Promise<Buffer>) {
  if (!cache.has(key)) cache.set(key, make());
  return cache.get(key)!;
}
const kileFrame = (c: AvatarConfig, anim: AnimName, i: number, size: number, key = "k") =>
  memo(`${key}:${anim}:${i}:${size}`, () => sharp(Buffer.from(avatarFrameSvg(c, anim, i)), { density: (72 * size) / 128 }).resize(size, size).png().toBuffer());
const animIndex = (anim: AnimName, t: number) => Math.floor(t * ANIMS[anim].fps) % ANIMS[anim].frames;

function bgSvg(dark = 0) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
  <defs><linearGradient id="g" x1="0" y1="0" x2="0.35" y2="1"><stop offset="0" stop-color="#9f86ff"/><stop offset="1" stop-color="#ff9fb8"/></linearGradient></defs>
  <rect width="${W}" height="${H}" fill="url(#g)"/>
  <circle cx="${W * 0.12}" cy="${H * 0.16}" r="${130 * U}" fill="#fff" opacity=".13"/>
  <circle cx="${W * 0.88}" cy="${H * 0.24}" r="${36 * U}" fill="#fff" opacity=".28"/>
  <circle cx="${W * 0.8}" cy="${H * 0.86}" r="${90 * U}" fill="#fff" opacity=".1"/>
  ${dark ? `<rect width="${W}" height="${H}" fill="#1b1033" opacity="${dark}"/>` : ""}</svg>`;
}
const bg = (dark = 0) => memo(`bg${dark}`, () => sharp(Buffer.from(bgSvg(dark))).png().toBuffer());

/** Big caption with a soft outline, popping in (scale + fade) from `t0`. */
function caption(text: string, t: number, t0: number, y: number, size = 92, color = "#fff") {
  const p = back((t - t0) / 0.16);
  const s = size * U * (0.6 + 0.4 * p);
  const op = Math.min(1, (t - t0) / 0.06);
  return `<text x="${W / 2}" y="${y}" text-anchor="middle" font-family="Avenir Next" font-weight="900" font-size="${s.toFixed(1)}" fill="${color}" opacity="${op.toFixed(2)}" stroke="#3b1f6b" stroke-width="${(s * 0.09).toFixed(1)}" stroke-linejoin="round" paint-order="stroke" letter-spacing="${(-s * 0.02).toFixed(1)}">${esc(text)}</text>`;
}
function windowCard(x: number, y: number, w: number, h: number, s = U * 1.4) {
  return `<rect x="${x}" y="${y + 12 * s}" width="${w}" height="${h}" rx="${28 * s}" fill="#3b1f6b" opacity=".18"/>
    <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${28 * s}" fill="#fff"/>
    <circle cx="${x + 34 * s}" cy="${y + 32 * s}" r="${10 * s}" fill="#ff6b6b"/><circle cx="${x + 66 * s}" cy="${y + 32 * s}" r="${10 * s}" fill="#ffc145"/><circle cx="${x + 98 * s}" cy="${y + 32 * s}" r="${10 * s}" fill="#4cd187"/>
    <rect x="${x + 34 * s}" y="${y + 70 * s}" width="${w * 0.55}" height="${14 * s}" rx="${7 * s}" fill="#e4d9fb"/>
    <rect x="${x + 34 * s}" y="${y + 100 * s}" width="${w * 0.35}" height="${14 * s}" rx="${7 * s}" fill="#e4d9fb"/>`;
}
const svgLayer = (inner: string) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${inner}</svg>`);

/** An app screenshot as a rounded "window" with a shadow, `w` wide. */
function shot(file: string, w: number) {
  return memo(`shot:${file}:${w}`, async () => {
    const img = sharp(path.join(footage, "app-screenshots", file));
    const meta = await img.metadata();
    const h = Math.round((w * meta.height!) / meta.width!);
    const r = Math.round(28 * U);
    const mask = Buffer.from(`<svg width="${w}" height="${h}"><rect width="${w}" height="${h}" rx="${r}" fill="#fff"/></svg>`);
    return img.resize(w, h).composite([{ input: mask, blend: "dest-in" }]).png().toBuffer();
  });
}
async function dims(buf: Buffer) {
  const m = await sharp(buf).metadata();
  return { w: m.width!, h: m.height! };
}

type Layer = { input: Buffer; left: number; top: number };
const place = async (buf: Buffer, cx: number, cy: number): Promise<Layer> => {
  const d = await dims(buf);
  return { input: buf, left: Math.round(cx - d.w / 2), top: Math.round(cy - d.h / 2) };
};
/** Place a Kile frame so his feet sit at (x, feetY). Feet are ~90% down the frame. */
const stand = (buf: Buffer, size: number, x: number, feetY: number): Layer => ({ input: buf, left: Math.round(x - size / 2), top: Math.round(feetY - size * 0.9) });

// A few outfits for the dress-up shot (seeded so every render matches).
let seed = 11;
const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const looks: AvatarConfig[] = [kile, ...STYLES.map((s) => ({ ...randomAvatar(s.id, rand), skin: kile.skin }))];

// ------------------------------------------------------------------ the shots
async function frameAt(t: number): Promise<Buffer> {
  const si = CUTS.filter((c) => c <= t).length - 1;
  const t0 = CUTS[si];
  const lt = t - t0; // time into this shot
  const layers: Layer[] = [];
  let svg = "";
  let base = await bg();
  const big = Math.round(760 * U);
  const midY = H * (PORTRAIT ? 0.62 : 0.68);
  const capY = H * (PORTRAIT ? 0.2 : 0.17);

  switch (si) {
    case 0: { // logo pops on the first hit, name slams on the next
      base = await bg(0.15);
      const p = back((t - 0.08) / 0.35);
      const size = Math.max(2, Math.round(560 * U * p));
      const icon = await memo(`icon${size}`, () => sharp(iconFile).resize(size, size).png().toBuffer());
      layers.push(await place(icon, W / 2, H * (PORTRAIT ? 0.42 : 0.42)));
      if (t >= 0.62) svg += caption("KILE", t, 0.62, H * (PORTRAIT ? 0.66 : 0.86), 150);
      break;
    }
    case 1: { // hello
      const k = await kileFrame(kile, "wave", animIndex("wave", lt), big);
      layers.push(stand(k, big, W / 2, midY + big * 0.2));
      svg += caption("meet your new", t, t0, capY, 76) + caption("desktop buddy", t, t0 + 0.1, capY + 100 * U, 96, "#fff6c8");
      break;
    }
    case 2: { // he runs across
      const size = Math.round(620 * U);
      const x = -size * 0.3 + (W + size * 0.6) * ease(lt / 0.75);
      const k = await kileFrame(kile, "run", animIndex("run", lt * 1.4), size);
      for (let i = 0; i < 5; i++) svg += `<rect x="${x - size * 0.55 - i * 70 * U}" y="${midY - size * (0.25 + i * 0.09)}" width="${(120 - i * 12) * U}" height="${8 * U}" rx="${4 * U}" fill="#fff" opacity="${0.75 - i * 0.12}"/>`;
      layers.push(stand(k, size, x, midY + size * 0.12));
      svg += caption("he runs", t, t0, capY, 110);
      break;
    }
    case 3: case 4: { // parkour: jump between two windows, then roll out of the landing
      const size = Math.round((PORTRAIT ? 470 : 430) * U);
      const a = PORTRAIT ? { x: W * 0.04, y: H * 0.7, w: W * 0.42 } : { x: W * 0.06, y: H * 0.72, w: W * 0.34 };
      const b = PORTRAIT ? { x: W * 0.54, y: H * 0.58, w: W * 0.42 } : { x: W * 0.58, y: H * 0.58, w: W * 0.36 };
      svg += windowCard(a.x, a.y, a.w, H) + windowCard(b.x, b.y, b.w, H);
      if (si === 3) {
        const u = Math.min(1, lt / 0.77);
        const x0 = a.x + a.w * 0.62, x1 = b.x + b.w * 0.3;
        const x = x0 + (x1 - x0) * u;
        const y = a.y + (b.y - a.y) * u - 4 * (130 * U) * u * (1 - u);
        const anim: AnimName = u < 0.12 ? "crouch" : "jump";
        const k = await kileFrame(kile, anim, anim === "jump" ? (u < 0.5 ? 0 : 1) : 1, size);
        layers.push(stand(k, size, x, y));
        svg += caption("he jumps", t, t0, capY, 110);
      } else {
        const u = Math.min(1, lt / 0.58);
        const x = b.x + b.w * 0.3 + b.w * 0.45 * ease(u);
        const anim: AnimName = u < 0.15 ? "land" : "roll";
        const k = await kileFrame(kile, anim, animIndex(anim, lt), size);
        layers.push(stand(k, size, x, b.y));
        svg += caption("parkour on", t, t0, capY, 90) + caption("your windows", t, t0 + 0.08, capY + 100 * U, 104, "#fff6c8");
      }
      break;
    }
    case 5: { // the lineup slides in
      const lineup = await memo("lineup", async () => {
        const f = path.join(footage, "stills", "kile-outfit-lineup.png");
        return sharp(f).resize(Math.round(W * (PORTRAIT ? 1.9 : 1.05))).png().toBuffer();
      });
      const d = await dims(lineup);
      const slide = PORTRAIT ? -(d.w - W) * ease(lt / 0.38) : (1 - ease(lt / 0.2)) * 200 * U;
      layers.push({ input: lineup, left: Math.round((PORTRAIT ? 0 : (W - d.w) / 2) + slide), top: Math.round(H * 0.58 - d.h / 2) });
      svg += caption("you design him", t, t0, capY, 104);
      break;
    }
    case 6: { // dress-up: a new outfit on every hi-hat
      const n = Math.floor(lt / TICK);
      const look = looks[(n + 3) % looks.length];
      const k = await kileFrame(look, "dance", (n + animIndex("dance", lt)) % 4, big, `look${(n + 3) % looks.length}`);
      layers.push(stand(k, big, W / 2, midY + big * 0.2));
      svg += caption("any style", t, t0, capY, 110, "#fff6c8");
      break;
    }
    case 7: { // the real Character Creator
      const w = Math.round(W * (PORTRAIT ? 0.88 : 0.5) * (1 + 0.06 * lt));
      layers.push(await place(await shot("kile-app-customize.png", w), W / 2, H * (PORTRAIT ? 0.6 : 0.64)));
      svg += caption("hundreds of items", t, t0, capY, 92);
      break;
    }
    case 8: { // chat
      const w = Math.round(W * (PORTRAIT ? 0.62 : 0.3));
      const s = await shot("kile-app-chat.png", w);
      const d = await dims(s);
      const slideIn = (1 - ease(lt / 0.22)) * 300 * U;
      layers.push({ input: s, left: Math.round(W * (PORTRAIT ? 0.3 : 0.52) + slideIn), top: Math.round(H * (PORTRAIT ? 0.3 : 0.27)) });
      const size = Math.round((PORTRAIT ? 480 : 560) * U);
      const k = await kileFrame(kile, "talk", animIndex("talk", lt), size);
      layers.push(stand(k, size, W * (PORTRAIT ? 0.22 : 0.33), H * (PORTRAIT ? 0.92 : 0.96)));
      void d;
      svg += caption("chat with him", t, t0, capY, 104) + (lt > 0.3 ? caption("100% on-device", t, t0 + 0.3, capY + 96 * U, 64, "#fff6c8") : "");
      break;
    }
    case 9: { // file chores: a file flies into him
      const size = big;
      const k = await kileFrame(kile, lt < 0.3 ? "surprised" : "eating", animIndex("eating", lt), size);
      layers.push(stand(k, size, W / 2, midY + size * 0.2));
      const u = Math.min(1, lt / 0.3);
      if (u < 1) {
        const fx = W * 0.85 + (W / 2 - W * 0.85) * u, fy = H * 0.3 + (midY - size * 0.35 - H * 0.3) * u;
        svg += `<g transform="translate(${fx} ${fy}) rotate(${-25 + 25 * u}) scale(${U * (1.6 - u)})"><rect x="-55" y="-70" width="110" height="140" rx="14" fill="#fff" stroke="#3b1f6b" stroke-width="6"/><path d="M15 -70 v35 h40" fill="#e4d9fb" stroke="#3b1f6b" stroke-width="6"/><text x="0" y="40" text-anchor="middle" font-family="Avenir Next" font-weight="900" font-size="34" fill="#7c5cff">PNG</text></g>`;
      }
      svg += caption("drop files on him", t, t0, capY, 92) + (lt > 0.25 ? caption("he converts & shrinks them", t, t0 + 0.25, capY + 90 * U, 58, "#fff6c8") : "");
      break;
    }
    case 10: { // free!
      const k = await kileFrame(kile, "laugh", animIndex("laugh", lt), big);
      layers.push(stand(k, big, W / 2, midY + big * 0.2));
      svg += caption("100% free", t, t0, capY, 120, "#fff6c8");
      break;
    }
    case 11: { // both platforms
      const k = await kileFrame(kile, "happy", animIndex("happy", lt), big);
      layers.push(stand(k, big, W / 2, midY + big * 0.2));
      svg += caption("Mac + Windows", t, t0, capY, 120);
      break;
    }
    default: { // end card
      base = await bg(0.1);
      const p = back(lt / 0.3);
      const size = Math.max(2, Math.round(380 * U * p));
      const icon = await memo(`icon${size}`, () => sharp(iconFile).resize(size, size).png().toBuffer());
      layers.push(await place(icon, W / 2, H * (PORTRAIT ? 0.36 : 0.33)));
      svg += caption("Kile", t, t0 + 0.05, H * (PORTRAIT ? 0.55 : 0.67), 130);
      svg += caption("free desktop pet · Mac & Windows", t, t0 + 0.15, H * (PORTRAIT ? 0.61 : 0.76), 48, "#fff6c8");
      svg += caption("github.com/oslsliams/desktop-pet", t, t0 + 0.22, H * (PORTRAIT ? 0.66 : 0.84), 44);
    }
  }

  // Flash on every cut, fade out at the very end.
  const flash = Math.max(0, 1 - lt / 0.1) * (si === 0 ? 0 : 0.55);
  if (flash > 0) svg += `<rect width="${W}" height="${H}" fill="#fff" opacity="${flash.toFixed(2)}"/>`;
  const fade = Math.max(0, (t - (DUR - 0.35)) / 0.35);
  if (fade > 0) svg += `<rect width="${W}" height="${H}" fill="#1b1033" opacity="${Math.min(1, fade).toFixed(2)}"/>`;
  if (svg) layers.push({ input: svgLayer(svg), left: 0, top: 0 });

  // Crop anything that spills past the frame (sharp refuses layers bigger than the canvas).
  const visible: Layer[] = [];
  for (const l of layers) {
    const d = await dims(l.input);
    const x0 = Math.max(0, l.left), y0 = Math.max(0, l.top);
    const x1 = Math.min(W, l.left + d.w), y1 = Math.min(H, l.top + d.h);
    if (x1 <= x0 || y1 <= y0) continue;
    if (x0 === l.left && y0 === l.top && x1 - x0 === d.w && y1 - y0 === d.h) visible.push(l);
    else visible.push({ input: await sharp(l.input).extract({ left: x0 - l.left, top: y0 - l.top, width: x1 - x0, height: y1 - y0 }).png().toBuffer(), left: x0, top: y0 });
  }
  let img = await sharp(base).composite(visible).png().toBuffer();
  // Zoom punch on each cut (and a small shake on the landing).
  let zoom = 1 + 0.07 * Math.max(0, 1 - lt / 0.18) + 0.035 * lt; // punch on the cut, then a slow push-in
  let dx = 0, dy = 0;
  if (si === 4 && lt < 0.15) { dx = Math.sin(lt * 120) * 12 * U; dy = Math.cos(lt * 100) * 10 * U; zoom = Math.max(zoom, 1.04); }
  if (zoom > 1.001 || dx || dy) {
    const zw = Math.round(W * zoom), zh = Math.round(H * zoom);
    img = await sharp(img).resize(zw, zh).extract({ left: Math.max(0, Math.min(zw - W, Math.round((zw - W) / 2 + dx))), top: Math.max(0, Math.min(zh - H, Math.round((zh - H) / 2 + dy))), width: W, height: H }).png().toBuffer();
  }
  return img;
}

(async () => {
  const dir = outFile + ".frames";
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const total = Math.round(DUR * FPS);
  for (let f = 0; f < total; f++) {
    fs.writeFileSync(path.join(dir, `${String(f).padStart(4, "0")}.png`), await frameAt(f / FPS));
    if (f % 30 === 0) process.stdout.write(`${f}/${total} `);
  }
  execFileSync(ffmpeg!, ["-y", "-loglevel", "error", "-framerate", String(FPS), "-i", path.join(dir, "%04d.png"), "-i", song,
    "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "17", "-preset", "slow", "-c:a", "aac", "-b:a", "192k", "-shortest", "-movflags", "+faststart", outFile]);
  fs.rmSync(dir, { recursive: true, force: true });
  console.log("\ndone", outFile);
})();
