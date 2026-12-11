// Renders portfolio footage of Kile straight from his drawing code (src/shared/avatar.ts):
// transparent PNG frames, looping MP4s and GIFs per animation, a parkour run across two
// windows, an outfit lineup and a dress-up clip.
// Usage: node dist-tools/footage.cjs <avatar.json> <out-dir>
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import sharp from "sharp";
import ffmpeg from "ffmpeg-static";
import { ANIMS, AnimName, AvatarConfig, STYLES, avatarFrameSvg, randomAvatar, sanitizeAvatar } from "../src/shared/avatar";

const [avatarFile, out] = process.argv.slice(2);
const kile = sanitizeAvatar(JSON.parse(fs.readFileSync(avatarFile, "utf8")));
const FPS = 30;
const BG = { top: "#9f86ff", bottom: "#ff9fb8" }; // the logo's colours

const mk = (...p: string[]) => (fs.mkdirSync(path.join(out, ...p), { recursive: true }), path.join(out, ...p));

/** One frame of an avatar as a PNG, `size` pixels square, transparent. */
const frame = (c: AvatarConfig, anim: AnimName, i: number, size: number) =>
  sharp(Buffer.from(avatarFrameSvg(c, anim, i)), { density: (72 * size) / 128 }).resize(size, size).png().toBuffer();

