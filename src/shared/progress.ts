// Progress rules: XP and levels, unlockable hats, adventure items,
// achievements and a forgiving daily streak. Pure functions, no Electron,
// shared by the main process and the Backpack screen.

// ---------- XP & levels ----------
// Level n starts at 50·(n−1)² XP: 2 → 50, 3 → 200, 4 → 450, 5 → 800 …
export const xpForLevel = (level: number) => 50 * (level - 1) ** 2;
export const levelFor = (xp: number) => Math.floor(Math.sqrt(Math.max(0, xp) / 50)) + 1;
export function levelProgress(xp: number) {
  const level = levelFor(xp);
  const from = xpForLevel(level);
  const to = xpForLevel(level + 1);
  return { level, into: xp - from, needed: to - from, pct: (xp - from) / (to - from) };
}

export const XP = {
  trick: (files: number) => Math.min(50, 10 + 2 * files),
  tidy: 15,
  suggestionBonus: 5,
  focusPerMinute: 2,
  pet: 1,
  petDailyCap: 10,
  teach: 25,
};

// ---------- hats ----------
export interface Hat { id: string; name: string; level: number }
export const HATS: Hat[] = [
  { id: "sprout", name: "Little Sprout", level: 2 },
  { id: "party", name: "Party Hat", level: 3 },
  { id: "flower", name: "Flower Crown", level: 4 },
  { id: "propeller", name: "Propeller Cap", level: 5 },
  { id: "chef", name: "Chef Hat", level: 6 },
  { id: "headphones", name: "Headphones", level: 7 },
  { id: "tophat", name: "Top Hat", level: 8 },
  { id: "cowboy", name: "Cowboy Hat", level: 9 },
  { id: "wizard", name: "Wizard Hat", level: 10 },
  { id: "halo", name: "Halo", level: 12 },
  { id: "crown", name: "Golden Crown", level: 15 },
  { id: "astronaut", name: "Space Helmet", level: 20 },
];
export const unlockedHats = (xp: number) => HATS.filter((h) => levelFor(xp) >= h.level);

// ---------- adventure items ----------
export type Rarity = "common" | "uncommon" | "rare" | "legendary";
export interface Item { id: string; name: string; emoji: string; rarity: Rarity }
export const ITEMS: Item[] = [
  { id: "pebble", name: "Smooth Pebble", emoji: "🪨", rarity: "common" },
  { id: "leaf", name: "Crunchy Leaf", emoji: "🍂", rarity: "common" },
  { id: "acorn", name: "Acorn", emoji: "🌰", rarity: "common" },
  { id: "feather", name: "Feather", emoji: "🪶", rarity: "common" },
  { id: "shell", name: "Seashell", emoji: "🐚", rarity: "common" },
  { id: "mushroom", name: "Mushroom", emoji: "🍄", rarity: "common" },
  { id: "flower", name: "Wildflower", emoji: "🌼", rarity: "common" },
  { id: "button", name: "Lost Button", emoji: "🔘", rarity: "common" },
  { id: "cookie", name: "Cookie", emoji: "🍪", rarity: "common" },
  { id: "paperclip", name: "Paperclip", emoji: "📎", rarity: "common" },
  { id: "marble", name: "Marble", emoji: "🔮", rarity: "uncommon" },
  { id: "key", name: "Old Key", emoji: "🗝️", rarity: "uncommon" },
  { id: "map", name: "Torn Map", emoji: "🗺️", rarity: "uncommon" },
  { id: "compass", name: "Compass", emoji: "🧭", rarity: "uncommon" },
  { id: "kite", name: "Tiny Kite", emoji: "🪁", rarity: "uncommon" },
  { id: "dice", name: "Lucky Die", emoji: "🎲", rarity: "uncommon" },
  { id: "cassette", name: "Mixtape", emoji: "📼", rarity: "uncommon" },
  { id: "snowglobe", name: "Snow Globe", emoji: "❄️", rarity: "uncommon" },
  { id: "camera", name: "Old Camera", emoji: "📷", rarity: "uncommon" },
  { id: "gem", name: "Blue Gem", emoji: "💎", rarity: "rare" },
  { id: "telescope", name: "Telescope", emoji: "🔭", rarity: "rare" },
  { id: "bottle", name: "Message in a Bottle", emoji: "🍾", rarity: "rare" },
  { id: "trophy", name: "Tiny Trophy", emoji: "🏆", rarity: "rare" },
  { id: "rocket", name: "Toy Rocket", emoji: "🚀", rarity: "rare" },
  { id: "meteor", name: "Meteorite", emoji: "☄️", rarity: "rare" },
  { id: "star", name: "Fallen Star", emoji: "🌟", rarity: "legendary" },
  { id: "rainbow", name: "Bottled Rainbow", emoji: "🌈", rarity: "legendary" },
];
export const RARITY_COLORS: Record<Rarity, string> = { common: "#8a8f98", uncommon: "#2f9e44", rare: "#1c7ed6", legendary: "#e8a800" };

