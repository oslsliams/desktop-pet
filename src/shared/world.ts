// Expeditions: zones, trip lengths, loot rolls and postcard stories.
// Pure functions with an injectable random source so they can be tested.
import { ITEMS, Item } from "./progress";

export interface Zone {
  id: string;
  name: string;
  emoji: string;
  level: number; // unlocks at this level
  blurb: string;
  colors: [string, string]; // card gradient
  items: string[]; // item ids found here
  sights: string[]; // story bits
  locals: string[];
}

export const ZONES: Zone[] = [
  {
    id: "meadow", name: "Sunny Meadow", emoji: "🌼", level: 1, colors: ["#d8f3dc", "#95d5b2"],
    blurb: "Tall grass, sleepy bees and a pond full of skipping stones.",
    items: ["pebble", "leaf", "flower", "feather", "cookie", "button", "kite", "dice"],
    sights: ["chased a butterfly for ages", "napped under a dandelion", "skipped stones across the pond", "rolled down a hill"],
    locals: ["a busy bee", "a shy rabbit", "a grumpy frog", "a family of ducks"],
  },
  {
    id: "woods", name: "Whisper Woods", emoji: "🌲", level: 2, colors: ["#b7e4c7", "#40916c"],
    blurb: "Old trees that hum when the wind blows. Mushrooms everywhere.",
    items: ["acorn", "mushroom", "leaf", "feather", "key", "map", "compass"],
    sights: ["followed a trail of glowing mushrooms", "climbed the tallest tree", "found a hollow log with a tiny door", "got lost (on purpose)"],
    locals: ["a sleepy turtle", "a chatty owl", "a very old snail", "a fox with a scarf"],
  },
  {
    id: "caves", name: "Crystal Caves", emoji: "💎", level: 4, colors: ["#e0c3fc", "#8e7dbe"],
    blurb: "Echoes, glittering walls and something that hums in the dark.",
    items: ["gem", "marble", "pebble", "key", "snowglobe", "meteor", "button"],
    sights: ["sang to hear the echo", "slid down a crystal slide", "found a lake that glows", "counted the stalactites (lost count)"],
    locals: ["a polite bat", "a rock that might be alive", "a lost miner's cat", "a glowworm choir"],
  },
  {
    id: "clouds", name: "Cloud Isles", emoji: "☁️", level: 6, colors: ["#e3f2fd", "#90caf9"],
    blurb: "Floating islands, warm wind and very soft ground.",
    items: ["feather", "kite", "rocket", "telescope", "bottle", "rainbow", "camera"],
    sights: ["bounced from cloud to cloud", "rode a gust of wind", "had a picnic on a rainbow", "watched the sunrise from above"],
    locals: ["a sky whale", "a kite with opinions", "a lighthouse keeper on a cloud", "a flock of paper birds"],
  },
  {
    id: "peaks", name: "Ember Peaks", emoji: "🌋", level: 8, colors: ["#ffd6a5", "#f4845f"],
    blurb: "Warm rocks, hot springs and toasted marshmallows.",
    items: ["meteor", "trophy", "gem", "cassette", "dice", "map", "star"],
    sights: ["soaked in a hot spring", "toasted marshmallows on a lava rock", "climbed to the very top", "surfed down an ash slope"],
    locals: ["a lizard in sunglasses", "a mountain goat", "a dragon who just wants to nap", "a friendly fire spirit"],
  },
  {
    id: "shore", name: "Starfall Shore", emoji: "🌠", level: 10, colors: ["#cdb4db", "#3d348b"],
    blurb: "A beach where stars wash up at night. Magic, probably.",
    items: ["star", "shell", "bottle", "rainbow", "telescope", "gem"],
    sights: ["collected fallen stars", "built a sandcastle palace", "swam with glowing fish", "made a wish on a shooting star"],
    locals: ["a crab with a tiny hat", "a sea turtle", "a mermaid's lost cat", "the moon (it said hi)"],
  },
];

export interface TripLength { id: string; label: string; minutes: number; rolls: number; rareBoost: number; xp: number }
export const LENGTHS: TripLength[] = [
  { id: "stroll", label: "Quick stroll", minutes: 15, rolls: 1, rareBoost: 0, xp: 15 },
  { id: "trip", label: "Day trip", minutes: 60, rolls: 2, rareBoost: 0.15, xp: 40 },
  { id: "journey", label: "Journey", minutes: 240, rolls: 4, rareBoost: 0.35, xp: 110 },
  { id: "overnight", label: "Overnight", minutes: 480, rolls: 6, rareBoost: 0.55, xp: 200 },
];

export type Rarity = "common" | "uncommon" | "rare" | "legendary";
export const RARITY_ORDER: Rarity[] = ["common", "uncommon", "rare", "legendary"];

export interface ExpeditionResult { items: Item[]; xp: number; story: string }

const pick = <T,>(a: T[], rand: () => number) => a[Math.floor(rand() * a.length) % a.length];

/** Weighted rarity: later zones and longer trips push towards rarer finds. */
function rollRarity(boost: number, zoneTier: number, rand: () => number): Rarity {
  const r = rand();
  const legendary = 0.01 + 0.03 * boost + 0.006 * zoneTier;
  const rare = legendary + 0.07 + 0.12 * boost + 0.015 * zoneTier;
  const uncommon = rare + 0.25 + 0.1 * boost;
  return r < legendary ? "legendary" : r < rare ? "rare" : r < uncommon ? "uncommon" : "common";
}

export function rollExpedition(zoneId: string, lengthId: string, rand: () => number = Math.random, fraction = 1): ExpeditionResult {
  const zone = ZONES.find((z) => z.id === zoneId) ?? ZONES[0];
  const len = LENGTHS.find((l) => l.id === lengthId) ?? LENGTHS[0];
  const tier = ZONES.indexOf(zone);
  const pool = ITEMS.filter((i) => zone.items.includes(i.id));
  const rolls = Math.max(fraction >= 1 ? 1 : 0, Math.round(len.rolls * fraction));
  const items: Item[] = [];
  for (let k = 0; k < rolls; k++) {
    const want = rollRarity(len.rareBoost, tier, rand);
    // Best match at or below the rolled rarity (zones don't have every rarity).
    const idx = RARITY_ORDER.indexOf(want);
    let found: Item | undefined;
    for (let r = idx; r >= 0 && !found; r--) {
      const tierItems = pool.filter((i) => i.rarity === RARITY_ORDER[r]);
      if (tierItems.length) found = pick(tierItems, rand);
    }
    items.push(found ?? pick(pool, rand));
  }
  const story = postcard(zone, items, rand);
  return { items, xp: Math.round(len.xp * Math.max(0.25, fraction)), story };
}

/** A short, generated postcard for the trip. */
export function postcard(zone: Zone, items: Item[], rand: () => number = Math.random): string {
  const sight = pick(zone.sights, rand);
  const local = pick(zone.locals, rand);
  const gift = items[0];
  const trade = pick(["traded a cookie with", "had tea with", "played tag with", "shared a snack with", "got directions from"], rand);
  let s = `In ${zone.name}, I ${sight} and ${trade} ${local}.`;
  if (gift) s += ` I brought you a ${gift.name.toLowerCase()}.`;
  return s;
}
