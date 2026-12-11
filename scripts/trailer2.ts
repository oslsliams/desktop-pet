// Kile trailer in a clean "Apple product video" style: soft white background with colour
// glows, short black headlines that reveal word by word, the app shown inside a MacBook,
// a bold blue feature section and a closing card with a download pill. Cut to a song
// (looped twice). Every frame is drawn here from Kile's own drawing code + screenshots.
// Usage: node trailer2.cjs <avatar.json> <song.mp3> <out.mp4> <w> <h> <footage-dir> <icon.png> <site-dir>
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import sharp from "sharp";
import ffmpeg from "ffmpeg-static";
import { ANIMS, AnimName, AvatarConfig, STYLES, avatarFrameSvg, randomAvatar, sanitizeAvatar } from "../src/shared/avatar";

const [avatarFile, song, outFile, wArg, hArg, footage, iconFile, siteDir] = process.argv.slice(2);
const W = Number(wArg), H = Number(hArg);
const P = H > W; // portrait
const U = Math.min(W, H) / 1080;
const FPS = 30;
// The song is extended without an audible loop: its 2-bar phrase (3.074 s) is repeated
// at the same spot in the bar, then it ends on its real ending (see song-extended.wav).
const DUR = 17.76;
const kile = sanitizeAvatar(JSON.parse(fs.readFileSync(avatarFile, "utf8")));

// Cuts on strong hits of the (extended) song.
const CUTS = [0, 1.65, 3.17, 4.71, 6.25, 7.78, 9.89, 12.4, 15.47];
const TICK = 0.1935; // hi-hat grid

const INK = "#1d1d1f", BLUE = "#2f4ae0";
const ease = (x: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3);
const back = (x: number) => { const c = 1.6; x = Math.min(1, Math.max(0, x)); return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2); };
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");

const cache = new Map<string, Promise<Buffer>>();
const memo = (k: string, make: () => Promise<Buffer>) => (cache.has(k) || cache.set(k, make()), cache.get(k)!);
const kileFrame = (c: AvatarConfig, anim: AnimName, i: number, size: number, key = "k") =>
  memo(`${key}:${anim}:${i}:${size}`, () => sharp(Buffer.from(avatarFrameSvg(c, anim, i)), { density: (72 * size) / 128 }).resize(size, size).png().toBuffer());
const animIndex = (anim: AnimName, t: number) => Math.floor(t * ANIMS[anim].fps) % ANIMS[anim].frames;
async function dims(b: Buffer) { const m = await sharp(b).metadata(); return { w: m.width!, h: m.height! }; }
type Layer = { input: Buffer; left: number; top: number };

// ------------------------------------------------------------------ backgrounds
const lightBg = () => memo("light", () => sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
  <defs>
    <radialGradient id="p" cx="1" cy="0" r="0.75"><stop offset="0" stop-color="#ffc9e3" stop-opacity=".9"/><stop offset="1" stop-color="#ffc9e3" stop-opacity="0"/></radialGradient>
    <radialGradient id="b" cx="0" cy="1" r="0.75"><stop offset="0" stop-color="#c7dbff" stop-opacity=".95"/><stop offset="1" stop-color="#c7dbff" stop-opacity="0"/></radialGradient>
  </defs>
  <rect width="${W}" height="${H}" fill="#fbfbfd"/><rect width="${W}" height="${H}" fill="url(#p)"/><rect width="${W}" height="${H}" fill="url(#b)"/></svg>`)).png().toBuffer());
const blueBg = () => memo("blue", () => sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
  <defs><radialGradient id="g" cx=".5" cy=".3" r=".8"><stop offset="0" stop-color="#4a63f0"/><stop offset="1" stop-color="${BLUE}"/></radialGradient></defs>
  <rect width="${W}" height="${H}" fill="url(#g)"/></svg>`)).png().toBuffer());

