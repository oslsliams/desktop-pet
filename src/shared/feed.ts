// Feed the pet: what each file "tastes" like, how full he gets, and which files
// on your Desktop/Downloads look like snacks (likely junk). Pure functions.
// Eating never deletes anything: files go to the pet's tummy, can be spat back
// out, and only after a while move to the system Trash.

export interface Food { id: string; emoji: string; name: string; fill: number }

export const FOODS: Record<string, Food> = {
  cookie: { id: "cookie", emoji: "🍪", name: "screenshot cookie", fill: 4 },
  berries: { id: "berries", emoji: "🍓", name: "photo berries", fill: 6 },
  pizza: { id: "pizza", emoji: "🍕", name: "video pizza", fill: 14 },
  candy: { id: "candy", emoji: "🍬", name: "audio candy", fill: 5 },
  sandwich: { id: "sandwich", emoji: "🥪", name: "document sandwich", fill: 6 },
  watermelon: { id: "watermelon", emoji: "🍉", name: "installer watermelon", fill: 18 },
  noodles: { id: "noodles", emoji: "🍜", name: "code noodles", fill: 5 },
  onigiri: { id: "onigiri", emoji: "🍙", name: "mystery rice ball", fill: 4 },
};

const EXT = (name: string) => (/\.([^./\\]+)$/.exec(name)?.[1] ?? "").toLowerCase();
const IMG = ["png", "jpg", "jpeg", "heic", "webp", "gif", "bmp", "tiff", "avif"];
const VID = ["mp4", "mov", "m4v", "webm", "mkv", "avi"];
const AUD = ["mp3", "wav", "m4a", "aac", "flac", "ogg"];
const DOC = ["pdf", "doc", "docx", "txt", "rtf", "md", "pages", "xls", "xlsx", "csv", "ppt", "pptx", "key", "numbers", "epub"];
const BIG = ["dmg", "pkg", "exe", "msi", "zip", "rar", "7z", "tar", "gz", "iso", "appimage"];
const CODE = ["js", "ts", "py", "json", "html", "css", "java", "c", "cpp", "rs", "go", "sh"];
export const SCREENSHOT = /^(screenshot|screen shot|screen recording|capture d’écran|bildschirmfoto|schermata|captura de pantalla)/i;

/** Big files make big meals (up to 2× the base). */
export function foodFor(name: string, size: number): Food & { fill: number } {
  const ext = EXT(name);
  const base = SCREENSHOT.test(name) ? FOODS.cookie
    : IMG.includes(ext) ? FOODS.berries
    : VID.includes(ext) ? FOODS.pizza
    : AUD.includes(ext) ? FOODS.candy
    : DOC.includes(ext) ? FOODS.sandwich
    : BIG.includes(ext) ? FOODS.watermelon
    : CODE.includes(ext) ? FOODS.noodles
    : FOODS.onigiri;
  const mb = size / (1024 * 1024);
  const scale = 1 + Math.min(1, Math.log10(1 + mb) / 3);
  return { ...base, fill: Math.round(base.fill * scale) };
}

// ---------------------------------------------------------------- fullness

export const FULL = 100;
/** Points of fullness lost per minute. He gets peckish again in about an hour. */
export const DIGEST_PER_MIN = 1.5;

export function fullnessNow(value: number, updatedAt: number, now = Date.now()) {
  return Math.max(0, value - ((now - updatedAt) / 60_000) * DIGEST_PER_MIN);
}

export function hungerLabel(f: number) {
  return f >= 95 ? "stuffed" : f >= 70 ? "full" : f >= 35 ? "content" : f >= 10 ? "peckish" : "hungry";
}

/** A different favourite food every day (stable for the whole day). */
export function favoriteFood(day: string): Food {
  let h = 0;
  for (const c of day) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const list = Object.values(FOODS);
  return list[h % list.length];
}

// ---------------------------------------------------------------- snack finder

export interface FileInfo { path: string; name: string; dir: string; size: number; mtimeMs: number }
export interface Snack extends FileInfo { reason: string; food: Food }

const DAY = 86_400_000;
const PARTIAL = ["crdownload", "download", "part", "partial", "opdownload"];

/** Likely-junk files, with a plain-English reason for each. */
export function findSnacks(files: FileInfo[], now = Date.now()): Snack[] {
  const byName = new Map(files.map((f) => [`${f.dir}/${f.name}`.toLowerCase(), f]));
  const out: Snack[] = [];
  for (const f of files) {
    if (f.name.startsWith(".")) continue;
    const ext = EXT(f.name);
    const age = now - f.mtimeMs;
    let reason: string | null = null;
    if (SCREENSHOT.test(f.name) && age > 7 * DAY) reason = `old screenshot (${Math.floor(age / DAY)} days)`;
    else if (PARTIAL.includes(ext) && age > DAY) reason = "unfinished download";
    else if (f.size === 0) reason = "empty file";
    else if (["dmg", "pkg", "exe", "msi"].includes(ext) && age > 3 * DAY) reason = "installer you probably already used";
    else {
      // "photo (1).jpg" next to an identical "photo.jpg" (same size) → duplicate download.
      const m = /^(.*) \((\d+)\)(\.[^.]+)?$/.exec(f.name);
      if (m) {
        const original = byName.get(`${f.dir}/${m[1]}${m[3] ?? ""}`.toLowerCase());
        if (original && original.size === f.size) reason = `duplicate of ${original.name}`;
      }
    }
    if (reason) out.push({ ...f, reason, food: foodFor(f.name, f.size) });
  }
  return out.sort((a, b) => b.size - a.size);
}