function background(w: number, h: number, extra = "") {
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">
    <defs><linearGradient id="g" x1="0" y1="0" x2="0.35" y2="1"><stop offset="0" stop-color="${BG.top}"/><stop offset="1" stop-color="${BG.bottom}"/></linearGradient></defs>
    <rect width="${w}" height="${h}" fill="url(#g)"/>
    <circle cx="${w * 0.12}" cy="${h * 0.18}" r="${h * 0.09}" fill="#fff" opacity=".14"/>
    <circle cx="${w * 0.86}" cy="${h * 0.22}" r="${h * 0.03}" fill="#fff" opacity=".3"/>${extra}</svg>`);
}

/** A desktop-style window card (white with traffic-light dots). */
function windowCard(x: number, y: number, w: number, h: number, s = 1) {
  return `<g><rect x="${x}" y="${y + 10 * s}" width="${w}" height="${h}" rx="${28 * s}" fill="#3b1f6b" opacity=".18"/>
    <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${28 * s}" fill="#fff"/>
    <circle cx="${x + 34 * s}" cy="${y + 32 * s}" r="${10 * s}" fill="#ff6b6b"/><circle cx="${x + 66 * s}" cy="${y + 32 * s}" r="${10 * s}" fill="#ffc145"/><circle cx="${x + 98 * s}" cy="${y + 32 * s}" r="${10 * s}" fill="#4cd187"/>
    <rect x="${x + 34 * s}" y="${y + 70 * s}" width="${w * 0.55}" height="${14 * s}" rx="${7 * s}" fill="#e4d9fb"/>
    <rect x="${x + 34 * s}" y="${y + 100 * s}" width="${w * 0.35}" height="${14 * s}" rx="${7 * s}" fill="#e4d9fb"/></g>`;
}

/** Pipe numbered PNG frames into ffmpeg: MP4 (H.264, plays everywhere) and/or GIF. */
function encode(dir: string, fps: number, mp4?: string, gif?: string, gifWidth = 480) {
  const input = ["-y", "-loglevel", "error", "-framerate", String(fps), "-i", path.join(dir, "%04d.png")];
  if (mp4) execFileSync(ffmpeg!, [...input, "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "18", "-movflags", "+faststart", "-vf", "pad=ceil(iw/2)*2:ceil(ih/2)*2", mp4]);
  if (gif)
    execFileSync(ffmpeg!, [...input, "-vf", `scale=${gifWidth}:-1:flags=lanczos,split[a][b];[a]palettegen=stats_mode=diff[p];[b][p]paletteuse=dither=sierra2_4a`, "-loop", "0", gif]);
}

async function writeFrames(dir: string, frames: Buffer[]) {
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  frames.forEach((f, i) => fs.writeFileSync(path.join(dir, `${String(i).padStart(4, "0")}.png`), f));
}

const tmp = mk(".work");

// ------------------------------------------------------------ each animation
async function perAnimation() {
  const names = Object.keys(ANIMS) as AnimName[];
  const S = 1080;
  const bg = await sharp(background(S, S)).png().toBuffer();
  for (const anim of names) {
    const { frames: n, fps } = ANIMS[anim];
    const big = await Promise.all(Array.from({ length: n }, (_, i) => frame(kile, anim, i, 1024)));
    const fdir = mk("frames-transparent", anim);
    big.forEach((b, i) => fs.writeFileSync(path.join(fdir, `${anim}-${i + 1}.png`), b));
    // Hold each drawing for the right time at 30 fps; loop for ~3 s (at least 2 cycles).
    const hold = Math.max(1, Math.round(FPS / fps));
    const cycle = n * hold;
    const total = Math.max(cycle * 2, Math.ceil((3 * FPS) / cycle) * cycle);
    const shots = await Promise.all(big.map((b) => sharp(bg).composite([{ input: b, left: 28, top: 40 }]).png().toBuffer()));
    const seq = Array.from({ length: total }, (_, f) => shots[Math.floor(f / hold) % n]);
    await writeFrames(path.join(tmp, anim), seq);
    encode(path.join(tmp, anim), FPS, path.join(mk("clips"), `kile-${anim}.mp4`), path.join(mk("gifs"), `kile-${anim}.gif`));
    process.stdout.write(`${anim} `);
  }
  console.log();
}

// ------------------------------------------------------------ parkour across two windows
async function parkour() {
  const W = 1920, H = 1080, size = 460;
  const winA = { x: 140, y: 720, w: 640, h: 440 };
  const winB = { x: 1120, y: 600, w: 660, h: 560 };
  const bg = await sharp(background(W, H, windowCard(winA.x, winA.y, winA.w, winA.h, 1.6) + windowCard(winB.x, winB.y, winB.w, winB.h, 1.6))).png().toBuffer();
  // Feet sit about 88% down a frame. A beat sheet: [anim, seconds, from{x,y}, to{x,y}, arc height]
  type Beat = { anim: AnimName; t: number; x0: number; x1: number; y0: number; y1: number; arc?: number; flip?: boolean };
  const floorA = winA.y, floorB = winB.y;
  const beats: Beat[] = [
    { anim: "wave", t: 1.2, x0: 300, x1: 300, y0: floorA, y1: floorA },
    { anim: "run", t: 1.3, x0: 300, x1: 690, y0: floorA, y1: floorA },
    { anim: "crouch", t: 0.25, x0: 690, x1: 700, y0: floorA, y1: floorA },
    { anim: "jump", t: 0.9, x0: 700, x1: 1260, y0: floorA, y1: floorB, arc: 200 },
    { anim: "land", t: 0.25, x0: 1260, x1: 1280, y0: floorB, y1: floorB },
    { anim: "roll", t: 0.55, x0: 1280, x1: 1440, y0: floorB, y1: floorB },
    { anim: "run", t: 0.6, x0: 1440, x1: 1580, y0: floorB, y1: floorB },
    { anim: "happy", t: 1.4, x0: 1580, x1: 1580, y0: floorB, y1: floorB },
    { anim: "dance", t: 2.0, x0: 1580, x1: 1580, y0: floorB, y1: floorB },
  ];
  const cache = new Map<string, Buffer>();
  const get = async (a: AnimName, i: number) => {
    const k = `${a}${i}`;
    if (!cache.has(k)) cache.set(k, await frame(kile, a, i, size));
    return cache.get(k)!;
  };
  const shots: Buffer[] = [];
  for (const b of beats) {
    const n = Math.round(b.t * FPS);
    for (let f = 0; f < n; f++) {
      const u = n > 1 ? f / (n - 1) : 1;
      const x = b.x0 + (b.x1 - b.x0) * u;
      const y = b.y0 + (b.y1 - b.y0) * u - (b.arc ? 4 * b.arc * u * (1 - u) : 0);
      const { frames, fps } = ANIMS[b.anim];
      const i = b.anim === "jump" ? (u < 0.5 ? 0 : 1) : Math.floor((f / FPS) * fps) % frames;
      const img = await get(b.anim, i);
      shots.push(await sharp(bg).composite([{ input: img, left: Math.round(x - size / 2), top: Math.round(y - size * 0.9) }]).png().toBuffer());
    }
  }
  await writeFrames(path.join(tmp, "parkour"), shots);
  encode(path.join(tmp, "parkour"), FPS, path.join(mk("clips"), "kile-parkour-run.mp4"), path.join(mk("gifs"), "kile-parkour-run.gif"), 720);
  fs.writeFileSync(path.join(mk("stills"), "kile-parkour-midjump.png"), shots[Math.round((1.2 + 1.3 + 0.25 + 0.45) * FPS)]);
}

// ------------------------------------------------------------ outfits
async function outfits() {
  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const looks = [kile, ...STYLES.map((s) => ({ ...randomAvatar(s.id, rand), skin: kile.skin }))];
  const size = 300;
  const cols = 7;
  const rows = Math.ceil(looks.length / cols);
  const W = cols * size + 120, H = rows * (size + 20) + 120;
  const tiles = await Promise.all(looks.map((c) => frame(c, "idle", 0, size)));
  await sharp(background(W, H))
    .composite(tiles.map((t, i) => ({ input: t, left: 60 + (i % cols) * size, top: 60 + Math.floor(i / cols) * (size + 20) })))
    .png()
    .toFile(path.join(mk("stills"), "kile-outfit-lineup.png"));
  // Dress-up: a new outfit every half second while he dances.
  const S = 1080;
  const bg = await sharp(background(S, S)).png().toBuffer();
  const shots: Buffer[] = [];
  for (let k = 0; k < looks.length; k++) {
    for (let f = 0; f < 15; f++) {
      const i = Math.floor((f / FPS) * ANIMS.dance.fps + k) % ANIMS.dance.frames;
      shots.push(await sharp(bg).composite([{ input: await frame(looks[k], k % 2 ? "dance" : "wave", i, 1024), left: 28, top: 40 }]).png().toBuffer());
    }
  }
  await writeFrames(path.join(tmp, "dressup"), shots);
  encode(path.join(tmp, "dressup"), FPS, path.join(mk("clips"), "kile-outfit-dressup.mp4"), path.join(mk("gifs"), "kile-outfit-dressup.gif"));
  // A big still of Kile himself, transparent and on the brand background.
  const hero = await frame(kile, "wave", 1, 2048);
  fs.writeFileSync(path.join(mk("stills"), "kile-hero-transparent.png"), hero);
  await sharp(background(2400, 2400)).composite([{ input: hero, left: 176, top: 220 }]).png().toFile(path.join(mk("stills"), "kile-hero.png"));
}

(async () => {
  await perAnimation();
  await parkour();
  await outfits();
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log("done", out);
})();