/** Headline that reveals word by word (fade in, the line rising slightly), like the reference. */
function headline(text: string, t: number, t0: number, y: number, size = 64, color = INK, step = 0.09) {
  const words = text.split(" ");
  const s = size * U;
  const rise = (1 - ease((t - t0) / 0.35)) * 16 * U;
  const spans = words.map((w, i) => {
    const p = ease((t - t0 - i * step) / 0.25);
    return `<tspan opacity="${p.toFixed(2)}">${esc(w)}${i < words.length - 1 ? " " : ""}</tspan>`;
  }).join("");
  return `<text x="${W / 2}" y="${(y + rise).toFixed(1)}" text-anchor="middle" font-family="SF Pro Display" font-weight="600" font-size="${s.toFixed(1)}" letter-spacing="${(-s * 0.02).toFixed(2)}" fill="${color}" xml:space="preserve">${spans}</text>`;
}
function plain(text: string, y: number, size: number, color: string, weight = 500, op = 1) {
  const s = size * U;
  return `<text x="${W / 2}" y="${y}" text-anchor="middle" font-family="SF Pro Display" font-weight="${weight}" font-size="${s.toFixed(1)}" letter-spacing="${(-s * 0.02).toFixed(2)}" fill="${color}" opacity="${op.toFixed(2)}">${esc(text)}</text>`;
}
const layer = (inner: string): Layer => ({ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${inner}</svg>`), left: 0, top: 0 });

// ------------------------------------------------------------------ the MacBook
// Screen is 16:10. The laptop is drawn around a screen of size sw × sh.
const SW = Math.round(W * (P ? 0.9 : 0.6));
const SH = Math.round((SW * 10) / 16);
function macbook(screen: Buffer, scale = 1) {
  return memo(`mac:${cache.size}:${Math.random()}`, async () => {
    const bez = Math.round(SW * 0.022), w = SW + bez * 2, h = SH + bez * 2;
    const baseH = Math.round(SW * 0.035), baseW = Math.round(w * 1.16);
    const cw = baseW, ch = h + baseH + Math.round(SW * 0.02);
    const frame = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${cw}" height="${ch}">
      <ellipse cx="${cw / 2}" cy="${h + baseH * 0.9}" rx="${baseW * 0.48}" ry="${baseH * 0.6}" fill="#000" opacity=".12"/>
      <rect x="${(cw - w) / 2}" y="0" width="${w}" height="${h}" rx="${bez * 1.6}" fill="#0d0d0f" stroke="#c9c9ce" stroke-width="${Math.max(2, bez * 0.25)}"/>
      <rect x="${cw / 2 - SW * 0.07}" y="${bez}" width="${SW * 0.14}" height="${bez * 1.1}" rx="${bez * 0.5}" fill="#0d0d0f"/>
      <path d="M0 ${h} h${cw} v${baseH * 0.55} q0 ${baseH * 0.45} -${baseH * 0.6} ${baseH * 0.45} h-${cw - baseH * 1.2} q-${baseH * 0.6} 0 -${baseH * 0.6} -${baseH * 0.45} z" fill="#d7d7dc"/>
      <rect x="${cw / 2 - cw * 0.08}" y="${h}" width="${cw * 0.16}" height="${baseH * 0.32}" rx="${baseH * 0.15}" fill="#bdbdc3"/>
    </svg>`);
    const r = Math.round(bez * 0.6);
    const mask = Buffer.from(`<svg width="${SW}" height="${SH}"><rect width="${SW}" height="${SH}" rx="${r}" fill="#fff"/></svg>`);
    const scr = await sharp(screen).resize(SW, SH).composite([{ input: mask, blend: "dest-in" }]).png().toBuffer();
    const notch = Buffer.from(`<svg width="${SW}" height="${SH}"><rect x="${SW / 2 - SW * 0.07}" y="-${bez}" width="${SW * 0.14}" height="${bez * 2}" rx="${bez * 0.5}" fill="#0d0d0f"/></svg>`);
    let img = await sharp(frame).composite([{ input: scr, left: (cw - w) / 2 + bez, top: bez }, { input: notch, left: (cw - w) / 2 + bez, top: bez }]).png().toBuffer();
    if (scale !== 1) img = await sharp(img).resize(Math.round(cw * scale)).png().toBuffer();
    return img;
  });
}