/** Longer focus sessions give better odds. `rand` is injectable for tests. */
export function rollItem(focusMinutes: number, rand: () => number = Math.random): Item {
  const boost = Math.min(focusMinutes, 60) / 60; // 0..1
  const r = rand();
  const legendary = 0.01 + 0.03 * boost;
  const rare = legendary + 0.06 + 0.1 * boost;
  const uncommon = rare + 0.25 + 0.1 * boost;
  const rarity: Rarity = r < legendary ? "legendary" : r < rare ? "rare" : r < uncommon ? "uncommon" : "common";
  const pool = ITEMS.filter((i) => i.rarity === rarity);
  return pool[Math.floor(rand() * pool.length) % pool.length];
}

// ---------- achievements ----------
export interface StatsLike {
  files: number; tricks: number; bytesSaved: number; focusMinutes: number; adventures: number; tidied: number; taught: number; pets: number;
  eaten?: number; expeditions?: number;
}
export interface Achievement { id: string; name: string; desc: string; emoji: string; test: (s: StatsLike, streakBest: number, items: number) => boolean }
const MB = 1024 * 1024;
export const ACHIEVEMENTS: Achievement[] = [
  { id: "first-trick", name: "First Bite", desc: "Run your first trick", emoji: "🍽️", test: (s) => s.tricks >= 1 },
  { id: "files-100", name: "Hungry", desc: "Process 100 files", emoji: "🍔", test: (s) => s.files >= 100 },
  { id: "files-1000", name: "Bottomless", desc: "Process 1,000 files", emoji: "🕳️", test: (s) => s.files >= 1000 },
  { id: "saved-100mb", name: "Space Maker", desc: "Save 100 MB by compressing", emoji: "📦", test: (s) => s.bytesSaved >= 100 * MB },
  { id: "saved-1gb", name: "Gigasaver", desc: "Save 1 GB by compressing", emoji: "🗜️", test: (s) => s.bytesSaved >= 1024 * MB },
  { id: "tidy-1", name: "Neat Freak", desc: "Tidy a folder", emoji: "🧹", test: (s) => s.tidied >= 1 },
  { id: "teach-1", name: "Teacher", desc: "Teach a trick", emoji: "🎓", test: (s) => s.taught >= 1 },
  { id: "teach-5", name: "Professor", desc: "Teach 5 tricks", emoji: "📚", test: (s) => s.taught >= 5 },
  { id: "focus-60", name: "In the Zone", desc: "Focus for 60 minutes in total", emoji: "🎯", test: (s) => s.focusMinutes >= 60 },
  { id: "focus-600", name: "Deep Diver", desc: "Focus for 10 hours in total", emoji: "🤿", test: (s) => s.focusMinutes >= 600 },
  { id: "adventure-1", name: "Explorer", desc: "Send your pet on an adventure", emoji: "🧭", test: (s) => s.adventures >= 1 },
  { id: "collect-10", name: "Collector", desc: "Find 10 different items", emoji: "🎒", test: (_s, _b, items) => items >= 10 },
  { id: "collect-all", name: "Completionist", desc: "Find every item", emoji: "👑", test: (_s, _b, items) => items >= ITEMS.length },
  { id: "streak-7", name: "Week Buddy", desc: "Reach a 7-day streak", emoji: "🔥", test: (_s, best) => best >= 7 },
  { id: "streak-30", name: "Best Friends", desc: "Reach a 30-day streak", emoji: "💞", test: (_s, best) => best >= 30 },
  { id: "pets-50", name: "Good Pet", desc: "Pet your pet 50 times", emoji: "🤲", test: (s) => s.pets >= 50 },
  { id: "eat-50", name: "Bottomless Tummy", desc: "Feed 50 snacks", emoji: "🍽️", test: (s) => (s.eaten ?? 0) >= 50 },
  { id: "explore-10", name: "World Traveller", desc: "Finish 10 expeditions", emoji: "🗺️", test: (s) => (s.expeditions ?? 0) >= 10 },
];

// ---------- streak ----------
export const dayKey = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);

export interface Streak { count: number; lastDay: string | null; best: number; freezes: number }
export type StreakEvent = "same-day" | "continued" | "froze" | "restarted" | "started";

/**
 * Record activity today. Missed days use up streak freezes (earned one per
 * 7-day milestone, max 3) instead of resetting; if none are left the streak
 * quietly restarts. No guilt, no punishment.
 */
export function bumpStreak(s: Streak, today = dayKey()): { streak: Streak; event: StreakEvent; usedFreezes: number } {
  if (!s.lastDay) return { streak: { ...s, count: 1, lastDay: today, best: Math.max(s.best, 1) }, event: "started", usedFreezes: 0 };
  const gap = daysBetween(s.lastDay, today);
  if (gap <= 0) return { streak: s, event: "same-day", usedFreezes: 0 };
  const missed = gap - 1;
  let { count, freezes } = s;
  let event: StreakEvent = "continued";
  let used = 0;
  if (missed > 0 && missed <= freezes) {
    freezes -= missed;
    used = missed;
    event = "froze";
    count += 1;
  } else if (missed > 0) {
    count = 1;
    event = "restarted";
  } else {
    count += 1;
  }
  if (count > 0 && count % 7 === 0) freezes = Math.min(3, freezes + 1);
  return { streak: { count, lastDay: today, best: Math.max(s.best, count), freezes }, event, usedFreezes: used };
}