// ------------------------------------------------------------------ a desktop inside the screen
// Drawn at screen resolution. Kile and his windows live here.
type Win = { x: number; y: number; w: number; h: number; title?: string };
function desktopSvg(wins: Win[], extra = "") {
  const mb = SH * 0.035;
  const cards = wins.map((w) => `<g><rect x="${w.x}" y="${w.y + SH * 0.012}" width="${w.w}" height="${w.h}" rx="${SH * 0.018}" fill="#2a1250" opacity=".18"/>
    <rect x="${w.x}" y="${w.y}" width="${w.w}" height="${w.h}" rx="${SH * 0.018}" fill="#fff"/>
    <rect x="${w.x}" y="${w.y}" width="${w.w}" height="${SH * 0.05}" rx="${SH * 0.018}" fill="#f2f0f7"/><rect x="${w.x}" y="${w.y + SH * 0.03}" width="${w.w}" height="${SH * 0.02}" fill="#f2f0f7"/>
    <circle cx="${w.x + SH * 0.025}" cy="${w.y + SH * 0.025}" r="${SH * 0.008}" fill="#ff6b6b"/><circle cx="${w.x + SH * 0.05}" cy="${w.y + SH * 0.025}" r="${SH * 0.008}" fill="#ffc145"/><circle cx="${w.x + SH * 0.075}" cy="${w.y + SH * 0.025}" r="${SH * 0.008}" fill="#4cd187"/>
    ${w.title ? `<text x="${w.x + w.w / 2}" y="${w.y + SH * 0.032}" text-anchor="middle" font-family="SF Pro Display" font-weight="600" font-size="${SH * 0.022}" fill="#6b6475">${esc(w.title)}</text>` : ""}
    <rect x="${w.x + SH * 0.03}" y="${w.y + SH * 0.085}" width="${w.w * 0.55}" height="${SH * 0.016}" rx="${SH * 0.008}" fill="#e7e1f5"/>
    <rect x="${w.x + SH * 0.03}" y="${w.y + SH * 0.115}" width="${w.w * 0.4}" height="${SH * 0.016}" rx="${SH * 0.008}" fill="#e7e1f5"/>
    <rect x="${w.x + SH * 0.03}" y="${w.y + SH * 0.145}" width="${w.w * 0.48}" height="${SH * 0.016}" rx="${SH * 0.008}" fill="#e7e1f5"/></g>`).join("");
  const dockW = SW * 0.42, dockH = SH * 0.075, dx = (SW - dockW) / 2, dy = SH - dockH - SH * 0.015;
  const icons = ["#5ac8fa", "#ff9f0a", "#30d158", "#ff375f", "#bf5af2", "#ffd60a", "#64d2ff", "#8e8e93"].map((c, i) => `<rect x="${dx + SH * 0.012 + i * (dockW - SH * 0.024) / 8 + SH * 0.006}" y="${dy + SH * 0.01}" width="${(dockW - SH * 0.024) / 8 - SH * 0.012}" height="${dockH - SH * 0.02}" rx="${SH * 0.012}" fill="${c}"/>`).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${SW}" height="${SH}">
    <defs><linearGradient id="wp" x1="0" y1="0" x2="0.4" y2="1"><stop offset="0" stop-color="#7b6cf6"/><stop offset=".55" stop-color="#c58bf2"/><stop offset="1" stop-color="#ffa9c6"/></linearGradient></defs>
    <rect width="${SW}" height="${SH}" fill="url(#wp)"/>
    <circle cx="${SW * 0.2}" cy="${SH * 0.75}" r="${SH * 0.35}" fill="#fff" opacity=".08"/><circle cx="${SW * 0.85}" cy="${SH * 0.2}" r="${SH * 0.25}" fill="#fff" opacity=".08"/>
    <rect width="${SW}" height="${mb}" fill="#fff" opacity=".35"/>
    <text x="${SH * 0.03}" y="${mb * 0.72}" font-family="SF Pro Display" font-weight="700" font-size="${mb * 0.6}" fill="#1d1d1f"></text>
    <text x="${SW - SH * 0.03}" y="${mb * 0.72}" text-anchor="end" font-family="SF Pro Display" font-weight="500" font-size="${mb * 0.55}" fill="#1d1d1f">Fri 9:41 AM</text>
    ${cards}
    <rect x="${dx}" y="${dy}" width="${dockW}" height="${dockH}" rx="${SH * 0.022}" fill="#fff" opacity=".35"/>${icons}
    ${extra}</svg>`;
}
async function desktop(wins: Win[], kileLayers: Layer[], extra = "") {
  const base = await sharp(Buffer.from(desktopSvg(wins, extra))).png().toBuffer();
  const vis: Layer[] = [];
  for (const l of kileLayers) vis.push(...(await clip([l], SW, SH)));
  return sharp(base).composite(vis).png().toBuffer();
}
async function clip(layers: Layer[], cw = W, ch = H): Promise<Layer[]> {
  const out: Layer[] = [];
  for (const l of layers) {
    const d = await dims(l.input);
    const x0 = Math.max(0, l.left), y0 = Math.max(0, l.top), x1 = Math.min(cw, l.left + d.w), y1 = Math.min(ch, l.top + d.h);
    if (x1 <= x0 || y1 <= y0) continue;
    out.push(x0 === l.left && y0 === l.top && x1 - x0 === d.w && y1 - y0 === d.h ? l : { input: await sharp(l.input).extract({ left: x0 - l.left, top: y0 - l.top, width: x1 - x0, height: y1 - y0 }).png().toBuffer(), left: x0, top: y0 });
  }
  return out;
}
const stand = (buf: Buffer, size: number, x: number, feetY: number): Layer => ({ input: buf, left: Math.round(x - size / 2), top: Math.round(feetY - size * 0.9) });
async function centred(buf: Buffer, cx: number, cy: number): Promise<Layer> {
  const d = await dims(buf);
  return { input: buf, left: Math.round(cx - d.w / 2), top: Math.round(cy - d.h / 2) };
}
async function rounded(file: string, w: number, r = 22) {
  return memo(`r:${file}:${w}`, async () => {
    const img = sharp(file); const m = await img.metadata(); const h = Math.round((w * m.height!) / m.width!);
    const mask = Buffer.from(`<svg width="${w}" height="${h}"><rect width="${w}" height="${h}" rx="${r * U}" fill="#fff"/></svg>`);
    return img.resize(w, h).composite([{ input: mask, blend: "dest-in" }]).png().toBuffer();
  });
}

let seed = 11;
const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const looks: AvatarConfig[] = [kile, ...STYLES.map((s) => ({ ...randomAvatar(s.id, rand), skin: kile.skin }))];

// ------------------------------------------------------------------ shots
const headY = H * (P ? 0.2 : 0.12);
const macCY = H * (P ? 0.56 : 0.58);
const KS = Math.round(SH * 0.34); // Kile's size on the laptop screen

async function frameAt(t: number): Promise<Buffer> {
  const si = CUTS.filter((c) => c <= t).length - 1;
  const t0 = CUTS[si], lt = t - t0, len = (CUTS[si + 1] ?? DUR) - t0;
  let base = await lightBg();
  const layers: Layer[] = [];
  let svg = "";
  const push = 1 + 0.03 * (lt / len); // slow push-in on the laptop
  const winsA: Win[] = [{ x: SW * 0.08, y: SH * 0.5, w: SW * 0.34, h: SH * 0.36, title: "Notes" }, { x: SW * 0.55, y: SH * 0.3, w: SW * 0.36, h: SH * 0.5, title: "Photos" }];

  switch (si) {
    case 0: { // the problem
      svg += headline("Your desktop is a little lonely.", t, t0 + 0.05, headY, P ? 58 : 60);
      layers.push(await centred(await macbook(await desktop(winsA, []), push), W / 2, macCY));
      break;
    }
    case 1: { // Meet Kile.
      const p = back((lt - 0.2) / 0.4);
      const isz = Math.max(2, Math.round(120 * U * p));
      const s = (P ? 120 : 130) * U;
      const icon = await memo(`ic${isz}`, () => sharp(iconFile).resize(isz, isz).png().toBuffer());
      const gap = s * 0.35, wMeet = s * 2.3, wKile = s * 1.85;
      const total = wMeet + gap + 130 * U + gap + wKile;
      const x0 = W / 2 - total / 2;
      const op = ease(lt / 0.25);
      svg += `<text x="${x0}" y="${H / 2 + s * 0.35}" font-family="SF Pro Display" font-weight="600" font-size="${s}" letter-spacing="${-s * 0.03}" fill="${INK}" opacity="${op}">Meet</text>`;
      layers.push(await centred(icon, x0 + wMeet + gap + 65 * U, H / 2));
      const op2 = ease((lt - 0.35) / 0.25);
      svg += `<text x="${x0 + wMeet + gap * 2 + 130 * U}" y="${H / 2 + s * 0.35}" font-family="SF Pro Display" font-weight="600" font-size="${s}" letter-spacing="${-s * 0.03}" fill="${INK}" opacity="${op2}">Kile.</text>`;
      break;
    }
    case 2: { // parkour across the windows
      svg += headline("He runs your windows like a parkour course.", t, t0, headY, P ? 50 : 56);
      const a = winsA[0], b = winsA[1];
      const u = Math.min(1, lt / len);
      let k: Layer;
      if (u < 0.35) { // run along the Notes window
        const v = u / 0.35, x = a.x + a.w * 0.15 + a.w * 0.7 * v;
        k = stand(await kileFrame(kile, "run", animIndex("run", lt * 1.3), KS), KS, x, a.y);
      } else if (u < 0.7) { // jump up to Photos
        const v = (u - 0.35) / 0.35, x0 = a.x + a.w * 0.85, x1 = b.x + b.w * 0.25;
        const y = a.y + (b.y - a.y) * v - 4 * SH * 0.12 * v * (1 - v);
        k = stand(await kileFrame(kile, v < 0.08 ? "crouch" : "jump", v < 0.5 ? 0 : 1, KS), KS, x0 + (x1 - x0) * v, y);
      } else { // land and roll
        const v = (u - 0.7) / 0.3, x = b.x + b.w * 0.25 + b.w * 0.4 * ease(v);
        const anim: AnimName = v < 0.2 ? "land" : v < 0.75 ? "roll" : "happy";
        k = stand(await kileFrame(kile, anim, animIndex(anim, lt), KS), KS, x, b.y);
      }
      layers.push(await centred(await macbook(await desktop(winsA, [k]), push), W / 2, macCY));
      break;
    }
    case 3: { // design him: real Character Creator on screen, outfits swap on the hi-hats
      svg += headline("Design him your way.", t, t0, headY, P ? 58 : 60);
      const screen = await memo("creatorScreen", async () => {
        const shot = await rounded(path.join(footage, "app-screenshots", "kile-app-customize.png"), Math.round(SW * 0.62), 14);
        const base = await sharp(Buffer.from(desktopSvg([]))).png().toBuffer();
        const d = await dims(shot);
        return sharp(base).composite([{ input: shot, left: Math.round(SW * 0.06), top: Math.round(SH * 0.08 + (SH * 0.82 - d.h) / 2) }]).png().toBuffer();
      });
      const n = Math.floor(lt / TICK), look = looks[(n + 2) % looks.length];
      const k = await kileFrame(look, n % 2 ? "dance" : "wave", n % 4, Math.round(SH * 0.42), `look${(n + 2) % looks.length}`);
      const full = await sharp(screen).composite(await clip([stand(k, Math.round(SH * 0.42), SW * 0.84, SH * 0.88)], SW, SH)).png().toBuffer();
      layers.push(await centred(await macbook(full, push), W / 2, macCY));
      break;
    }
    case 4: { // file chores
      svg += headline("Drop a file on him. He converts it.", t, t0, headY, P ? 52 : 58);
      const b = winsA[1], x = b.x + b.w * 0.5;
      const u = Math.min(1, lt / 0.55);
      const anim: AnimName = lt < 0.5 ? "surprised" : lt < 1.1 ? "eating" : "happy";
      const k = stand(await kileFrame(kile, anim, animIndex(anim, lt), KS), KS, x, b.y);
      let extra = "";
      if (u < 1) {
        const fx = SW * 0.15 + (x - SW * 0.15) * ease(u), fy = SH * 0.2 + (b.y - KS * 0.45 - SH * 0.2) * ease(u);
        extra = `<g transform="translate(${fx} ${fy}) rotate(${-20 + 20 * u}) scale(${(SH / 600) * (1.3 - 0.5 * u)})"><rect x="-40" y="-52" width="80" height="104" rx="10" fill="#fff" stroke="#3b1f6b" stroke-width="4"/><path d="M12 -52 v26 h28" fill="#e4d9fb" stroke="#3b1f6b" stroke-width="4"/><text x="0" y="30" text-anchor="middle" font-family="SF Pro Display" font-weight="800" font-size="24" fill="#7c5cff">HEIC</text></g>`;
      }
      if (lt > 1.1) extra += `<g transform="translate(${x + KS * 0.45} ${b.y - KS * 0.85})"><rect x="0" y="0" width="${SH * 0.2}" height="${SH * 0.06}" rx="${SH * 0.03}" fill="#fff"/><text x="${SH * 0.1}" y="${SH * 0.04}" text-anchor="middle" font-family="SF Pro Display" font-weight="700" font-size="${SH * 0.028}" fill="#1d1d1f">photo.jpg ✓</text></g>`;
      layers.push(await centred(await macbook(await desktop(winsA, [k], extra), push), W / 2, macCY));
      break;
    }
    case 5: { // blue: what it isn't
      base = await blueBg();
      const lines = ["No account.", "No cloud.", "No price tag."];
      lines.forEach((l, i) => (svg += headline(l, t, t0 + i * 0.42, H * (P ? 0.4 : 0.36) + i * 110 * U, P ? 84 : 92, "#fff", 0.06)));
      const tiles = [["Offline", "#30d158"], ["Free", "#ffd60a"], ["Mac + Windows", "#64d2ff"]];
      const th = 120 * U, gap = 28 * U;
      const tws = tiles.map(([label]) => (100 + label.length * 21) * U);
      let tx = W / 2 - (tws.reduce((a, b) => a + b, 0) + gap * (tiles.length - 1)) / 2;
      tiles.forEach(([label, c], i) => {
        const tw = tws[i], x = tx;
        tx += tw + gap;
        const p = back((lt - 0.9 - i * 0.1) / 0.3);
        if (p <= 0) return;
        const y = H * (P ? 0.72 : 0.78) + (1 - p) * 40 * U;
        svg += `<g opacity="${Math.min(1, p)}"><rect x="${x}" y="${y}" width="${tw}" height="${th}" rx="${24 * U}" fill="#fff"/><circle cx="${x + 46 * U}" cy="${y + th / 2}" r="${16 * U}" fill="${c}"/><text x="${x + 76 * U}" y="${y + th / 2 + 14 * U}" font-family="SF Pro Display" font-weight="600" font-size="${38 * U}" fill="${INK}">${label}</text></g>`;
      });
      break;
    }
    case 6: { // chat, on-device
      base = await blueBg();
      svg += headline("Talk to him. It all stays on your Mac.", t, t0, headY, P ? 50 : 56, "#fff");
      const chat = await rounded(path.join(footage, "app-screenshots", "kile-app-chat.png"), Math.round(W * (P ? 0.6 : 0.26)), 26);
      const d = await dims(chat);
      const y = H * (P ? 0.3 : 0.24) + (1 - ease(lt / 0.35)) * 60 * U;
      layers.push({ input: chat, left: Math.round(W * (P ? 0.34 : 0.5)), top: Math.round(y) });
      const size = Math.round((P ? 520 : 560) * U);
      layers.push(stand(await kileFrame(kile, "talk", animIndex("talk", lt), size), size, W * (P ? 0.26 : 0.36), Math.min(H * 0.98, y + d.h)));
      break;
    }
    case 7: { // the website, scrolling, on the laptop
      svg += headline("Download him at unseeninteractive.org", t, t0, headY, P ? 48 : 56);
      const files = fs.readdirSync(siteDir).filter((f) => /^s\d+\.png$/.test(f)).sort();
      const scrollTo = 20; // the hero down to the playground
      const u = Math.min(1, Math.max(0, (lt - 0.9) / 1.6));
      const idx = Math.round(ease(u) * scrollTo);
      const page = await memo(`page${idx}`, () => sharp(path.join(siteDir, files[idx])).resize(SW, SH, { fit: "cover", position: "top" }).png().toBuffer());
      // A browser bar on top of the page.
      const mb = SH * 0.035, bar = mb + SH * 0.06, b0 = mb, bh = SH * 0.06;
      const chrome = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${SW}" height="${SH}"><rect width="${SW}" height="${mb}" fill="#000"/>
        <text x="${SW - SH * 0.03}" y="${mb * 0.72}" text-anchor="end" font-family="SF Pro Display" font-weight="500" font-size="${mb * 0.55}" fill="#fff">Fri 9:41 AM</text>
        <rect y="${b0}" width="${SW}" height="${bh}" fill="#1c1b22"/>
        <circle cx="${bh * 0.5}" cy="${b0 + bh / 2}" r="${bh * 0.13}" fill="#ff6b6b"/><circle cx="${bh * 0.85}" cy="${b0 + bh / 2}" r="${bh * 0.13}" fill="#ffc145"/><circle cx="${bh * 1.2}" cy="${b0 + bh / 2}" r="${bh * 0.13}" fill="#4cd187"/>
        <rect x="${SW * 0.3}" y="${b0 + bh * 0.2}" width="${SW * 0.4}" height="${bh * 0.6}" rx="${bh * 0.3}" fill="#2c2b33"/>
        <text x="${SW / 2}" y="${b0 + bh * 0.62}" text-anchor="middle" font-family="SF Pro Display" font-weight="500" font-size="${bh * 0.36}" fill="#d6d3e0">unseeninteractive.org/projects/kile</text></svg>`);
      const pageShift = await sharp(page).extract({ left: 0, top: 0, width: SW, height: Math.round(SH - bar) }).png().toBuffer();
      const screen = await sharp({ create: { width: SW, height: SH, channels: 4, background: "#0b0a10" } }).composite([{ input: pageShift, left: 0, top: Math.round(bar) }, { input: chrome, left: 0, top: 0 }]).png().toBuffer();
      layers.push(await centred(await macbook(screen, push), W / 2, macCY));
      break;
    }
    default: { // closing card
      const p = back(lt / 0.45);
      const isz = Math.max(2, Math.round(150 * U * p));
      const icon = await memo(`ic${isz}`, () => sharp(iconFile).resize(isz, isz).png().toBuffer());
      const s = 120 * U;
      const cy = H * (P ? 0.42 : 0.4);
      const op = ease((lt - 0.15) / 0.3);
      // icon + "Kile." side by side, centred together
      const wName = s * 2.05, gap = 26 * U, total = 150 * U + gap + wName, x0 = W / 2 - total / 2;
      layers.push(await centred(icon, x0 + 75 * U, cy));
      svg += `<text x="${x0 + 150 * U + gap}" y="${cy + s * 0.35}" font-family="SF Pro Display" font-weight="600" font-size="${s}" letter-spacing="${-s * 0.03}" fill="${INK}" opacity="${op}">Kile.</text>`;
      svg += plain("Your new desktop buddy.", cy + 160 * U, 54, INK, 600, ease((lt - 0.35) / 0.3));
      svg += plain("Free · Mac & Windows · No account", cy + 225 * U, 30, "#6e6e73", 500, ease((lt - 0.5) / 0.3));
      const op3 = ease((lt - 0.65) / 0.3);
      const pw = 560 * U, ph = 74 * U, py = cy + 285 * U;
      svg += `<g opacity="${op3}"><rect x="${W / 2 - pw / 2}" y="${py}" width="${pw}" height="${ph}" rx="${ph / 2}" fill="${INK}"/>
        <text x="${W / 2}" y="${py + ph * 0.64}" text-anchor="middle" font-family="SF Pro Display" font-weight="600" font-size="${30 * U}" fill="#fff">Download at unseeninteractive.org</text></g>`;
    }
  }

  const fade = Math.max(0, (t - (DUR - 0.5)) / 0.5);
  if (fade > 0) svg += `<rect width="${W}" height="${H}" fill="#fbfbfd" opacity="${Math.min(1, fade).toFixed(2)}"/>`;
  if (svg) layers.push(layer(svg));
  let img = await sharp(base).composite(await clip(layers)).png().toBuffer();
  // A small zoom punch on each cut keeps it on the beat without looking busy.
  const punch = 1 + 0.025 * Math.max(0, 1 - lt / 0.2);
  if (punch > 1.001) {
    const zw = Math.round(W * punch), zh = Math.round(H * punch);
    img = await sharp(img).resize(zw, zh).extract({ left: Math.round((zw - W) / 2), top: Math.round((zh - H) / 2), width: W, height: H }).png().toBuffer();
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
    if (f % 60 === 0) process.stdout.write(`${f}/${total} `);
    if (cache.size > 400) for (const k of [...cache.keys()]) if (k.startsWith("mac:")) cache.delete(k); // laptops are per-frame
  }
  execFileSync(ffmpeg!, ["-y", "-loglevel", "error", "-framerate", String(FPS), "-i", path.join(dir, "%04d.png"), "-i", song,
    "-filter_complex", `[1:a]atrim=0:${DUR}[a]`, "-map", "0:v", "-map", "[a]",
    "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "17", "-preset", "slow", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", outFile]);
  fs.rmSync(dir, { recursive: true, force: true });
  console.log("\ndone", outFile);
})();
