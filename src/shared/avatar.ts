// Character creator: builds a chibi pet (the pet's body shape) from parts.
// Pure string-building SVG, shared by the Character Creator (live preview)
// and the main process (renders the sprite sheet with sharp).
//
// Every part is an original, generic design (streetwear, Y2K, kawaii, goth,
// cottagecore, fantasy, techwear …). Nothing is tied to any one series.

import { RUNNER_ANIMS, runnerPose, runnerEffect, posedPoint, SPIN_CENTRE } from "./moves";

export const ANIMS = {
  idle: { frames: 4, fps: 4 },
  walk: { frames: 4, fps: 8 },
  sleep: { frames: 2, fps: 1.5 },
  happy: { frames: 4, fps: 8 },
  confused: { frames: 2, fps: 3 },
  eating: { frames: 4, fps: 8 },
  fall: { frames: 2, fps: 8 },
  held: { frames: 2, fps: 4 },
  sit: { frames: 2, fps: 1.2 },
  dangle: { frames: 4, fps: 3 },
  climb: { frames: 4, fps: 6 },
  wave: { frames: 4, fps: 6 },
  yawn: { frames: 4, fps: 3 },
  dance: { frames: 4, fps: 6 },
  look: { frames: 4, fps: 1.5 },
  surprised: { frames: 2, fps: 4 },
  // Personality: chat, affection, idle fidgets, reactions.
  think: { frames: 4, fps: 3 },
  talk: { frames: 4, fps: 6 },
  love: { frames: 4, fps: 4 },
  stretch: { frames: 4, fps: 3 },
  sneeze: { frames: 4, fps: 4 },
  laugh: { frames: 4, fps: 7 },
  dizzy: { frames: 4, fps: 5 },
  snap: { frames: 4, fps: 4 },
  ...RUNNER_ANIMS,
} as const;
export type AnimName = keyof typeof ANIMS;

// ================================================================ styles

export const STYLES = [
  { id: "streetwear", label: "Streetwear", emoji: "🧢" },
  { id: "y2k", label: "Y2K", emoji: "💿" },
  { id: "kawaii", label: "Kawaii", emoji: "🎀" },
  { id: "goth", label: "Goth & emo", emoji: "🖤" },
  { id: "cottagecore", label: "Cottagecore", emoji: "🌼" },
  { id: "fantasy", label: "Fantasy", emoji: "🪄" },
  { id: "techwear", label: "Techwear", emoji: "🛰️" },
  { id: "sporty", label: "Sporty", emoji: "🏀" },
  { id: "academia", label: "Dark academia", emoji: "📚" },
  { id: "cozy", label: "Cozy", emoji: "☕" },
  { id: "coquette", label: "Coquette", emoji: "🩰" },
  { id: "preppy", label: "Preppy", emoji: "🎾" },
] as const;
export type Style = (typeof STYLES)[number]["id"];
export interface Opt { id: string; label: string; tags?: readonly Style[] }

const o = (id: string, label: string, ...tags: Style[]): Opt => ({ id, label, tags });

// ================================================================ palettes

export const SKIN_TONES = ["#ffe9dc", "#ffdcbf", "#f5d0b0", "#e8bd96", "#d6a074", "#c68b5e", "#9a6440", "#7a4a2c", "#5a3520", "#cfe8ff", "#d8f5d0", "#e9dcff"];
export const HAIR_COLORS = ["#16110f", "#2a1d1a", "#4a2e22", "#8a5a3b", "#c8642d", "#e9c46a", "#f6e7b0", "#f1f1f1", "#a7a9be", "#ff8fc7", "#ffb3d9", "#e63946", "#9d0208", "#2ec4b6", "#4cc9f0", "#4361ee", "#7b2cbf", "#c77dff", "#06d6a0", "#80ed99"];
export const EYE_COLORS = ["#3a2a24", "#6f4e37", "#1d5fa8", "#4cc9f0", "#2a9d5c", "#80ed99", "#7b2cbf", "#e63946", "#ff8fc7", "#f4a261", "#ffd166", "#6c757d"];
export const CLOTH_COLORS = ["#f8f9fa", "#dee2e6", "#6c757d", "#343a40", "#111111", "#3b2f2b", "#8b5e3c", "#d4a373", "#e63946", "#9d0208", "#f4a261", "#ffd166", "#fff3b0", "#80ed99", "#52b788", "#2a9d8f", "#2ec4b6", "#4cc9f0", "#4361ee", "#1d3557", "#7b5cd6", "#c77dff", "#6b2f63", "#ff8fc7", "#ffc8dd"];

// ================================================================ catalogue

export const OPTIONS = {
  hairStyle: [
    o("messy", "Messy"), o("spiky", "Spiky", "streetwear", "sporty"), o("bob", "Bob", "academia", "kawaii", "preppy"), o("long", "Long", "cottagecore", "fantasy", "coquette"),
    o("twintails", "Twin tails", "kawaii", "y2k"), o("ponytail", "Ponytail", "sporty", "fantasy", "preppy"), o("buzz", "Buzz cut", "streetwear", "sporty"),
    o("curtains", "Curtain bangs", "streetwear", "y2k", "academia", "coquette"), o("wolfcut", "Wolf cut", "goth", "streetwear"), o("curly", "Curly", "cottagecore", "cozy"),
    o("spaceBuns", "Space buns", "y2k", "kawaii"), o("braids", "Two braids", "cottagecore", "fantasy"), o("hime", "Hime cut", "goth", "kawaii"),
    o("sidePart", "Side swoop", "goth", "academia", "preppy"), o("fluffy", "Fluffy", "cozy", "kawaii"), o("mohawk", "Mohawk", "goth", "streetwear"),
    o("wavy", "Long waves", "cottagecore", "y2k", "coquette"), o("halfUp", "Half-up bun", "y2k", "cozy", "coquette", "preppy"), o("afro", "Big curls", "streetwear", "cozy"),
  ],
  hairDye: [o("none", "None"), o("tips", "Dyed tips", "y2k", "goth"), o("streak", "Streak", "goth", "streetwear"), o("split", "Split dye", "goth", "y2k"), o("ombre", "Ombre", "y2k", "kawaii", "coquette")],
  brows: [o("normal", "Normal", "preppy", "coquette"), o("thick", "Thick", "sporty"), o("thin", "Thin", "goth", "y2k", "coquette"), o("angry", "Fierce", "streetwear", "goth"), o("worried", "Worried", "cozy"), o("none", "None")],
  eyeStyle: [
    o("sparkly", "Sparkly", "kawaii", "coquette", "preppy"), o("round", "Round", "cozy", "preppy"), o("sharp", "Sharp", "techwear", "goth"), o("grumpy", "Grumpy", "streetwear"),
    o("sleepy", "Sleepy", "cozy"), o("lashes", "Lashes", "y2k", "cottagecore", "coquette"), o("catSlit", "Cat eyes", "fantasy", "goth"), o("starry", "Star pupils", "kawaii", "y2k"),
    o("heart", "Heart pupils", "kawaii"), o("droopy", "Tired", "goth", "academia"), o("wink", "Wink", "y2k", "kawaii"), o("dot", "Dot eyes", "cozy"),
  ],
  mouth: [
    o("smile", "Smile", "preppy", "coquette"), o("grin", "Big grin", "sporty", "preppy"), o("cat", "Cat mouth :3", "kawaii"), o("fang", "Fang", "kawaii", "goth"), o("smirk", "Smirk", "streetwear"),
    o("neutral", "Neutral", "academia"), o("tongue", "Tongue out", "y2k"), o("ooh", "Ooh", "cozy"), o("pout", "Pout", "goth", "coquette"),
  ],
  blushStyle: [o("soft", "Soft", "coquette", "preppy"), o("lines", "Anime lines", "kawaii"), o("hearts", "Hearts", "kawaii", "y2k", "coquette"), o("none", "None")],
  faceMark: [
    o("none", "None"), o("freckles", "Freckles", "cottagecore"), o("mole", "Beauty mark", "academia"), o("starSticker", "Star stickers", "y2k", "kawaii"),
    o("heartSticker", "Heart sticker", "kawaii", "coquette"), o("bandage", "Cheek bandage", "streetwear", "sporty"), o("noseBandage", "Nose bandage", "streetwear"),
    o("glitter", "Glitter", "y2k"), o("sweatDrop", "Sweat drop", "cozy"), o("angerMark", "Anger mark", "goth"),
  ],
  earrings: [
    o("none", "None"), o("studs", "Studs", "preppy"), o("hoops", "Hoops", "y2k", "streetwear"), o("cross", "Cross dangles", "goth"), o("starDangle", "Star dangles", "y2k", "kawaii"),
    o("pearl", "Pearls", "cottagecore", "academia", "coquette"), o("cuff", "Ear cuffs", "techwear", "goth"),
  ],
  face: [
    o("none", "None"), o("glasses", "Glasses", "academia", "preppy"), o("roundGlasses", "Round glasses", "academia", "cottagecore"), o("sunglasses", "Shades", "streetwear"),
    o("heartShades", "Heart shades", "y2k", "kawaii"), o("starShades", "Star shades", "y2k"), o("pixelShades", "Pixel shades", "streetwear"),
    o("visor", "Tech visor", "techwear"), o("monocle", "Monocle", "academia", "fantasy"), o("eyepatch", "Eyepatch", "goth", "fantasy"),
    o("clothMask", "Cloth mask", "techwear", "streetwear"), o("surgicalMask", "White mask", "goth", "streetwear"), o("oniMask", "Fang mask", "goth", "techwear"),
  ],
  head: [
    o("none", "None"), o("beanie", "Beanie", "streetwear", "cozy"), o("cap", "Cap", "sporty", "streetwear"), o("backwardsCap", "Backwards cap", "streetwear", "sporty"),
    o("bucket", "Bucket hat", "streetwear", "y2k"), o("beret", "Beret", "academia", "cottagecore"), o("headband", "Headband", "sporty", "preppy"), o("bandana", "Bandana", "streetwear", "y2k"),
    o("catEars", "Cat ears", "kawaii"), o("foxEars", "Fox ears", "fantasy", "kawaii"), o("bunnyEars", "Bunny ears", "kawaii"), o("bearHat", "Bear beanie", "cozy", "kawaii"),
    o("frogHat", "Frog hat", "cottagecore", "kawaii"), o("catHeadphones", "Cat-ear headphones", "y2k", "kawaii"), o("horns", "Little horns", "fantasy"),
    o("devilHorns", "Devil horns", "goth"), o("halo", "Halo", "fantasy"), o("antennae", "Antennae", "y2k", "kawaii"), o("elfEars", "Elf ears", "fantasy"),
    o("flowerCrown", "Flower crown", "cottagecore"), o("tiara", "Tiara", "fantasy", "y2k"), o("bow", "Big bow", "kawaii", "goth", "coquette"), o("witch", "Witch hat", "fantasy", "goth"),
    o("hoodUp", "Hood up", "techwear", "goth", "cozy"),
    o("earmuffs", "Earmuffs", "cozy", "coquette"), o("santaHat", "Holiday hat", "cozy"), o("crown", "Crown", "fantasy", "y2k"),
    o("mushroomHat", "Mushroom hat", "cottagecore", "kawaii"), o("sunVisor", "Sun visor", "sporty", "preppy"), o("cowboy", "Cowboy hat", "cottagecore", "y2k"),
  ],
  headExtra: [
    o("none", "None"), o("goggles", "Goggles", "techwear", "streetwear"), o("sunglassesUp", "Shades on head", "y2k", "streetwear"), o("foxMask", "Fox mask (side)", "fantasy"),
    o("clawClip", "Claw clip", "y2k", "cozy"), o("butterflyClips", "Butterfly clips", "y2k"), o("hairPins", "X hair pins", "kawaii", "streetwear"),
    o("ribbon", "Ribbon", "cottagecore", "kawaii", "coquette"), o("flowerClip", "Flower clip", "cottagecore"), o("sakura", "Cherry blossom", "fantasy", "kawaii"),
    o("starClip", "Star clip", "y2k", "kawaii"), o("sprout", "Leaf sprout", "cottagecore", "cozy"),
    o("twinBows", "Twin bows", "coquette", "kawaii"), o("pearlClips", "Pearl clips", "coquette", "preppy"), o("headScarf", "Silk head scarf", "coquette", "cottagecore"),
  ],
  top: [
    o("tee", "T-shirt"), o("graphicTee", "Smiley tee", "streetwear", "y2k"), o("tank", "Tank top", "sporty"), o("hoodie", "Hoodie", "streetwear", "cozy"),
    o("zipHoodie", "Zip hoodie", "streetwear", "techwear"), o("jacket", "Jacket", "streetwear"), o("varsity", "Varsity jacket", "sporty", "streetwear"),
    o("puffer", "Puffer", "streetwear", "techwear"), o("denimJacket", "Denim jacket", "y2k", "streetwear"), o("leather", "Studded leather", "goth"),
    o("flannel", "Flannel", "cottagecore", "streetwear"), o("cardigan", "Cardigan", "cozy", "academia", "coquette", "preppy"), o("sweater", "Knit sweater", "cozy", "academia"),
    o("knitVest", "Sweater vest", "academia", "preppy"), o("turtleneck", "Turtleneck", "academia", "goth"), o("blazer", "School blazer", "academia", "preppy"),
    o("sailor", "Sailor uniform", "kawaii", "academia"), o("jersey", "Jersey", "sporty"), o("trackJacket", "Track jacket", "sporty", "y2k"),
    o("techVest", "Tactical vest", "techwear"), o("overalls", "Overalls", "cottagecore", "y2k"), o("labCoat", "Lab coat", "academia", "techwear"),
    o("raincoat", "Raincoat", "cozy", "cottagecore"), o("apron", "Café apron", "cottagecore", "kawaii"), o("idol", "Idol outfit", "kawaii", "y2k"),
    o("sundress", "Sundress", "cottagecore", "coquette"), o("onesie", "Kigurumi onesie", "cozy", "kawaii"), o("kimono", "Kimono", "fantasy"),
    o("gi", "Martial arts gi", "sporty", "fantasy"), o("armor", "Armor", "fantasy"), o("robe", "Mage robe", "fantasy", "goth"),
    o("quarterZip", "Quarter-zip", "preppy", "sporty"), o("barnJacket", "Barn jacket", "cottagecore", "preppy"), o("bowBlouse", "Bow blouse", "coquette", "academia"),
    o("rugby", "Rugby shirt", "preppy", "sporty"), o("bomber", "Bomber jacket", "streetwear", "y2k"),
  ],
  pattern: [o("none", "Plain"), o("stripes", "Stripes", "y2k", "academia", "preppy"), o("plaid", "Plaid", "academia", "goth"), o("polka", "Polka dots", "kawaii", "cottagecore"), o("stars", "Stars", "y2k", "kawaii"), o("hearts", "Hearts", "kawaii"), o("camo", "Camo", "streetwear", "techwear"), o("checker", "Checkerboard", "streetwear", "y2k"),
    o("argyle", "Argyle", "preppy", "academia"), o("gingham", "Gingham", "cottagecore", "coquette"), o("leopard", "Leopard", "y2k", "goth"), o("cherries", "Cherries", "coquette", "kawaii")],
  bottoms: [
    o("shorts", "Shorts", "sporty"), o("jeans", "Jeans", "streetwear"), o("flared", "Flared jeans", "y2k"), o("cargo", "Cargo pants", "streetwear", "techwear"),
    o("joggers", "Joggers", "sporty", "cozy"), o("wideLeg", "Wide-leg pants", "academia", "streetwear"), o("skirt", "Skirt", "cottagecore", "kawaii"),
    o("pleated", "Pleated skirt", "academia", "goth", "kawaii", "preppy"), o("leggings", "Leggings", "sporty", "goth"),
    o("baggy", "Baggy jeans", "streetwear", "y2k"), o("jorts", "Jorts", "streetwear", "sporty"), o("tennisSkirt", "Tennis skirt", "preppy", "sporty", "coquette"),
  ],
  shoes: [
    o("sneakers", "Sneakers", "streetwear"), o("highTops", "High-tops", "streetwear", "sporty"), o("chunky", "Chunky sneakers", "y2k", "streetwear"),
    o("boots", "Combat boots", "goth", "techwear"), o("platform", "Platform boots", "goth", "y2k"), o("loafers", "Loafers", "academia", "preppy"),
    o("sandals", "Sandals", "cottagecore"), o("bunnySlippers", "Bunny slippers", "cozy", "kawaii"), o("rainBoots", "Rain boots", "cottagecore", "cozy"),
    o("maryJanes", "Mary Janes", "coquette", "academia"), o("clogs", "Clogs", "cozy", "cottagecore"), o("retroTrainers", "Retro trainers", "streetwear", "preppy"),
  ],
  neck: [
    o("none", "None"), o("scarf", "Scarf", "cozy", "streetwear"), o("bowtie", "Bow tie", "academia"), o("tie", "Tie", "academia"), o("bell", "Bell collar", "kawaii"),
    o("choker", "Choker", "goth", "y2k"), o("chain", "Chain", "streetwear", "goth"), o("pearls", "Pearls", "cottagecore", "academia", "coquette"),
    o("crossNecklace", "Cross necklace", "goth"), o("headphones", "Neck headphones", "streetwear", "y2k"), o("lanyard", "Lanyard", "techwear"),
    o("neckerchief", "Neckerchief", "cottagecore"), o("ruff", "Frilly collar", "fantasy", "goth"), o("cameraStrap", "Camera", "cottagecore", "y2k"), o("medal", "Medal", "sporty"),
    o("ribbonChoker", "Ribbon choker", "coquette", "goth"), o("beads", "Bead necklace", "y2k", "kawaii"), o("pearlBow", "Pearls with bow", "coquette", "preppy"),
  ],
  back: [
    o("none", "None"), o("backpack", "Backpack", "streetwear", "academia"), o("plushBackpack", "Bear backpack", "kawaii"), o("katana", "Katana", "fantasy", "techwear"),
    o("cape", "Cape", "fantasy"), o("angelWings", "Angel wings", "fantasy", "kawaii"), o("batWings", "Bat wings", "goth"), o("dragonWings", "Dragon wings", "fantasy"),
    o("fairyWings", "Fairy wings", "cottagecore", "fantasy"), o("guitar", "Guitar", "goth", "streetwear"), o("skateboard", "Skateboard", "streetwear", "y2k"),
    o("jetpack", "Jetpack", "techwear"), o("quiver", "Arrows", "fantasy"), o("catTail", "Cat tail", "kawaii"), o("foxTail", "Fox tail", "fantasy"),
    o("nineTails", "Many tails", "fantasy"), o("dragonTail", "Dragon tail", "fantasy"), o("bunnyTail", "Bunny tail", "kawaii"),
    o("charmBag", "Bag with plush charm", "y2k", "kawaii", "coquette"), o("tote", "Book tote", "academia", "cottagecore", "preppy"), o("tennisRacket", "Tennis racket", "preppy", "sporty"),
  ],
  held: [
    o("none", "None"), o("boba", "Boba tea", "kawaii", "y2k"), o("coffee", "Iced coffee", "cozy", "academia"), o("phone", "Phone", "y2k", "streetwear"),
    o("controller", "Controller", "streetwear", "techwear"), o("plushie", "Plushie", "kawaii", "cozy"), o("book", "Book", "academia"), o("wand", "Magic wand", "fantasy", "kawaii"),
    o("sword", "Sword", "fantasy"), o("umbrella", "Umbrella", "cottagecore", "goth"), o("iceCream", "Ice cream", "kawaii"), o("onigiri", "Rice ball", "cozy"),
    o("balloon", "Balloon", "kawaii", "y2k"), o("bouquet", "Flowers", "cottagecore"), o("microphone", "Microphone", "y2k"), o("paintbrush", "Paintbrush", "cottagecore", "academia"),
    o("lollipop", "Lollipop", "kawaii"),
    o("matcha", "Iced matcha", "cozy", "coquette", "preppy"), o("tumbler", "Giant tumbler", "sporty", "preppy"), o("digicam", "Digicam", "y2k", "coquette"),
  ],
  buddy: [
    o("none", "None"), o("chick", "Chick", "cottagecore", "kawaii", "preppy"), o("slime", "Slime", "fantasy", "kawaii"), o("ghost", "Mini ghost", "goth"), o("bat", "Bat", "goth"),
    o("wisp", "Spirit wisp", "fantasy"), o("star", "Star friend", "y2k", "kawaii"), o("cloud", "Cloud", "cozy"), o("frog", "Frog", "cottagecore"), o("drone", "Drone", "techwear"),
    o("kitty", "Kitty", "kawaii", "cozy"), o("puppy", "Puppy", "cozy", "sporty"), o("bunny", "Bunny", "kawaii", "coquette"),
  ],
  aura: [
    o("none", "None"), o("sparkles", "Sparkles", "y2k", "kawaii", "coquette", "preppy"), o("hearts", "Hearts", "kawaii"), o("bubbles", "Bubbles", "y2k", "cozy"), o("notes", "Music notes", "streetwear"),
    o("flames", "Flames", "goth", "sporty"), o("snow", "Snowfall", "cozy"), o("petals", "Petals", "cottagecore", "fantasy"), o("glitch", "Glitch", "techwear", "y2k"),
    o("stars", "Twinkling stars", "y2k", "fantasy"), o("rain", "Little rain cloud", "goth", "cozy"), o("bows", "Floating bows", "coquette"),
  ],
} as const satisfies Record<string, readonly Opt[]>;

type Ids<K extends keyof typeof OPTIONS> = (typeof OPTIONS)[K][number]["id"];

export interface AvatarConfig {
  name: string;
  skin: string;
  hairStyle: Ids<"hairStyle">;
  hairColor: string;
  hairDye: Ids<"hairDye">;
  hairColor2: string;
  ahoge: boolean;
  brows: Ids<"brows">;
  eyeStyle: Ids<"eyeStyle">;
  eyeColor: string;
  heterochromia: boolean;
  eyeColor2: string;
  eyeliner: boolean;
  mouth: Ids<"mouth">;
  blushStyle: Ids<"blushStyle">;
  faceMark: Ids<"faceMark">;
  earrings: Ids<"earrings">;
  face: Ids<"face">;
  head: Ids<"head">;
  /** Hats, ears and hoods get their own colour (used to share the accent colour). */
  hatColor: string;
  headExtra: Ids<"headExtra">;
  top: Ids<"top">;
  pattern: Ids<"pattern">;
  topColor: string;
  bottoms: Ids<"bottoms">;
  bottomColor: string;
  shoes: Ids<"shoes">;
  shoeColor: string;
  accentColor: string;
  neck: Ids<"neck">;
  back: Ids<"back">;
  held: Ids<"held">;
  buddy: Ids<"buddy">;
  aura: Ids<"aura">;
}

/** The blank base: plain white tee, grey shorts, sneakers, nothing else. */
export const BASE_AVATAR: AvatarConfig = {
  name: "Buddy",
  skin: SKIN_TONES[1],
  hairStyle: "messy",
  hairColor: "#4a2e22",
  hairDye: "none",
  hairColor2: "#ff8fc7",
  ahoge: false,
  brows: "normal",
  eyeStyle: "round",
  eyeColor: EYE_COLORS[0],
  heterochromia: false,
  eyeColor2: "#4cc9f0",
  eyeliner: false,
  mouth: "smile",
  blushStyle: "soft",
  faceMark: "none",
  earrings: "none",
  face: "none",
  head: "none",
  hatColor: "#e63946",
  headExtra: "none",
  top: "tee",
  pattern: "none",
  topColor: "#f8f9fa",
  bottoms: "shorts",
  bottomColor: "#6c757d",
  shoes: "sneakers",
  shoeColor: "#f8f9fa",
  accentColor: "#e63946",
  neck: "none",
  back: "none",
  held: "none",
  buddy: "none",
  aura: "none",
};

/** What a brand-new user starts with: the blank base in a dark hoodie and a scarf (the runner's signature). */
export const STARTER_AVATAR: AvatarConfig = { ...BASE_AVATAR, top: "hoodie", topColor: "#2b2d42", neck: "scarf", accentColor: "#6b2f63" };

/** Colours some hats used to have built in; also what picking one of these hats suggests. */
export const NATURAL_HAT: Record<string, string> = {
  bearHat: "#c69c72", frogHat: "#80ed99", witch: "#5f3dc4", horns: "#f1e3c8", devilHorns: "#d00000", halo: "#ffd43b", tiara: "#e9ecef",
  santaHat: "#e03131", crown: "#fcc419", mushroomHat: "#e03131", cowboy: "#a0703f", flowerCrown: "#52b788",
};

/** Older saves used `outfit`/`outfitColor`/`pantsColor`; map them over. */
function migrate(r: Record<string, unknown>): Record<string, unknown> {
  const out = { ...r };
  if (out.top === undefined && typeof r.outfit === "string") out.top = r.outfit === "robe" ? "robe" : r.outfit;
  if (out.topColor === undefined && r.outfitColor) out.topColor = r.outfitColor;
  if (out.bottomColor === undefined && r.pantsColor) out.bottomColor = r.pantsColor;
  if (out.faceMark === undefined && r.bandage === true) out.faceMark = "bandage";
  if (out.faceMark === undefined && r.freckles === true) out.faceMark = "freckles";
  if (out.blushStyle === undefined && r.blush === false) out.blushStyle = "none";
  if (out.bottoms === undefined && (r.outfit || r.pantsColor)) out.bottoms = "jeans";
  // Before 0.12 hats were drawn in the accent colour (or a fixed one): keep existing looks the same.
  if (out.hatColor === undefined) out.hatColor = NATURAL_HAT[String(r.head)] ?? (["catEars", "foxEars"].includes(String(r.head)) ? r.hairColor : r.accentColor);
  return out;
}

const VALID: Record<string, readonly string[]> = Object.fromEntries(Object.entries(OPTIONS).map(([k, v]) => [k, v.map((x) => x.id)]));
const isColor = (c: unknown): c is string => typeof c === "string" && /^#[0-9a-f]{6}$/i.test(c);

/** Accept only known parts and plain hex colours (configs come from files/IPC). */
export function sanitizeAvatar(raw: unknown): AvatarConfig {
  const r = migrate((raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>);
  const out = { ...BASE_AVATAR } as Record<string, unknown>;
  for (const k of Object.keys(BASE_AVATAR) as (keyof AvatarConfig)[]) {
    const v = r[k];
    if (k === "name") out.name = typeof v === "string" && v.trim() ? v.trim().slice(0, 30) : BASE_AVATAR.name;
    else if (VALID[k]) out[k] = typeof v === "string" && VALID[k].includes(v) ? v : BASE_AVATAR[k];
    else if (typeof BASE_AVATAR[k] === "boolean") out[k] = typeof v === "boolean" ? v : BASE_AVATAR[k];
    else out[k] = isColor(v) ? v : BASE_AVATAR[k];
  }
  return out as unknown as AvatarConfig;
}

/** How many different parts and toggles there are (for the UI). */
export const PART_COUNT = Object.values(OPTIONS).reduce((n, list) => n + list.filter((x) => x.id !== "none").length, 0) + 3;

const STYLE_COLORS: Record<Style, string[]> = {
  streetwear: ["#111111", "#343a40", "#f8f9fa", "#6c757d", "#e63946", "#ffd166", "#2a9d8f"],
  y2k: ["#ff8fc7", "#c77dff", "#4cc9f0", "#ffc8dd", "#f8f9fa", "#80ed99", "#fff3b0"],
  kawaii: ["#ffc8dd", "#ff8fc7", "#fff3b0", "#c77dff", "#4cc9f0", "#f8f9fa"],
  goth: ["#111111", "#343a40", "#6b2f63", "#9d0208", "#7b5cd6", "#dee2e6"],
  cottagecore: ["#fff3b0", "#d4a373", "#52b788", "#80ed99", "#ffc8dd", "#f8f9fa", "#8b5e3c"],
  fantasy: ["#7b5cd6", "#1d3557", "#2a9d8f", "#e63946", "#ffd166", "#f8f9fa"],
  techwear: ["#111111", "#343a40", "#6c757d", "#4cc9f0", "#80ed99", "#dee2e6"],
  sporty: ["#e63946", "#4361ee", "#f8f9fa", "#ffd166", "#111111", "#52b788"],
  academia: ["#3b2f2b", "#8b5e3c", "#1d3557", "#343a40", "#dee2e6", "#6b2f63"],
  cozy: ["#d4a373", "#fff3b0", "#ffc8dd", "#80ed99", "#f8f9fa", "#8b5e3c", "#c77dff"],
  coquette: ["#ffc8dd", "#ffafcc", "#fffaf0", "#f8f9fa", "#e9c4d4", "#9d0208", "#fde2e4"],
  preppy: ["#1d3557", "#f8f9fa", "#52b788", "#e63946", "#d4a373", "#a8dadc", "#fff3b0"],
};

/** A random look, optionally in one style (only items tagged with it, plus plain basics). */
export function randomAvatar(style?: Style, rand: () => number = Math.random): AvatarConfig {
  const pick = <T,>(a: readonly T[]): T => a[Math.floor(rand() * a.length) % a.length];
  const fromSlot = (k: keyof typeof OPTIONS, chanceOfNone = 0) => {
    const list = OPTIONS[k] as readonly Opt[];
    const styled = style ? list.filter((x) => x.tags?.includes(style)) : list.filter((x) => x.id !== "none");
    const none = list.find((x) => x.id === "none");
    if (none && rand() < chanceOfNone) return "none";
    return (styled.length ? pick(styled) : pick(list)).id;
  };
  const colors = style ? STYLE_COLORS[style] : CLOTH_COLORS;
  const edgy = style === "goth" || style === "streetwear";
  const friendlyEyes = (first: string) => (["grumpy", "sharp", "droopy"].includes(first) ? ["sparkly", "round", "starry", "lashes", "dot"] : [first, first, "sparkly", "round"]);
  return sanitizeAvatar({
    name: pick(["Pip", "Nori", "Taro", "Yuzu", "Kai", "Momo", "Sora", "Haru", "Riku", "Luma", "Nico", "Juno", "Miro", "Suki", "Bo"]),
    skin: pick(SKIN_TONES.slice(0, 9)),
    hairStyle: fromSlot("hairStyle"),
    hairColor: pick(HAIR_COLORS),
    hairDye: rand() < 0.25 ? fromSlot("hairDye") : "none",
    hairColor2: pick(HAIR_COLORS),
    ahoge: rand() < 0.25,
    // Friendly faces by default: fierce/grumpy looks only come up in goth and streetwear.
    brows: edgy ? fromSlot("brows") : pick(["normal", "thick", "thin", "normal"]),
    eyeStyle: edgy ? fromSlot("eyeStyle") : pick(friendlyEyes(fromSlot("eyeStyle"))),
    eyeColor: pick(EYE_COLORS),
    heterochromia: rand() < 0.1,
    eyeColor2: pick(EYE_COLORS),
    eyeliner: rand() < (style === "goth" || style === "y2k" ? 0.6 : 0.15),
    mouth: edgy ? fromSlot("mouth") : pick(["smile", "smile", "grin", "cat", "ooh", fromSlot("mouth")].filter((m) => m !== "pout")),
    blushStyle: fromSlot("blushStyle"),
    faceMark: fromSlot("faceMark", 0.5),
    earrings: fromSlot("earrings", 0.5),
    face: fromSlot("face", 0.6),
    head: fromSlot("head", 0.35),
    hatColor: pick(colors),
    headExtra: fromSlot("headExtra", 0.6),
    top: fromSlot("top"),
    pattern: fromSlot("pattern", 0.65),
    topColor: pick(colors),
    bottoms: fromSlot("bottoms"),
    bottomColor: pick(colors),
    shoes: fromSlot("shoes"),
    shoeColor: pick(colors),
    accentColor: pick(colors),
    neck: fromSlot("neck", 0.5),
    back: fromSlot("back", 0.55),
    held: fromSlot("held", 0.55),
    buddy: fromSlot("buddy", 0.7),
    aura: fromSlot("aura", 0.75),
  });
}

// ================================================================ drawing helpers

/** Darken (amt < 0) or lighten (amt > 0) a hex colour. */
export function shade(hex: string, amt: number): string {
  const n = parseInt(hex.slice(1), 16);
  const ch = (v: number) => Math.max(0, Math.min(255, Math.round(amt < 0 ? v * (1 + amt) : v + (255 - v) * amt)));
  const r = ch(n >> 16), g = ch((n >> 8) & 255), b = ch(n & 255);
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, "0")}`;
}
const isDark = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return ((n >> 16) * 299 + ((n >> 8) & 255) * 587 + (n & 255) * 114) / 1000 < 110;
};

interface Pose { dy: number; sx: number; sy: number; eyes: string; mouth: string; extra: string | null; lean: number; feet: number; wave: number; look: number; spin: number }
export function pose(anim: AnimName, i: number): Pose {
  const p: Pose = { dy: 0, sx: 1, sy: 1, eyes: "open", mouth: "rest", extra: null, lean: 0, feet: 0, wave: 0, look: 0, spin: 0 };
  const MOUTH_REST = "rest";
  switch (anim) {
    case "idle": p.dy = [0, -2, -3, -2][i]; p.sy = [1, 1.01, 1.02, 1.01][i]; if (i === 3) p.eyes = "blink"; break;
    case "walk": p.dy = [0, -4, 0, -4][i]; p.lean = [-4, 0, 4, 0][i]; p.feet = i % 2 ? 1 : -1; break;
    case "sleep": p.eyes = "closed"; p.mouth = "flat"; p.sy = [0.96, 0.99][i]; p.sx = [1.03, 1.0][i]; p.dy = 4; p.extra = ["z1", "z2"][i]; break;
    case "happy": p.dy = [0, -6, -8, -3][i]; p.eyes = "happy"; p.mouth = "open"; p.sy = [0.94, 1.03, 1.03, 1][i]; p.sx = [1.06, 0.98, 0.98, 1][i]; p.extra = i % 2 ? "sparkle1" : "sparkle2"; break;
    case "confused": p.eyes = "swirl"; p.mouth = "wobble"; p.lean = [-6, 6][i]; p.extra = "question"; break;
    case "eating": p.mouth = ["open", "chomp", "open", "chomp"][i]; p.eyes = i % 2 ? "happy" : "open"; p.sy = [1, 0.95, 1, 0.95][i]; p.sx = [1, 1.05, 1, 1.05][i]; break;
    case "fall": p.mouth = "open"; p.sy = 1.06; p.sx = 0.95; p.lean = [-3, 3][i]; p.feet = i ? 1 : -1; break;
    case "held": p.mouth = "wobble"; p.sy = 1.04; p.sx = 0.97; p.lean = [-9, 9][i]; p.feet = i ? 1 : -1; p.dy = -2; break;
    case "sit": p.dy = 6; p.sy = [0.9, 0.91][i]; p.sx = 1.06; p.feet = 2; if (i === 1) p.eyes = "blink"; break;
    case "dangle": p.dy = 6; p.sy = 0.9; p.sx = 1.05; p.feet = [2, -1, 2, -1][i]; p.lean = [-2, 0, 2, 0][i]; if (i === 2) p.eyes = "happy"; break;
    case "climb": p.feet = i % 2 ? 1.5 : -1.5; p.lean = [-3, 0, 3, 0][i]; p.dy = [0, -2, 0, -2][i]; p.mouth = "flat"; break;
    case "wave": p.wave = [-120, -155, -120, -155][i]; p.eyes = "happy"; p.mouth = i % 2 ? "open" : MOUTH_REST; p.lean = 3; break;
    case "yawn": p.eyes = ["open", "closed", "closed", "blink"][i]; p.mouth = ["MOUTH_REST", "ooh", "ooh", "MOUTH_REST"][i] === "MOUTH_REST" ? MOUTH_REST : "ooh"; p.sy = [1, 1.06, 1.07, 1][i]; p.sx = [1, 0.96, 0.95, 1][i]; break;
    case "dance": p.lean = [-10, 0, 10, 0][i]; p.dy = [0, -6, 0, -6][i]; p.feet = i % 2 ? 1 : -1; p.eyes = "happy"; p.mouth = "open"; p.extra = "notes"; p.wave = [0, -140, 0, -140][i]; break;
    case "look": p.look = [-3, -3, 3, 3][i]; p.lean = [-2, -2, 2, 2][i]; if (i === 2) p.eyes = "blink"; break;
    case "surprised": p.dy = [-6, -4][i]; p.sy = 1.04; p.mouth = "ooh"; p.extra = "bang"; break;
    // Hand to chin, eyes up, thought dots filling in one by one.
    case "think": p.wave = -35; p.look = [-3, -3, -2, -3][i]; p.mouth = "flat"; p.lean = -2; p.dy = [0, -1, 0, -1][i]; p.extra = ["dots1", "dots2", "dots3", "dots3"][i]; if (i === 2) p.eyes = "blink"; break;
    case "talk": p.mouth = ["open", "flat", "ooh", "grin"][i]; p.dy = [0, -3, -1, -2][i]; p.lean = [2, 0, -2, 0][i]; p.sy = [1.02, 0.98, 1.02, 0.99][i]; break;
    // Squished happy wiggle with hearts (petting).
    case "love": p.eyes = "happy"; p.mouth = "open"; p.sy = [0.94, 0.97, 0.94, 0.97][i]; p.sx = [1.06, 1.03, 1.06, 1.03][i]; p.lean = [-4, 0, 4, 0][i]; p.extra = i % 2 ? "hearts2" : "hearts1"; break;
    // Arm up, tall and thin, eyes shut: a big stretch.
    case "stretch": p.wave = [-120, -175, -175, -140][i]; p.sy = [1.02, 1.08, 1.09, 1.03][i]; p.sx = [0.99, 0.95, 0.94, 0.98][i]; p.eyes = ["open", "closed", "closed", "blink"][i]; p.mouth = ["rest", "ooh", "ooh", "rest"][i]; p.dy = [0, -3, -4, -1][i]; break;
    // Anticipation (lean back, breath in), the sneeze (snap forward, squash), recover.
    case "sneeze": p.eyes = ["blink", "closed", "closed", "open"][i]; p.mouth = ["ooh", "ooh", "open", "wobble"][i]; p.lean = [-6, -9, 10, 2][i]; p.sy = [1.04, 1.07, 0.9, 1][i]; p.sx = [0.98, 0.96, 1.08, 1][i]; p.dy = [0, -2, 3, 0][i]; p.extra = i === 2 ? "achoo" : null; break;
    case "laugh": p.eyes = "happy"; p.mouth = i % 2 ? "grin" : "open"; p.dy = [0, -3, 0, -3][i]; p.lean = [-3, 3, -3, 3][i]; p.sy = [0.97, 1.02, 0.97, 1.02][i]; p.extra = i < 2 ? "haha1" : "haha2"; break;
    // Wobbly, swirly eyes, stars circling (thrown or shaken around).
    case "dizzy": p.eyes = "swirl"; p.mouth = "wobble"; p.lean = [-7, 0, 7, 0][i]; p.dy = [0, 1, 0, 1][i]; p.extra = `stars${i}`; break;
    // Holds up a camera, click, flash.
    case "snap": p.wave = -95; p.eyes = i === 2 ? "blink" : "open"; p.mouth = i >= 2 ? "open" : "flat"; p.lean = 2; p.extra = i === 2 ? "flash" : "camera"; break;
    default: runnerPose(anim, i, p);
  }
  return p;
}

const INK = "#2b2330";
const L = 51, R = 77, EY = 63;
const TORSO = "M46 86 Q64 80 82 86 L86 106 Q64 110 42 106 Z";
const ln = (d: string, w = 2.5, c = INK) => `<path d="${d}" stroke="${c}" stroke-width="${w}" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;
const shape = (d: string, fill: string, stroke = shade(fill, -0.35), w = 2) => `<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${w}" stroke-linejoin="round"/>`;
const circ = (x: number, y: number, r: number, fill: string, stroke = "none", w = 1.5) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" stroke="${stroke}" stroke-width="${w}"/>`;
const star = (x: number, y: number, r: number, fill = "#ffd166", stroke = "#e8a800") =>
  `<path d="M${x} ${y - r} L${x + r * 0.3} ${y - r * 0.3} L${x + r} ${y} L${x + r * 0.3} ${y + r * 0.3} L${x} ${y + r} L${x - r * 0.3} ${y + r * 0.3} L${x - r} ${y} L${x - r * 0.3} ${y - r * 0.3} Z" fill="${fill}" stroke="${stroke}" stroke-width="1"/>`;
const heart = (x: number, y: number, s: number, fill: string) =>
  `<path d="M${x} ${y + s * 0.9} C${x - s * 1.4} ${y} ${x - s * 0.8} ${y - s} ${x} ${y - s * 0.3} C${x + s * 0.8} ${y - s} ${x + s * 1.4} ${y} ${x} ${y + s * 0.9} Z" fill="${fill}"/>`;

let uidCounter = 0;

// ================================================================ hair

function hairPaint(c: AvatarConfig, uid: string): { fill: string; defs: string } {
  const a = c.hairColor, b = c.hairColor2;
  switch (c.hairDye) {
    case "tips": return { fill: `url(#hg${uid})`, defs: `<linearGradient id="hg${uid}" x1="0" y1="0" x2="0" y2="1"><stop offset=".62" stop-color="${a}"/><stop offset=".72" stop-color="${b}"/></linearGradient>` };
    case "ombre": return { fill: `url(#hg${uid})`, defs: `<linearGradient id="hg${uid}" x1="0" y1="0" x2="0" y2="1"><stop offset=".15" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>` };
    case "split": return { fill: `url(#hg${uid})`, defs: `<linearGradient id="hg${uid}" x1="0" y1="0" x2="1" y2="0"><stop offset=".5" stop-color="${a}"/><stop offset=".5" stop-color="${b}"/></linearGradient>` };
    default: return { fill: a, defs: "" };
  }
}

function hairBack(c: AvatarConfig, fill: string): string {
  const s = shade(c.hairColor, -0.4);
  const st = `fill="${fill}" stroke="${s}" stroke-width="2" stroke-linejoin="round"`;
  const cap = `<ellipse cx="64" cy="52" rx="37" ry="31" ${st}/>`;
  switch (c.hairStyle) {
    case "messy": case "sidePart": case "curtains": return cap;
    case "spiky": return `<path d="M26 60 L12 44 L28 40 L18 22 L40 28 L42 8 L58 22 L66 4 L74 22 L90 8 L90 28 L110 22 L100 40 L116 44 L102 60 Z" ${st}/>`;
    case "bob": return `<path d="M26 58 Q24 20 64 18 Q104 20 102 58 L104 84 Q96 90 88 84 L40 84 Q32 90 24 84 Z" ${st}/>`;
    case "long": case "hime": return `<path d="M26 58 Q24 18 64 17 Q104 18 102 58 L106 108 Q96 112 90 104 L38 104 Q32 112 22 108 Z" ${st}/>`;
    case "wavy": return `<path d="M26 58 Q24 18 64 17 Q104 18 102 58 Q110 70 102 82 Q110 94 104 108 Q96 112 90 104 L38 104 Q32 112 24 108 Q18 94 26 82 Q18 70 26 58 Z" ${st}/>`;
    case "twintails": return `${cap}<path d="M28 44 Q8 60 14 96 Q18 104 26 96 Q22 70 34 50 Z" ${st}/><path d="M100 44 Q120 60 114 96 Q110 104 102 96 Q106 70 94 50 Z" ${st}/>${circ(31, 46, 4, c.accentColor)}${circ(97, 46, 4, c.accentColor)}`;
    case "ponytail": return `${cap}<path d="M70 24 Q100 8 112 30 Q114 56 100 72 Q104 48 92 34 Z" ${st}/>`;
    case "wolfcut": return `<path d="M26 56 Q24 18 64 16 Q104 18 102 56 L106 70 L98 66 L102 84 L92 76 L94 90 L84 80 L44 80 L34 90 L36 76 L26 84 L30 66 L22 70 Z" ${st}/>`;
    case "curly": return [[34, 40], [46, 28], [64, 24], [82, 28], [94, 40], [100, 56], [28, 56], [30, 72], [98, 72]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="13" ${st}/>`).join("");
    case "afro": return `<circle cx="64" cy="46" r="44" ${st}/>` + [[40, 26], [64, 14], [88, 26], [30, 50], [98, 50]].map(([x, y]) => ln(`M${x - 4} ${y} q4 -4 8 0`, 1.5, s)).join("");
    case "spaceBuns": return `${cap}<circle cx="34" cy="24" r="12" ${st}/><circle cx="94" cy="24" r="12" ${st}/>`;
    case "braids": return cap + [28, 100].map((x) => [0, 1, 2, 3].map((k) => `<ellipse cx="${x}" cy="${76 + k * 9}" rx="6" ry="6" ${st}/>`).join("") + circ(x, 112, 3, c.accentColor)).join("");
    case "fluffy": return `<path d="M24 62 Q14 44 26 34 Q24 16 44 16 Q54 4 70 12 Q88 4 96 18 Q114 24 106 42 Q116 58 102 66 Z" ${st}/>`;
    case "halfUp": return `<path d="M26 58 Q24 18 64 17 Q104 18 102 58 L104 100 Q96 104 90 98 L38 98 Q32 104 24 100 Z" ${st}/><circle cx="64" cy="14" r="9" ${st}/>`;
    case "mohawk": return `<path d="M54 30 L50 6 L60 18 L64 0 L68 18 L78 6 L74 30 Z" ${st}/>`;
    case "buzz": return "";
    default: return cap;
  }
}

function hairFront(c: AvatarConfig, fill: string): string {
  const s = shade(c.hairColor, -0.4);
  const st = `fill="${fill}" stroke="${s}" stroke-width="2" stroke-linejoin="round"`;
  const messy = `<path d="M30 58 Q28 22 64 20 Q100 22 98 58 Q92 44 84 40 Q80 50 70 46 Q64 54 56 46 Q46 52 42 42 Q34 46 30 58 Z" ${st}/>`;
  let out: string;
  switch (c.hairStyle) {
    case "spiky": out = `<path d="M30 58 Q26 24 64 20 Q102 24 98 58 L92 40 L84 50 L78 36 L70 48 L64 34 L56 48 L48 36 L42 50 L36 40 Z" ${st}/>`; break;
    case "bob": out = `<path d="M30 60 Q28 22 64 20 Q100 22 98 60 Q96 44 94 42 L34 42 Q32 44 30 60 Z" ${st}/>`; break;
    case "long": case "wavy": case "halfUp": out = `<path d="M30 62 Q28 20 64 19 Q100 20 98 62 Q92 40 66 34 Q72 44 62 48 Q50 38 36 44 Q32 50 30 62 Z" ${st}/>`; break;
    case "hime": out = `<path d="M30 74 Q28 20 64 19 Q100 20 98 74 L94 74 L94 46 L34 46 L34 74 Z" ${st}/>`; break;
    case "curtains": out = `<path d="M30 64 Q28 20 64 20 Q100 20 98 64 Q94 44 66 30 Q64 40 62 30 Q34 44 30 64 Z" ${st}/>`; break;
    case "sidePart": out = `<path d="M30 62 Q28 20 64 20 Q100 20 98 58 Q90 36 40 44 Q34 50 30 62 Z" ${st}/>`; break;
    case "wolfcut": out = `<path d="M30 62 Q26 22 64 20 Q102 22 98 62 L94 48 L88 54 L84 42 L76 50 L70 40 L62 50 L56 40 L48 50 L44 42 L38 54 L34 48 Z" ${st}/>`; break;
    case "curly": case "afro": out = [36, 48, 60, 72, 84, 94].map((x, k) => `<circle cx="${x}" cy="${40 + (k % 2) * 4}" r="8" ${st}/>`).join(""); break;
    case "fluffy": out = `<path d="M30 60 Q26 24 64 22 Q102 24 98 60 Q96 48 88 46 Q84 52 76 48 Q70 54 64 48 Q58 54 52 48 Q44 52 40 46 Q32 48 30 60 Z" ${st}/>`; break;
    case "mohawk": out = `<path d="M54 32 Q64 22 74 32 L72 44 Q64 40 56 44 Z" ${st}/>` + ln("M34 46 Q34 34 44 30 M94 46 Q94 34 84 30", 1.5, shade(c.skin, -0.2)); break;
    case "buzz": out = `<path d="M31 50 Q30 25 64 24 Q98 25 97 50 Q80 36 64 36 Q48 36 31 50 Z" fill="${fill}" opacity=".9"/>`; break;
    default: out = messy;
  }
  if (c.hairDye === "streak") out += `<path d="M44 26 Q40 38 44 50 Q50 40 52 26 Z" fill="${c.hairColor2}" stroke="${shade(c.hairColor2, -0.35)}" stroke-width="1.5"/>`;
  if (c.ahoge) out += `<path d="M62 21 Q58 6 70 4 Q64 10 68 20" fill="${fill}" stroke="${s}" stroke-width="2" stroke-linejoin="round"/>`;
  return out;
}

// ================================================================ face

function brows(c: AvatarConfig, eyeState: string): string {
  if (c.brows === "none" || eyeState === "swirl") return "";
  const y = EY - 12;
  const w = c.brows === "thick" ? 4 : c.brows === "thin" ? 1.6 : 2.5;
  const col = shade(c.hairColor, -0.45);
  switch (c.brows) {
    case "angry": return ln(`M${L - 9} ${y - 2} L${L + 7} ${y + 3}`, 3, col) + ln(`M${R + 9} ${y - 2} L${R - 7} ${y + 3}`, 3, col);
    case "worried": return ln(`M${L - 8} ${y + 2} L${L + 7} ${y - 3}`, 2.5, col) + ln(`M${R + 8} ${y + 2} L${R - 7} ${y - 3}`, 2.5, col);
    default: return ln(`M${L - 8} ${y + 1} Q${L} ${y - 3} ${L + 7} ${y + 1}`, w, col) + ln(`M${R - 7} ${y + 1} Q${R} ${y - 3} ${R + 8} ${y + 1}`, w, col);
  }
}

function eyes(c: AvatarConfig, state: string): string {
  if (state === "blink" || state === "closed") return ln(`M${L - 7} ${EY} Q${L} ${EY + 5} ${L + 7} ${EY}`, 3) + ln(`M${R - 7} ${EY} Q${R} ${EY + 5} ${R + 7} ${EY}`, 3);
  if (state === "happy") return ln(`M${L - 7} ${EY + 2} Q${L} ${EY - 7} ${L + 7} ${EY + 2}`, 3.5) + ln(`M${R - 7} ${EY + 2} Q${R} ${EY - 7} ${R + 7} ${EY + 2}`, 3.5);
  if (state === "swirl") return [L, R].map((x) => `<circle cx="${x}" cy="${EY}" r="6" fill="none" stroke="${INK}" stroke-width="2.5"/>${circ(x, EY, 2, INK)}`).join("");
  const iris = (x: number) => (c.heterochromia && x === R ? c.eyeColor2 : c.eyeColor);
  const bigEye = (x: number, pupil = "") =>
    `<ellipse cx="${x}" cy="${EY}" rx="7" ry="9" fill="#fff" stroke="${INK}" stroke-width="2"/><ellipse cx="${x}" cy="${EY + 1}" rx="5.5" ry="7.5" fill="${iris(x)}"/>` +
    (pupil || `<ellipse cx="${x}" cy="${EY + 2}" rx="2.8" ry="4" fill="#111"/>`) + circ(x - 2, EY - 3, 2.4, "#fff") + circ(x + 2.5, EY + 4, 1.2, "#fff");
  const lid = (x: number, y: number) => `<path d="M${x - 8} ${EY - 11} H${x + 8} V${y} Q${x} ${y - 2} ${x - 8} ${y} Z" fill="${c.skin}"/>` + ln(`M${x - 8} ${y} Q${x} ${y - 2} ${x + 8} ${y}`, 2.5);
  let out: string;
  switch (c.eyeStyle) {
    case "round": out = [L, R].map((x) => `<ellipse cx="${x}" cy="${EY}" rx="4.5" ry="6" fill="${INK}"/>${circ(x + 1.5, EY - 2.5, 1.8, "#fff")}`).join(""); break;
    case "dot": out = [L, R].map((x) => circ(x, EY + 1, 2.8, INK)).join(""); break;
    case "sharp":
      out = [L, R].map((x, k) => `<path d="M${x - 8} ${EY - 1} Q${x} ${EY - 7} ${x + 8} ${EY - (k ? 3 : 1)} Q${x} ${EY + 5} ${x - 8} ${EY - 1} Z" fill="#fff" stroke="${INK}" stroke-width="2"/>${circ(x, EY - 1, 3.6, iris(x))}${circ(x, EY - 1, 1.6, "#111")}${circ(x - 1.4, EY - 2.4, 1, "#fff")}`).join("");
      break;
    case "catSlit": out = [L, R].map((x) => bigEye(x, `<ellipse cx="${x}" cy="${EY + 1}" rx="1.3" ry="6" fill="#111"/>`)).join(""); break;
    case "starry": out = [L, R].map((x) => bigEye(x, star(x, EY + 2, 4.5, "#fff", "#fff"))).join(""); break;
    case "heart": out = [L, R].map((x) => bigEye(x, heart(x, EY + 1.5, 3.6, "#ff4d8d"))).join(""); break;
    case "wink": out = ln(`M${L - 7} ${EY + 1} Q${L} ${EY - 6} ${L + 7} ${EY + 1}`, 3) + bigEye(R); break;
    case "lashes": out = [L, R].map((x) => bigEye(x) + ln(`M${x - 7} ${EY - 6} L${x - 11} ${EY - 9} M${x + 7} ${EY - 6} L${x + 11} ${EY - 9}`, 2)).join(""); break;
    case "grumpy": out = [L, R].map((x) => bigEye(x) + lid(x, EY - 1)).join(""); break;
    case "sleepy": out = [L, R].map((x) => bigEye(x) + lid(x, EY + 1)).join(""); break;
    case "droopy": out = [L, R].map((x) => bigEye(x) + lid(x, EY) + ln(`M${x - 5} ${EY + 10} Q${x} ${EY + 12} ${x + 5} ${EY + 10}`, 1.4, shade(c.skin, -0.3))).join(""); break;
    default: out = [L, R].map((x) => bigEye(x) + `<path d="M${x + 3} ${EY - 6} l1 2 2 1 -2 1 -1 2 -1 -2 -2 -1 2 -1 Z" fill="#fff"/>`).join("");
  }
  if (c.eyeliner && !["dot", "round"].includes(c.eyeStyle)) out += ln(`M${L - 7} ${EY - 6} Q${L - 10} ${EY - 7} ${L - 13} ${EY - 10}`, 2.5) + ln(`M${R + 7} ${EY - 6} Q${R + 10} ${EY - 7} ${R + 13} ${EY - 10}`, 2.5);
  return out;
}

function mouth(c: AvatarConfig, state: string): string {
  if (["clothMask", "surgicalMask", "oniMask"].includes(c.face)) return "";
  const y = 76;
  switch (state) {
    case "open": return `<path d="M57 ${y} Q64 ${y + 11} 71 ${y} Z" fill="#7a2e3a" stroke="${INK}" stroke-width="2.2" stroke-linejoin="round"/><path d="M60 ${y + 4} Q64 ${y + 7} 68 ${y + 4}" fill="#ff8fa3"/>`;
    case "chomp": return ln(`M58 ${y + 2} L70 ${y + 2}`, 3);
    case "flat": return ln(`M60 ${y + 1} L68 ${y + 1}`);
    case "wobble": return ln(`M56 ${y + 2} q3 -4 6 0 t6 0 t6 0`);
    case "ooh": return `<ellipse cx="64" cy="${y + 2}" rx="3.6" ry="4.4" fill="#7a2e3a" stroke="${INK}" stroke-width="2"/>`;
  }
  switch (c.mouth) {
    case "grin": return `<path d="M55 ${y - 1} Q64 ${y + 11} 73 ${y - 1} Z" fill="#fff" stroke="${INK}" stroke-width="2.2" stroke-linejoin="round"/>` + ln(`M56 ${y + 1} H72`, 1, "#ccc");
    case "cat": return ln(`M56 ${y} Q60 ${y + 5} 64 ${y} Q68 ${y + 5} 72 ${y}`, 2.4);
    case "fang": return ln(`M57 ${y} Q64 ${y + 6} 71 ${y}`, 2.6) + `<path d="M66 ${y + 2} L68 ${y + 6} L70 ${y + 1.5} Z" fill="#fff" stroke="${INK}" stroke-width="1"/>`;
    case "smirk": return ln(`M58 ${y + 2} Q66 ${y + 3} 71 ${y - 2}`, 2.6);
    case "neutral": return ln(`M59 ${y + 1} L69 ${y + 1}`, 2.4);
    case "tongue": return ln(`M57 ${y} Q64 ${y + 6} 71 ${y}`, 2.6) + `<path d="M62 ${y + 3} Q64 ${y + 10} 67 ${y + 3} Z" fill="#ff6b8b" stroke="${INK}" stroke-width="1.2"/>`;
    case "ooh": return `<ellipse cx="64" cy="${y + 2}" rx="3" ry="3.6" fill="#7a2e3a" stroke="${INK}" stroke-width="2"/>`;
    case "pout": return ln(`M60 ${y + 3} Q64 ${y - 1} 68 ${y + 3}`, 2.4);
    default: return c.eyeStyle === "grumpy" ? ln(`M58 ${y + 2} Q64 ${y - 2} 70 ${y + 2}`) : ln(`M58 ${y} Q64 ${y + 6} 70 ${y}`, 2.8);
  }
}

function cheeks(c: AvatarConfig): string {
  switch (c.blushStyle) {
    case "soft": return `<ellipse cx="41" cy="72" rx="6" ry="3.5" fill="#ff8fa3" opacity=".55"/><ellipse cx="87" cy="72" rx="6" ry="3.5" fill="#ff8fa3" opacity=".55"/>`;
    case "lines": return [37, 85].map((x) => ln(`M${x} 74 l3 -4 M${x + 4} 74 l3 -4 M${x + 8} 74 l3 -4`, 1.6, "#ff6b8b")).join("");
    case "hearts": return heart(41, 72, 3.5, "#ff8fa3") + heart(87, 72, 3.5, "#ff8fa3");
    default: return "";
  }
}

function faceMark(c: AvatarConfig): string {
  const sk = shade(c.skin, -0.4);
  switch (c.faceMark) {
    case "freckles": return [38, 42, 46, 82, 86, 90].map((x, i) => circ(x, 70 + (i % 2) * 2, 1, sk)).join("");
    case "mole": return circ(73, 79, 1.3, INK);
    case "starSticker": return star(88, 76, 4, "#ffd166", "#e8a800") + star(82, 82, 2.5, "#4cc9f0", "#1d8fb8");
    case "heartSticker": return heart(40, 74, 4, "#ff4d8d");
    case "bandage": return `<g transform="rotate(-30 38 70)"><rect x="30" y="66" width="16" height="7" rx="3" fill="#f1c999" stroke="#b8875a" stroke-width="1.2"/><rect x="35" y="66" width="6" height="7" fill="#e7b885"/></g>`;
    case "noseBandage": return `<rect x="57" y="66" width="14" height="5" rx="2" fill="#f1c999" stroke="#b8875a" stroke-width="1"/>` + ln("M62 66 V71 M66 66 V71", 0.8, "#b8875a");
    case "glitter": return [[36, 66], [40, 70], [88, 66], [92, 70], [86, 72]].map(([x, y]) => star(x, y, 1.8, "#fff", "#c77dff")).join("");
    case "sweatDrop": return `<path d="M94 44 Q90 52 94 54 Q98 52 94 44 Z" fill="#9bd8ff" stroke="#3a86c8" stroke-width="1.2"/>`;
    case "angerMark": return ln("M86 34 q4 4 0 8 M92 34 q-4 4 0 8 M84 38 h4 M90 38 h4", 2, "#e63946");
    default: return "";
  }
}

function earrings(c: AvatarConfig): string {
  const xs = [30, 98], y = 74, a = c.accentColor;
  switch (c.earrings) {
    case "studs": return xs.map((x) => circ(x, y, 2, "#e9ecef", "#adb5bd", 1)).join("");
    case "hoops": return xs.map((x) => `<circle cx="${x}" cy="${y + 4}" r="4.5" fill="none" stroke="#e9c46a" stroke-width="1.8"/>`).join("");
    case "cross": return xs.map((x) => ln(`M${x} ${y} V${y + 10} M${x - 3} ${y + 4} H${x + 3}`, 1.8, "#adb5bd")).join("");
    case "starDangle": return xs.map((x) => ln(`M${x} ${y} V${y + 4}`, 1, "#adb5bd") + star(x, y + 7, 3.5, a, shade(a, -0.4))).join("");
    case "pearl": return xs.map((x) => circ(x, y + 2, 2.8, "#fffaf0", "#d6ccc2", 1)).join("");
    case "cuff": return xs.map((x) => ln(`M${x - 1} ${y - 8} Q${x + (x < 64 ? -3 : 3)} ${y - 4} ${x - 1} ${y}`, 2, "#adb5bd")).join("");
    default: return "";
  }
}

function faceGear(c: AvatarConfig): string {
  const a = c.accentColor;
  switch (c.face) {
    case "glasses": return `<rect x="${L - 10}" y="${EY - 8}" width="20" height="15" rx="4" fill="rgba(255,255,255,.18)" stroke="${INK}" stroke-width="2.2"/><rect x="${R - 10}" y="${EY - 8}" width="20" height="15" rx="4" fill="rgba(255,255,255,.18)" stroke="${INK}" stroke-width="2.2"/>` + ln(`M${L + 10} ${EY - 2} L${R - 10} ${EY - 2}`, 2);
    case "roundGlasses": return `<circle cx="${L}" cy="${EY}" r="10" fill="rgba(255,255,255,.18)" stroke="#a0702a" stroke-width="2.2"/><circle cx="${R}" cy="${EY}" r="10" fill="rgba(255,255,255,.18)" stroke="#a0702a" stroke-width="2.2"/>` + ln(`M${L + 10} ${EY} L${R - 10} ${EY}`, 2, "#a0702a");
    case "sunglasses": return `<path d="M${L - 11} ${EY - 7} H${L + 10} Q${L + 9} ${EY + 8} ${L} ${EY + 7} Q${L - 10} ${EY + 7} ${L - 11} ${EY - 7} Z" fill="#111"/><path d="M${R - 10} ${EY - 7} H${R + 11} Q${R + 10} ${EY + 7} ${R} ${EY + 7} Q${R - 9} ${EY + 8} ${R - 10} ${EY - 7} Z" fill="#111"/>` + ln(`M${L + 10} ${EY - 5} L${R - 10} ${EY - 5}`, 2.5, "#111");
    case "heartShades": return heart(L, EY - 1, 8, "#ff4d8d") + heart(R, EY - 1, 8, "#ff4d8d") + ln(`M${L + 8} ${EY - 4} L${R - 8} ${EY - 4}`, 2, "#c9184a");
    case "starShades": return star(L, EY, 11, "#ffd166", "#e8a800") + star(R, EY, 11, "#ffd166", "#e8a800") + ln(`M${L + 7} ${EY - 2} L${R - 7} ${EY - 2}`, 2, "#e8a800");
    case "pixelShades": return `<path d="M36 56 H92 V60 H86 V64 H80 V68 H72 V64 H68 V60 H60 V64 H56 V68 H48 V64 H42 V60 H36 Z" fill="#111"/><rect x="40" y="60" width="4" height="4" fill="#fff"/><rect x="72" y="60" width="4" height="4" fill="#fff"/>`;
    case "visor": return `<path d="M32 56 Q64 50 96 56 L94 68 Q64 63 34 68 Z" fill="${a}" fill-opacity=".85" stroke="${shade(a, -0.4)}" stroke-width="2"/>` + ln("M38 58 Q50 56 60 57", 1.5, "#fff");
    case "monocle": return `<circle cx="${R}" cy="${EY}" r="9" fill="rgba(255,255,255,.2)" stroke="#c9a227" stroke-width="2.2"/>` + ln(`M${R + 6} ${EY + 7} Q${R + 10} ${EY + 22} ${R + 4} ${EY + 30}`, 1.2, "#c9a227");
    case "eyepatch": return `<ellipse cx="${R}" cy="${EY}" rx="10" ry="11" fill="#111"/>` + ln(`M${R - 8} ${EY - 7} L40 40`, 2, "#111") + ln(`M${R + 8} ${EY - 6} L99 56`, 2, "#111");
    case "clothMask": return `<path d="M34 70 Q64 64 94 70 Q92 88 64 92 Q36 88 34 70 Z" fill="${a}" stroke="${shade(a, -0.4)}" stroke-width="2"/>` + ln("M46 78 Q64 82 82 78", 1.5, shade(a, -0.3));
    case "surgicalMask": return `<path d="M40 68 Q64 64 88 68 L86 84 Q64 90 42 84 Z" fill="#f8f9fa" stroke="#ced4da" stroke-width="1.8"/>` + ln("M44 74 H84 M45 79 H83", 1, "#dee2e6") + ln("M40 70 L31 66 M88 70 L97 66", 1.2, "#ced4da");
    case "oniMask": return `<path d="M36 70 Q64 64 92 70 Q90 90 64 92 Q38 90 36 70 Z" fill="#212529" stroke="#000" stroke-width="2"/><path d="M50 78 L54 86 L58 78 Z M70 78 L74 86 L78 78 Z" fill="#fff"/>` + ln("M44 76 Q64 80 84 76", 1.5, "#e63946");
    default: return "";
  }
}

// ================================================================ clothes

function patternDef(c: AvatarConfig, uid: string): string {
  const col = isDark(c.topColor) ? shade(c.topColor, 0.35) : shade(c.topColor, -0.25);
  const id = `pt${uid}`;
  const P = (w: number, h: number, inner: string) => `<pattern id="${id}" width="${w}" height="${h}" patternUnits="userSpaceOnUse">${inner}</pattern>`;
  switch (c.pattern) {
    case "stripes": return P(6, 6, `<rect width="6" height="2.5" fill="${col}"/>`);
    case "plaid": return P(10, 10, `<rect width="10" height="3" fill="${col}" opacity=".6"/><rect width="3" height="10" fill="${col}" opacity=".6"/><rect x="6" width="1" height="10" fill="${c.accentColor}" opacity=".6"/>`);
    case "polka": return P(8, 8, `<circle cx="4" cy="4" r="1.6" fill="${col}"/>`);
    case "stars": return P(12, 12, star(6, 6, 3, col, col));
    case "hearts": return P(10, 10, heart(5, 5, 2.4, col));
    case "camo": return P(16, 16, `<ellipse cx="4" cy="5" rx="5" ry="3" fill="${col}"/><ellipse cx="12" cy="12" rx="5" ry="3" fill="${shade(col, -0.2)}"/><ellipse cx="13" cy="3" rx="3" ry="2" fill="${shade(col, 0.2)}"/>`);
    case "checker": return P(8, 8, `<rect width="4" height="4" fill="${col}"/><rect x="4" y="4" width="4" height="4" fill="${col}"/>`);
    case "argyle": return P(12, 12, `<path d="M6 0 L12 6 L6 12 L0 6 Z" fill="${col}" opacity=".7"/><path d="M0 0 L12 12 M12 0 L0 12" stroke="${c.accentColor}" stroke-width=".6"/>`);
    case "gingham": return P(8, 8, `<rect width="8" height="4" fill="${col}" opacity=".45"/><rect width="4" height="8" fill="${col}" opacity=".45"/>`);
    case "leopard": return P(14, 14, [[3, 3], [10, 5], [5, 10], [12, 12]].map(([x, y]) => `<ellipse cx="${x}" cy="${y}" rx="2.2" ry="1.6" fill="${shade(col, 0.15)}" stroke="${shade(col, -0.4)}" stroke-width=".9" stroke-dasharray="2 1"/>`).join(""));
    case "cherries": return P(14, 14, `<path d="M5 9 Q6 4 9 2 M9 9 Q8 5 9 2" stroke="#2f9e44" stroke-width=".8" fill="none"/>` + circ(5, 10, 2, "#e03131") + circ(9, 10, 2, "#e03131"));
    default: return "";
  }
}

function legs(c: AvatarConfig, p: Pose): string {
  const f = p.feet, b = c.bottomColor, bs = shade(b, -0.35), sk = c.skin;
  const x1 = 50 + f * 2, x2 = 68 - f * 2;
  const leg = (x: number, fill: string, w = 10) => `<rect x="${x - (w - 10) / 2}" y="100" width="${w}" height="12" rx="4" fill="${fill}"/>`;
  let out = "";
  if (c.top === "onesie") return leg(x1, c.topColor) + leg(x2, c.topColor);
  switch (c.bottoms) {
    case "shorts": case "skirt": case "pleated": out = leg(x1, sk) + leg(x2, sk); break; // the garment itself is drawn by bottomsFront()
    case "wideLeg": out = leg(x1, b, 13) + leg(x2, b, 13); break;
    case "flared": out = [x1, x2].map((x) => `<path d="M${x} 100 H${x + 10} L${x + 12} 112 H${x - 2} Z" fill="${b}"/>`).join("") + ln(`M${x1 + 5} 102 V110 M${x2 + 5} 102 V110`, 0.8, shade(b, 0.3)); break;
    case "cargo": out = leg(x1, b, 11) + leg(x2, b, 11) + `<rect x="${x1 - 1}" y="103" width="5" height="4" fill="${bs}"/><rect x="${x2 + 6}" y="103" width="5" height="4" fill="${bs}"/>`; break;
    case "joggers": out = leg(x1, b) + leg(x2, b) + `<rect x="${x1}" y="108" width="10" height="3" fill="${bs}"/><rect x="${x2}" y="108" width="10" height="3" fill="${bs}"/>`; break;
    case "leggings": out = leg(x1, b, 9) + leg(x2, b, 9); break;
    case "baggy": out = [x1, x2].map((x) => `<path d="M${x - 2} 100 H${x + 12} L${x + 13} 113 H${x - 3} Z" fill="${b}"/>`).join("") + ln(`M${x1 + 5} 102 V112 M${x2 + 5} 102 V112`, 0.8, shade(b, 0.3)) + ln(`M${x1 - 2} 111 H${x1 + 12} M${x2 - 2} 111 H${x2 + 12}`, 1, bs); break;
    case "jorts": out = leg(x1, sk) + leg(x2, sk) + [x1, x2].map((x) => `<path d="M${x - 2} 100 H${x + 12} L${x + 12} 107 H${x - 2} Z" fill="${b}"/>` + ln(`M${x - 2} 107 H${x + 12}`, 1, shade(b, 0.4))).join(""); break;
    case "tennisSkirt": out = leg(x1, sk) + leg(x2, sk); break;
    default: out = leg(x1, b) + leg(x2, b) + ln(`M${x1 + 5} 102 V110 M${x2 + 5} 102 V110`, 0.8, shade(b, 0.3)); // jeans
  }
  return out;
}

/** Shorts and skirts sit over the top's hem, so they're drawn after the top. */
const LONG_TOPS = ["sundress", "robe", "onesie", "labCoat"];
function bottomsFront(c: AvatarConfig): string {
  if (LONG_TOPS.includes(c.top)) return "";
  const b = c.bottomColor, bs = shade(b, -0.35);
  switch (c.bottoms) {
    case "shorts": return shape("M43 103 Q64 107 85 103 L86 110 H67 L64 107 L61 110 H42 Z", b, bs, 1.5);
    case "skirt": return shape("M43 102 Q64 106 85 102 L91 112 Q64 116 37 112 Z", b, bs, 1.5);
    case "tennisSkirt": return shape("M43 102 Q64 105 85 102 L89 110 Q64 113 39 110 Z", b, bs, 1.5) + ln("M49 104 L47 111 M56 104 L55 112 M64 105 V112 M72 104 L73 112 M79 104 L81 111", 1, bs) + ln("M40 109 Q64 112 88 109", 1.2, "#fff");
    case "pleated": return shape("M43 102 Q64 106 85 102 L91 112 Q64 116 37 112 Z", b, bs, 1.5) + ln("M51 104 L47 113 M59 105 L57 114 M69 105 L71 114 M77 104 L81 113", 1.2, bs);
    default: return "";
  }
}

function shoes(c: AvatarConfig, p: Pose): string {
  const s = c.shoeColor, ss = shade(s, -0.4), a = c.accentColor;
  const xs = [55 + p.feet * 2, 73 - p.feet * 2];
  return xs.map((x) => {
    switch (c.shoes) {
      case "highTops": return `<path d="M${x - 5} 106 H${x + 4} V112 H${x + 7} Q${x + 8} 115 ${x + 5} 115 H${x - 6} Q${x - 8} 115 ${x - 7} 112 Z" fill="${s}" stroke="${ss}" stroke-width="1.2"/>` + ln(`M${x - 6} 114 H${x + 7}`, 1.6, "#fff");
      case "chunky": return `<ellipse cx="${x}" cy="112" rx="8.5" ry="4.5" fill="${s}" stroke="${ss}" stroke-width="1.2"/><rect x="${x - 8}" y="113" width="16" height="3" rx="1.5" fill="#f1f3f5" stroke="#adb5bd" stroke-width=".8"/>` + ln(`M${x - 4} 110 l4 2 l4 -2`, 1.2, a);
      case "boots": return `<path d="M${x - 5} 104 H${x + 4} V111 H${x + 7} V115 H${x - 6} Z" fill="#212529" stroke="#000" stroke-width="1.2"/>` + ln(`M${x - 4} 106 H${x + 3} M${x - 4} 108.5 H${x + 3}`, 0.8, "#6c757d");
      case "platform": return `<path d="M${x - 5} 103 H${x + 4} V110 H${x + 7} V113 H${x - 6} Z" fill="#212529"/><rect x="${x - 7}" y="113" width="15" height="4" rx="1" fill="#000"/>`;
      case "loafers": return `<ellipse cx="${x}" cy="112" rx="7" ry="3.5" fill="#4a2e22" stroke="#2a1810" stroke-width="1"/>` + ln(`M${x - 2} 110 H${x + 3}`, 1, "#c9a227");
      case "sandals": return `<ellipse cx="${x}" cy="113.5" rx="7.5" ry="2" fill="#8b5e3c"/>` + ln(`M${x - 4} 111 L${x + 4} 113 M${x + 4} 111 L${x - 4} 113`, 1.4, "#8b5e3c");
      case "bunnySlippers": return `<ellipse cx="${x}" cy="112" rx="8" ry="4.5" fill="#fff" stroke="#ced4da" stroke-width="1.2"/><ellipse cx="${x - 3}" cy="107" rx="1.8" ry="4" fill="#fff" stroke="#ced4da" stroke-width="1"/><ellipse cx="${x + 3}" cy="107" rx="1.8" ry="4" fill="#fff" stroke="#ced4da" stroke-width="1"/>` + circ(x + 4, 111, 0.9, INK);
      case "maryJanes": return `<ellipse cx="${x}" cy="112" rx="7" ry="3.6" fill="${s}" stroke="${ss}" stroke-width="1.2"/>` + ln(`M${x - 4} 109 Q${x} 107 ${x + 4} 109`, 1.6, ss) + circ(x + 3, 109.5, 0.9, "#ffd166") + `<rect x="${x - 2}" y="104" width="5" height="6" fill="#fff" opacity=".9"/>`;
      case "clogs": return `<path d="M${x - 7} 113 Q${x - 8} 106 ${x} 106 Q${x + 9} 106 ${x + 8} 113 Z" fill="${s}" stroke="${ss}" stroke-width="1.2"/>` + [-3, 0, 3].map((d) => circ(x + d, 109, 0.9, ss)).join("") + circ(x + 4, 111, 1.6, a);
      case "retroTrainers": return `<ellipse cx="${x}" cy="112" rx="8" ry="3.4" fill="${s}" stroke="${ss}" stroke-width="1.2"/><rect x="${x - 8}" y="113.5" width="16" height="2" rx="1" fill="#c9a227"/>` + ln(`M${x - 4} 109 L${x - 1} 113 M${x - 1} 109 L${x + 2} 113 M${x + 2} 109 L${x + 5} 113`, 1.1, a);
      case "rainBoots": return `<path d="M${x - 5} 103 H${x + 4} V111 H${x + 7} V115 H${x - 6} Z" fill="${s}" stroke="${ss}" stroke-width="1.2"/>`;
      default: return `<ellipse cx="${x}" cy="112" rx="7.5" ry="3.8" fill="${s}" stroke="${ss}" stroke-width="1.2"/>` + ln(`M${x - 4} 111 Q${x} 109 ${x + 4} 111`, 1.2, a); // sneakers
    }
  }).join("");
}

function torso(c: AvatarConfig, p: Pose, uid: string): { back: string; front: string } {
  const t = c.top, o = c.topColor, os = shade(o, -0.35), a = c.accentColor, sk = c.skin, f = p.feet;
  const armL = 42 - f, armR = 86 + f;
  const base = shape(TORSO, o, os, 2.5);
  const patt = c.pattern !== "none" ? `<path d="${TORSO}" fill="url(#pt${uid})"/>` : "";
  const rightArm = (svg: string) => (p.wave ? `<g transform="rotate(${p.wave} ${armR} 87)">${svg}</g>` : svg);
  const sleeve = (col: string, short = false) =>
    short
      ? `<ellipse cx="${armL}" cy="94" rx="5" ry="8" fill="${sk}" stroke="${shade(sk, -0.25)}" stroke-width="1.5"/><ellipse cx="${armL + 1}" cy="89" rx="6" ry="4.5" fill="${col}" stroke="${shade(col, -0.35)}" stroke-width="1.5"/>` +
        rightArm(`<ellipse cx="${armR}" cy="94" rx="5" ry="8" fill="${sk}" stroke="${shade(sk, -0.25)}" stroke-width="1.5"/><ellipse cx="${armR - 1}" cy="89" rx="6" ry="4.5" fill="${col}" stroke="${shade(col, -0.35)}" stroke-width="1.5"/>`)
      : `<ellipse cx="${armL}" cy="94" rx="6" ry="9" fill="${col}" stroke="${shade(col, -0.35)}" stroke-width="2"/>` + rightArm(`<ellipse cx="${armR}" cy="94" rx="6" ry="9" fill="${col}" stroke="${shade(col, -0.35)}" stroke-width="2"/>`);
  const hands = circ(armL, 103, 3.5, sk, shade(sk, -0.3), 1.2) + rightArm(circ(armR, 103, 3.5, sk, shade(sk, -0.3), 1.2));
  const under = (col = "#f8f9fa") => `<path d="M58 84 L64 106 L70 84 Z" fill="${col}"/>`;
  let detail = "", arms = sleeve(o), extraBack = "";
  switch (t) {
    case "tee": arms = sleeve(o, true); detail = ln("M56 85 Q64 90 72 85", 2, os); break;
    case "graphicTee": arms = sleeve(o, true); detail = circ(64, 96, 6, "#ffd166", "#e8a800", 1.2) + circ(62, 95, 0.9, INK) + circ(66, 95, 0.9, INK) + ln("M61.5 97.5 Q64 100 66.5 97.5", 1, INK); break;
    case "tank": arms = sleeve(sk) ; detail = ln("M54 84 V88 M74 84 V88", 2.5, os); break;
    case "hoodie": detail = `<path d="M50 97 H78 V105 H50 Z" fill="${shade(o, -0.12)}" stroke="${os}" stroke-width="1.5"/>` + ln("M58 88 V96 M70 88 V96", 1.8, "#fff"); extraBack = shape("M42 86 Q40 74 64 74 Q88 74 86 86 Q64 80 42 86 Z", shade(o, -0.08), os, 2); break;
    case "zipHoodie": detail = ln("M64 84 V108", 1.8, shade(o, -0.5)) + `<rect x="62.5" y="90" width="3" height="4" fill="#adb5bd"/>` + ln("M58 88 V95 M70 88 V95", 1.6, "#fff"); extraBack = shape("M42 86 Q40 74 64 74 Q88 74 86 86 Q64 80 42 86 Z", shade(o, -0.08), os, 2); break;
    case "jacket": detail = under() + ln("M58 84 L62 108 M70 84 L66 108", 2, "#d8b26a"); break;
    case "varsity": arms = sleeve("#f8f9fa"); detail = under(shade(o, -0.2)) + ln("M44 104 H84", 2.5, "#f8f9fa") + `<text x="47" y="99" font-family="Arial" font-weight="bold" font-size="9" fill="#f8f9fa">V</text>`; break;
    case "puffer": detail = ln("M44 92 Q64 96 84 92 M43 99 Q64 103 85 99", 2, os) + ln("M64 84 V108", 1.5, os); arms = sleeve(o) + ln(`M${armL - 5} 94 H${armL + 5} M${armR - 5} 94 H${armR + 5}`, 1.5, os); break;
    case "denimJacket": detail = under() + ln("M58 84 L61 108 M70 84 L67 108", 1.5, shade(o, 0.4)) + `<rect x="48" y="90" width="7" height="5" fill="none" stroke="${shade(o, 0.4)}" stroke-width="1"/><rect x="73" y="90" width="7" height="5" fill="none" stroke="${shade(o, 0.4)}" stroke-width="1"/>`; break;
    case "leather": detail = under("#212529") + [48, 52, 76, 80].map((x) => circ(x, 88, 1.2, "#dee2e6")).join("") + ln("M58 84 L62 108 M70 84 L66 108", 1.5, "#adb5bd"); break;
    case "flannel": detail = `<path d="${TORSO}" fill="url(#fl${uid})"/>` + ln("M64 84 V108", 1.5, os); break;
    case "cardigan": detail = under("#f8f9fa") + [90, 96, 102].map((y) => circ(61, y, 1.2, shade(o, -0.4))).join(""); break;
    case "sweater": detail = ln("M48 100 H80 M47 104 H81", 1.5, os) + `<path d="M54 84 Q64 92 74 84" fill="none" stroke="${os}" stroke-width="3"/>`; break;
    case "knitVest": arms = sleeve("#f8f9fa"); detail = `<path d="M56 84 L64 94 L72 84" fill="#f8f9fa" stroke="${os}" stroke-width="2"/>` + ln("M50 96 L56 102 L50 108 M78 96 L72 102 L78 108", 1.4, os); break;
    case "turtleneck": detail = `<rect x="54" y="80" width="20" height="7" rx="3" fill="${o}" stroke="${os}" stroke-width="1.5"/>` + ln("M58 81 V86 M64 81 V86 M70 81 V86", 1, os); break;
    case "blazer": detail = under("#f8f9fa") + `<path d="M62 86 L64 100 L66 86 Z" fill="${a}"/>` + circ(60, 100, 1.2, "#c9a227") + `<rect x="73" y="92" width="7" height="4" fill="${shade(o, 0.2)}"/>`; break;
    case "sailor": detail = `<path d="M44 86 L64 84 L84 86 L80 98 L64 90 L48 98 Z" fill="${c.bottomColor}" stroke="${shade(c.bottomColor, -0.3)}" stroke-width="1.5"/>` + ln("M46 92 L60 88 M82 92 L68 88", 1.5, "#fff") + `<path d="M58 90 L64 96 L70 90 L68 104 L64 98 L60 104 Z" fill="${a}"/>`; break;
    case "jersey": arms = sleeve(o, true); detail = `<text x="56" y="103" font-family="Arial Black, Arial" font-weight="900" font-size="13" fill="${a}">7</text>` + ln("M44 88 H84", 0, os); break;
    case "trackJacket": detail = ln("M64 84 V108", 1.8, shade(o, -0.5)) + ln(`M${armL - 3} 87 V101 M${armR + 3} 87 V101`, 2, "#fff"); arms = sleeve(o) + ln(`M${armL - 2} 87 V101 M${armR + 2} 87 V101`, 1.6, "#fff"); break;
    case "techVest": arms = sleeve("#343a40"); detail = `<rect x="48" y="88" width="12" height="9" rx="1" fill="${shade(o, -0.15)}" stroke="${os}" stroke-width="1"/><rect x="68" y="88" width="12" height="9" rx="1" fill="${shade(o, -0.15)}" stroke="${os}" stroke-width="1"/>` + ln("M46 100 H82", 2, a) + ln("M54 84 V88 M74 84 V88", 2, "#111"); break;
    case "overalls": arms = sleeve("#f8f9fa", true); detail = `<path d="M50 90 H78 V106 Q64 110 50 106 Z" fill="${o}" stroke="${os}" stroke-width="1.5"/>` + ln("M52 84 L52 90 M76 84 L76 90", 2.5, o) + circ(52, 91, 1.4, "#e9c46a") + circ(76, 91, 1.4, "#e9c46a") + `<rect x="59" y="94" width="10" height="6" fill="none" stroke="${os}" stroke-width="1"/>`; break;
    case "labCoat": arms = sleeve("#f8f9fa"); detail = shape(TORSO, "#f8f9fa", "#ced4da", 2.5) + under(o) + ln("M58 84 L62 110 M70 84 L66 110", 1.5, "#ced4da") + `<rect x="72" y="92" width="7" height="5" fill="none" stroke="#ced4da"/>` + ln("M74 91 V95", 1.5, "#4361ee"); break;
    case "raincoat": detail = ln("M64 84 V108", 1.5, os) + [90, 96, 102].map((y) => `<rect x="61" y="${y}" width="6" height="2" rx="1" fill="${os}"/>`).join(""); extraBack = shape("M42 86 Q40 72 64 72 Q88 72 86 86 Q64 80 42 86 Z", o, os, 2); break;
    case "apron": arms = sleeve("#f8f9fa", true); detail = `<path d="M50 88 H78 L80 108 Q64 112 48 108 Z" fill="#fffdf7" stroke="#d6ccc2" stroke-width="1.5"/>` + ln("M50 88 L56 84 M78 88 L72 84", 1.5, "#d6ccc2") + heart(64, 98, 3, a); break;
    case "idol": arms = sleeve(o, true); detail = `<path d="M42 102 Q46 110 50 104 Q54 112 58 104 Q62 112 66 104 Q70 112 74 104 Q78 112 82 104 Q86 110 86 102 Z" fill="#fff" stroke="#dee2e6" stroke-width="1"/>` + `<path d="M64 88 L56 84 L56 92 Z M64 88 L72 84 L72 92 Z" fill="${a}"/>` + star(64, 97, 3, "#ffd166"); break;
    case "sundress": arms = sleeve(sk); detail = shape("M46 88 Q64 84 82 88 L92 110 Q64 116 36 110 Z", o, os, 2) + ln("M52 84 V88 M76 84 V88", 1.5, os); break;
    case "onesie": detail = `<ellipse cx="64" cy="98" rx="10" ry="8" fill="${shade(o, 0.5)}"/>` + ln("M64 86 V108", 1, os); extraBack = shape("M40 84 Q36 64 64 64 Q92 64 88 84 Q64 78 40 84 Z", o, os, 2); break;
    case "kimono": detail = ln("M52 84 L70 104", 3, os) + ln("M76 84 L62 96", 3, os) + `<rect x="43" y="97" width="42" height="7" fill="${a}" stroke="${shade(a, -0.3)}" stroke-width="1.5"/>`; break;
    case "gi": detail = `<path d="M54 84 L64 98 L74 84" fill="none" stroke="${shade(o, 0.5)}" stroke-width="3"/><rect x="43" y="99" width="42" height="5" fill="${a}"/>` + ln("M76 101 L82 108 M76 101 L80 109", 3, a); break;
    case "armor": detail = `<path d="M50 88 H78 L76 102 Q64 106 52 102 Z" fill="${shade(o, 0.3)}" stroke="${os}" stroke-width="1.5"/>` + circ(64, 94, 3, a) + `<ellipse cx="${armL}" cy="88" rx="9" ry="6" fill="${shade(o, 0.2)}" stroke="${os}" stroke-width="2"/><ellipse cx="${armR}" cy="88" rx="9" ry="6" fill="${shade(o, 0.2)}" stroke="${os}" stroke-width="2"/>`; break;
    case "robe": detail = shape("M48 104 Q64 112 80 104 L86 110 Q64 118 42 110 Z", o, os, 2) + ln("M64 86 V110", 2, a) + circ(64, 90, 2.5, a); break;
    case "quarterZip": detail = `<path d="M56 83 Q64 80 72 83 L72 88 Q64 85 56 88 Z" fill="${o}" stroke="${os}" stroke-width="1.5"/>` + ln("M64 84 V96", 1.8, shade(o, -0.5)) + `<rect x="62.5" y="94" width="3" height="4" rx="1" fill="#adb5bd"/>`; break;
    case "barnJacket": detail = under("#f8f9fa") + `<path d="M54 84 L60 90 L58 84 Z M74 84 L68 90 L70 84 Z" fill="#5c3d2e"/>` + ln("M58 84 L62 108 M70 84 L66 108", 1.5, os) + `<rect x="47" y="96" width="8" height="7" rx="1" fill="none" stroke="${os}" stroke-width="1.2"/><rect x="73" y="96" width="8" height="7" rx="1" fill="none" stroke="${os}" stroke-width="1.2"/>` + `<path d="M52 82 Q64 79 76 82 L74 86 Q64 83 54 86 Z" fill="#5c3d2e"/>`; break;
    case "bowBlouse": arms = sleeve(o) + `<ellipse cx="${armL}" cy="88" rx="7" ry="5" fill="${o}" stroke="${os}" stroke-width="1.5"/>` + rightArm(`<ellipse cx="${armR}" cy="88" rx="7" ry="5" fill="${o}" stroke="${os}" stroke-width="1.5"/>`); detail = `<path d="M64 88 L55 83 Q52 88 55 93 Z M64 88 L73 83 Q76 88 73 93 Z" fill="${a}" stroke="${shade(a, -0.35)}" stroke-width="1.2"/>` + circ(64, 88, 2.4, shade(a, -0.15)) + ln("M63 90 L60 100 M65 90 L68 100", 1.6, a); break;
    case "rugby": detail = `<path d="M56 84 L64 84 L72 84 L70 90 L58 90 Z" fill="#f8f9fa" stroke="${os}" stroke-width="1.2"/>` + ln("M44 95 H84 M43 101 H85", 3.5, a) + ln("M64 90 V95", 1.5, os) + circ(64, 92, 0.9, os); arms = sleeve(o) + ln(`M${armL - 5} 96 H${armL + 5} M${armR - 5} 96 H${armR + 5}`, 2.5, a); break;
    case "bomber": detail = ln("M64 84 V108", 1.8, shade(o, -0.5)) + `<rect x="43" y="104" width="42" height="4" fill="${shade(o, -0.25)}"/>` + `<path d="M56 83 Q64 80 72 83 L71 86 Q64 84 57 86 Z" fill="${shade(o, -0.25)}"/>` + `<rect x="72" y="88" width="6" height="2" fill="${a}"/>`; arms = sleeve(o) + ln(`M${armL - 4} 101 H${armL + 4} M${armR - 4} 101 H${armR + 4}`, 2.5, shade(o, -0.25)); break;
  }
  const flannelDef = t === "flannel" ? `<defs><pattern id="fl${uid}" width="10" height="10" patternUnits="userSpaceOnUse"><rect width="10" height="4" fill="${shade(o, -0.3)}" opacity=".7"/><rect width="4" height="10" fill="${shade(o, -0.3)}" opacity=".7"/></pattern></defs>` : "";
  return { back: extraBack, front: flannelDef + base + patt + arms + hands + detail };
}

function neck(c: AvatarConfig): string {
  const a = c.accentColor, as = shade(a, -0.4);
  switch (c.neck) {
    case "scarf": return shape("M38 86 Q64 76 90 86 Q92 94 86 96 Q64 104 42 96 Q36 92 38 86 Z", a, as) + shape("M44 94 Q38 104 32 110 L40 108 Q44 102 50 98 Z", a, as, 1.5);
    case "bowtie": return `<path d="M64 89 L54 84 L54 94 Z M64 89 L74 84 L74 94 Z" fill="${a}" stroke="${as}" stroke-width="1.5" stroke-linejoin="round"/>` + circ(64, 89, 2.5, shade(a, -0.2));
    case "tie": return `<path d="M61 85 H67 L65 89 L68 104 L64 108 L60 104 L63 89 Z" fill="${a}" stroke="${as}" stroke-width="1.2"/>`;
    case "bell": return ln("M46 86 Q64 92 82 86", 4, a) + circ(64, 93, 4.5, "#ffd166", "#c9952b") + ln("M61 94 H67", 1.2, "#c9952b");
    case "choker": return ln("M48 85 Q64 90 80 85", 3, "#111") + circ(64, 89.5, 1.8, a);
    case "chain": return `<path d="M48 85 Q64 100 80 85" fill="none" stroke="#ced4da" stroke-width="2" stroke-dasharray="2 1.5"/>` + `<path d="M52 85 Q64 96 76 85" fill="none" stroke="#e9c46a" stroke-width="1.5" stroke-dasharray="2 1.5"/>`;
    case "pearls": return [48, 52, 56, 60, 64, 68, 72, 76, 80].map((x) => circ(x, 86 + Math.sin(((x - 48) / 32) * Math.PI) * 6, 1.8, "#fffaf0", "#d6ccc2", 0.6)).join("");
    case "crossNecklace": return ln("M50 85 Q64 94 78 85", 1, "#adb5bd") + ln("M64 92 V101 M60.5 95 H67.5", 2, "#adb5bd");
    case "headphones": return ln("M42 90 Q64 100 86 90", 3, "#343a40") + `<ellipse cx="44" cy="90" rx="6" ry="5" fill="${a}" stroke="#343a40" stroke-width="2"/><ellipse cx="84" cy="90" rx="6" ry="5" fill="${a}" stroke="#343a40" stroke-width="2"/>`;
    case "lanyard": return ln("M52 85 L62 100 M76 85 L66 100", 2, a) + `<rect x="58" y="100" width="12" height="9" rx="1.5" fill="#f8f9fa" stroke="#adb5bd" stroke-width="1"/>` + circ(62, 104, 1.6, "#adb5bd") + ln("M65 103 H68 M65 106 H68", 0.8, "#adb5bd");
    case "neckerchief": return `<path d="M50 86 H78 L64 98 Z" fill="${a}" stroke="${as}" stroke-width="1.5"/>`;
    case "ruff": return [50, 56, 62, 68, 74, 80].map((x) => `<ellipse cx="${x - 1}" cy="87" rx="4.5" ry="3.5" fill="#fff" stroke="#dee2e6" stroke-width="1"/>`).join("");
    case "cameraStrap": return ln("M48 85 L72 100", 1.8, "#6c757d") + `<rect x="68" y="96" width="13" height="9" rx="2" fill="#343a40"/>` + circ(74.5, 100.5, 2.8, "#adb5bd", "#111", 1) + `<rect x="70" y="95" width="4" height="2" fill="#343a40"/>`;
    case "ribbonChoker": return ln("M48 85 Q64 90 80 85", 3, a) + `<path d="M64 89 L58 85 L58 93 Z M64 89 L70 85 L70 93 Z" fill="${a}" stroke="${as}" stroke-width="1"/>` + circ(64, 89, 1.6, shade(a, -0.2)) + ln("M63 90 L61 97 M65 90 L67 97", 1.2, a);
    case "beads": return [48, 51.5, 55, 58.5, 62, 65.5, 69, 72.5, 76, 79.5].map((x, k) => circ(x, 86 + Math.sin(((x - 48) / 32) * Math.PI) * 6, 1.7, ["#ff8fc7", "#ffd166", "#4cc9f0", "#80ed99", "#c77dff"][k % 5], "#fff", 0.4)).join("");
    case "pearlBow": return [48, 52, 56, 60, 64, 68, 72, 76, 80].map((x) => circ(x, 86 + Math.sin(((x - 48) / 32) * Math.PI) * 6, 1.7, "#fffaf0", "#d6ccc2", 0.6)).join("") + `<path d="M78 86 L73 82 L73 90 Z M78 86 L83 82 L83 90 Z" fill="${a}" stroke="${as}" stroke-width="1"/>`;
    case "medal": return ln("M56 84 L64 96 L72 84", 2.5, a) + circ(64, 99, 4, "#e9c46a", "#c9952b") + star(64, 99, 2.2, "#fff3b0", "#fff3b0");
    default: return "";
  }
}

function backItem(c: AvatarConfig, p: Pose): string {
  const a = c.accentColor, as = shade(a, -0.35), h = c.hairColor, hs = shade(h, -0.35);
  switch (c.back) {
    case "katana": return ln("M34 112 L98 46", 6, "#2b2330") + `<path d="M93 44 L101 52" stroke="#c9a227" stroke-width="4" stroke-linecap="round"/>` + ln("M98 47 L110 33", 5, a) + ln("M101 44 L104 42 M104 40 L107 38", 1.2, "#fff");
    case "cape": return shape("M44 84 Q30 104 34 118 Q64 112 94 118 Q98 104 84 84 Z", a, as);
    case "angelWings": return shape("M44 88 Q18 70 10 86 Q20 90 14 98 Q26 100 22 106 Q36 104 46 96 Z", "#fff", "#ced4da") + shape("M84 88 Q110 70 118 86 Q108 90 114 98 Q102 100 106 106 Q92 104 82 96 Z", "#fff", "#ced4da");
    case "batWings": return shape("M46 90 L14 72 Q16 86 10 90 Q20 92 16 100 Q28 96 30 104 Q38 96 46 98 Z", "#3c1f4a", "#1f0f27") + shape("M82 90 L114 72 Q112 86 118 90 Q108 92 112 100 Q100 96 98 104 Q90 96 82 98 Z", "#3c1f4a", "#1f0f27");
    case "dragonWings": return shape("M46 88 L10 60 L16 76 L6 78 L18 88 L10 96 L26 96 L24 106 L46 98 Z", a, as) + shape("M82 88 L118 60 L112 76 L122 78 L110 88 L118 96 L102 96 L104 106 L82 98 Z", a, as) + ln("M46 90 L16 66 M82 90 L112 66", 1.5, as);
    case "fairyWings": return `<ellipse cx="30" cy="80" rx="18" ry="11" transform="rotate(-25 30 80)" fill="${a}" fill-opacity=".45" stroke="${as}" stroke-width="1.5"/><ellipse cx="32" cy="100" rx="11" ry="7" transform="rotate(25 32 100)" fill="${a}" fill-opacity=".45" stroke="${as}" stroke-width="1.5"/><ellipse cx="98" cy="80" rx="18" ry="11" transform="rotate(25 98 80)" fill="${a}" fill-opacity=".45" stroke="${as}" stroke-width="1.5"/><ellipse cx="96" cy="100" rx="11" ry="7" transform="rotate(-25 96 100)" fill="${a}" fill-opacity=".45" stroke="${as}" stroke-width="1.5"/>`;
    case "backpack": return `<rect x="${78 + p.feet}" y="84" width="20" height="24" rx="6" fill="${a}" stroke="${as}" stroke-width="2"/><rect x="${81 + p.feet}" y="96" width="14" height="8" rx="2" fill="${shade(a, -0.15)}"/>`;
    case "plushBackpack": return `<circle cx="${92 + p.feet}" cy="94" r="12" fill="#c69c72" stroke="#8b5e3c" stroke-width="2"/>${circ(84 + p.feet, 83, 4.5, "#c69c72", "#8b5e3c", 2)}${circ(100 + p.feet, 83, 4.5, "#c69c72", "#8b5e3c", 2)}${circ(89 + p.feet, 92, 1.4, INK)}${circ(96 + p.feet, 92, 1.4, INK)}<ellipse cx="${92.5 + p.feet}" cy="97" rx="3.5" ry="2.5" fill="#e9d5bd"/>`;
    case "guitar": return ln("M34 100 L14 58", 4, "#5c3d2e") + `<rect x="9" y="48" width="8" height="10" rx="2" fill="#3a2a24" transform="rotate(-25 13 53)"/>` + `<ellipse cx="34" cy="104" rx="11" ry="9" fill="${a}" stroke="${as}" stroke-width="2"/><ellipse cx="28" cy="94" rx="8" ry="7" fill="${a}" stroke="${as}" stroke-width="2"/>` + circ(31, 100, 2.6, "#212529");
    case "skateboard": return `<rect x="92" y="62" width="9" height="50" rx="4.5" fill="${a}" stroke="${as}" stroke-width="1.5"/>` + circ(104, 70, 2.6, "#f8f9fa", "#adb5bd", 1) + circ(104, 104, 2.6, "#f8f9fa", "#adb5bd", 1) + ln("M95 70 H99 M95 104 H99", 1.5, "#adb5bd");
    case "jetpack": return `<rect x="24" y="78" width="12" height="24" rx="5" fill="#adb5bd" stroke="#495057" stroke-width="2"/><rect x="92" y="78" width="12" height="24" rx="5" fill="#adb5bd" stroke="#495057" stroke-width="2"/>` + ln("M30 84 V96 M98 84 V96", 1.5, a) + `<path d="M25 102 L30 116 L35 102 Z M93 102 L98 116 L103 102 Z" fill="#ffd166"/><path d="M27.5 102 L30 109 L32.5 102 Z M95.5 102 L98 109 L100.5 102 Z" fill="#f77f00"/>`;
    case "quiver": return `<g transform="rotate(-28 30 84)"><rect x="24" y="70" width="12" height="32" rx="4" fill="#8b5e3c" stroke="#5c3d2e" stroke-width="2"/>${[27, 30, 33].map((x) => ln(`M${x} 70 V52`, 1.5, "#5c3d2e") + `<path d="M${x - 2.4} 52 L${x} 45 L${x + 2.4} 52 Z" fill="${a}"/>`).join("")}</g>`;
    case "catTail": return ln("M82 104 Q108 108 110 88 Q112 76 104 72", 7, h);
    case "foxTail": return shape("M82 100 Q118 112 118 84 Q118 64 100 60 Q110 78 98 90 Q90 96 82 96 Z", h, hs) + `<path d="M100 60 Q110 64 112 72 Q104 66 98 66 Z" fill="#fff"/>`;
    case "nineTails": return [-72, -50, 50, 72].map((d) => `<g transform="rotate(${d} 64 104)">${shape("M64 104 Q58 76 64 52 Q72 66 72 84 Q72 98 64 104 Z", h, hs, 1.5)}<path d="M64 52 Q69 58 69 65 Q64 61 61.5 61 Z" fill="#fff"/></g>`).join("");
    case "dragonTail": return shape("M80 104 Q104 112 114 96 L120 90 L114 92 Q104 104 82 98 Z", a, as) + `<path d="M114 90 L122 84 L118 94 Z" fill="${as}"/>`;
    case "bunnyTail": return circ(93 + p.feet, 108, 6, "#fff", "#dee2e6", 1.2);
    case "charmBag": return ln(`M50 84 L${88 + p.feet} 100`, 1.8, as) + `<rect x="${82 + p.feet}" y="98" width="16" height="12" rx="3" fill="${a}" stroke="${as}" stroke-width="1.5"/>` + ln(`M${96 + p.feet} 104 V110`, 1, "#adb5bd") + circ(96 + p.feet, 114, 4, "#e9d5bd", "#8b5e3c", 1) + circ(94.5 + p.feet, 113.5, 0.7, INK) + circ(97.5 + p.feet, 113.5, 0.7, INK) + `<path d="M${93 + p.feet} 110 L${92 + p.feet} 107 L${95 + p.feet} 110 Z M${99 + p.feet} 110 L${100 + p.feet} 107 L${97 + p.feet} 110 Z" fill="#e9d5bd" stroke="#8b5e3c" stroke-width=".6"/>`;
    case "tote": return ln(`M48 84 L${84 + p.feet} 98`, 2, "#d6ccc2") + `<path d="M${80 + p.feet} 98 H${100 + p.feet} L${98 + p.feet} 114 H${82 + p.feet} Z" fill="#f1e3c8" stroke="#a08a5c" stroke-width="1.5"/>` + `<rect x="${84 + p.feet}" y="101" width="5" height="9" fill="${a}"/><rect x="${90 + p.feet}" y="102" width="4" height="8" fill="${shade(a, -0.3)}"/>`;
    case "tennisRacket": return `<g transform="rotate(-30 30 90)">${ln("M30 108 V92", 3, "#495057")}<ellipse cx="30" cy="80" rx="10" ry="13" fill="none" stroke="${a}" stroke-width="3"/>${ln("M24 72 V88 M30 68 V92 M36 72 V88 M21 76 H39 M20 82 H40 M22 88 H38", 0.6, "#adb5bd")}</g>`;
    default: return "";
  }
}

function headwear(c: AvatarConfig, layer: "back" | "front"): string {
  // Hats use their own colour; clips and pins (headExtra) keep the accent colour.
  const a = c.hatColor, as = shade(a, -0.35), h = c.hatColor, hs = shade(h, -0.35);
  const acc = c.accentColor, accs = shade(acc, -0.35);
  if (layer === "back") {
    switch (c.head) {
      case "bunnyEars": return `<ellipse cx="50" cy="12" rx="7" ry="18" fill="#fff" stroke="#ced4da" stroke-width="2" transform="rotate(-12 50 26)"/><ellipse cx="78" cy="12" rx="7" ry="18" fill="#fff" stroke="#ced4da" stroke-width="2" transform="rotate(12 78 26)"/><ellipse cx="50" cy="14" rx="3" ry="12" fill="#ffc9d6" transform="rotate(-12 50 26)"/><ellipse cx="78" cy="14" rx="3" ry="12" fill="#ffc9d6" transform="rotate(12 78 26)"/>`;
      case "elfEars": return shape("M32 62 L12 50 L30 74 Z", c.skin, shade(c.skin, -0.3)) + shape("M96 62 L116 50 L98 74 Z", c.skin, shade(c.skin, -0.3));
      case "hoodUp": return shape("M24 70 Q20 18 64 16 Q108 18 104 70 Q104 90 92 92 L36 92 Q24 90 24 70 Z", a, as);
      default: return "";
    }
  }
  let out = "";
  switch (c.head) {
    case "beanie": out = shape("M28 50 Q24 14 64 12 Q104 14 102 50 Q64 40 28 50 Z", shade(a, 0.7), "#3a2a24", 2.5) + ln("M40 22 Q42 34 40 46 M52 16 Q54 30 52 44 M76 16 Q74 30 76 44 M88 22 Q86 34 88 46", 1.5, shade(a, 0.4)); break;
    case "cap": out = shape("M30 44 Q30 14 64 14 Q98 14 98 44 Z", a, as, 2.5) + shape("M28 44 Q64 38 106 46 Q104 52 96 50 Q64 44 30 50 Z", shade(a, -0.15), as) + circ(64, 15, 3, as); break;
    case "backwardsCap": out = shape("M30 44 Q30 14 64 14 Q98 14 98 44 Z", a, as, 2.5) + shape("M22 40 Q26 32 34 38 L30 46 Z", shade(a, -0.15), as) + `<rect x="54" y="38" width="20" height="5" rx="2" fill="${shade(a, -0.3)}"/>`; break;
    case "bucket": out = shape("M34 40 Q34 14 64 14 Q94 14 94 40 Z", a, as, 2.5) + shape("M22 46 Q64 30 106 46 Q100 54 92 48 Q64 40 36 48 Q28 54 22 46 Z", shade(a, -0.1), as); break;
    case "beret": out = shape("M26 38 Q30 14 64 14 Q100 16 104 34 Q86 44 64 40 Q40 44 26 38 Z", a, as, 2.5) + ln("M64 14 L66 8", 2.5, as); break;
    case "headband": out = shape("M31 42 Q64 32 97 42 L97 49 Q64 39 31 49 Z", a, as, 1.5) + ln("M96 44 Q108 42 114 50 M96 47 Q106 52 110 60", 4, a); break;
    case "bandana": out = shape("M30 46 Q30 18 64 16 Q98 18 98 46 Q64 38 30 46 Z", a, as, 2) + [40, 52, 64, 76, 88].map((x) => circ(x, 30, 1.5, "#fff")).join("") + shape("M96 42 L110 36 L106 48 Z", a, as, 1.5); break;
    case "catEars": out = shape("M34 38 L32 10 L54 28 Z", h, hs, 2.5) + shape("M94 38 L96 10 L74 28 Z", h, hs, 2.5) + `<path d="M37 32 L36 17 L48 28 Z M91 32 L92 17 L80 28 Z" fill="#ffc9d6"/>`; break;
    case "foxEars": out = shape("M34 40 L26 4 L56 28 Z", h, hs, 2.5) + shape("M94 40 L102 4 L72 28 Z", h, hs, 2.5) + `<path d="M30 12 L32 20 L38 18 Z M98 12 L96 20 L90 18 Z" fill="#fff"/>`; break;
    case "bearHat": out = shape("M28 50 Q24 14 64 12 Q104 14 102 50 Q64 40 28 50 Z", a, as, 2.5) + circ(34, 18, 8, a, as, 2.5) + circ(94, 18, 8, a, as, 2.5) + circ(34, 18, 4, shade(a, 0.55)) + circ(94, 18, 4, shade(a, 0.55)); break;
    case "frogHat": out = shape("M28 50 Q24 18 64 16 Q104 18 102 50 Q64 40 28 50 Z", a, as, 2.5) + circ(44, 18, 9, a, as, 2.5) + circ(84, 18, 9, a, as, 2.5) + circ(44, 18, 5, "#fff") + circ(84, 18, 5, "#fff") + circ(44, 19, 2.5, INK) + circ(84, 19, 2.5, INK) + ln("M56 34 Q64 38 72 34", 1.8, as); break;
    case "catHeadphones": out = ln("M30 58 Q28 18 64 16 Q100 18 98 58", 5, a) + shape("M36 30 L34 12 L50 24 Z", a, as) + shape("M92 30 L94 12 L78 24 Z", a, as) + `<rect x="22" y="52" width="12" height="18" rx="5" fill="${a}" stroke="${as}" stroke-width="2"/><rect x="94" y="52" width="12" height="18" rx="5" fill="${a}" stroke="${as}" stroke-width="2"/>`; break;
    case "horns": out = shape("M40 30 Q30 18 34 8 Q40 18 48 24 Z", a, as) + shape("M88 30 Q98 18 94 8 Q88 18 80 24 Z", a, as); break;
    case "devilHorns": out = shape("M40 30 Q34 16 40 6 Q44 18 50 24 Z", a, as) + shape("M88 30 Q94 16 88 6 Q84 18 78 24 Z", a, as); break;
    case "halo": out = `<ellipse cx="64" cy="10" rx="20" ry="5" fill="none" stroke="${a}" stroke-width="4"/><ellipse cx="64" cy="10" rx="20" ry="5" fill="none" stroke="${shade(a, 0.7)}" stroke-width="1.2"/>`; break;
    case "antennae": out = ln("M54 22 Q48 10 44 6 M74 22 Q80 10 84 6", 2, INK) + circ(44, 6, 4, a, as) + circ(84, 6, 4, a, as); break;
    case "flowerCrown": out = ln("M30 40 Q64 26 98 40", 3, a) + [34, 44, 54, 64, 74, 84, 94].map((x, k) => circ(x, 38 - Math.sin(((x - 34) / 60) * Math.PI) * 8, 4, ["#ffc8dd", "#fff3b0", "#cdb4db", "#ffafcc", "#bde0fe", "#ffc8dd", "#fff3b0"][k], "#fff", 1) + circ(x, 38 - Math.sin(((x - 34) / 60) * Math.PI) * 8, 1.4, "#f4a261")).join(""); break;
    case "tiara": out = `<path d="M40 30 Q64 20 88 30 L84 22 L76 26 L70 14 L64 24 L58 14 L52 26 L44 22 Z" fill="${a}" stroke="${as}" stroke-width="1.5" stroke-linejoin="round"/>` + circ(64, 22, 2.5, acc); break;
    case "bow": out = `<path d="M64 22 L44 10 Q36 20 44 32 Z M64 22 L84 10 Q92 20 84 32 Z" fill="${a}" stroke="${as}" stroke-width="2" stroke-linejoin="round"/>` + circ(64, 22, 5, shade(a, -0.15), as, 2); break;
    case "witch": out = shape("M18 40 Q64 30 110 40 Q64 50 18 40 Z", shade(a, -0.25), shade(a, -0.6)) + shape("M38 38 L66 -4 Q70 -6 72 0 L90 38 Z", a, shade(a, -0.6), 2.5) + `<path d="M40 34 Q64 28 88 34 L88 38 Q64 32 40 38 Z" fill="${acc}"/>`; break;
    case "hoodUp": out = shape("M28 58 Q28 24 64 22 Q100 24 100 58 Q96 34 64 32 Q32 34 28 58 Z", shade(a, -0.08), as); break;
    case "earmuffs": out = ln("M32 50 Q30 16 64 14 Q98 16 96 50", 3.5, shade(a, -0.3)) + circ(30, 56, 9, a, as, 2) + circ(98, 56, 9, a, as, 2) + circ(30, 56, 5, shade(a, 0.35)) + circ(98, 56, 5, shade(a, 0.35)); break;
    case "santaHat": out = shape("M30 42 Q34 10 66 8 Q92 10 104 30 L96 34 Q88 22 72 22 Q98 30 98 44 Z", a, as, 2.5) + shape("M26 40 Q64 32 102 42 L102 50 Q64 42 26 48 Z", "#f8f9fa", "#ced4da", 1.5) + circ(104, 32, 6, "#f8f9fa", "#ced4da", 1.5); break;
    case "crown": out = `<path d="M38 34 L40 12 L52 24 L64 8 L76 24 L88 12 L90 34 Q64 28 38 34 Z" fill="${a}" stroke="${as}" stroke-width="2" stroke-linejoin="round"/>` + circ(64, 20, 2.6, "#e63946") + circ(48, 26, 2, "#4cc9f0") + circ(80, 26, 2, "#80ed99") + [40, 64, 88].map((x, k) => circ(x, [12, 8, 12][k], 2, shade(a, 0.6))).join(""); break;
    case "mushroomHat": out = shape("M18 44 Q20 6 64 6 Q108 6 110 44 Q64 36 18 44 Z", a, as, 2.5) + [[40, 22, 6], [64, 14, 5], [88, 24, 6], [52, 34, 3.5], [78, 34, 3.5]].map(([x, y, r]) => circ(x, y, r, "#fff")).join(""); break;
    case "sunVisor": out = shape("M30 40 Q64 32 98 40 L98 46 Q64 38 30 46 Z", a, as, 1.5) + shape("M30 44 Q64 38 108 48 Q104 56 94 52 Q64 46 32 50 Z", shade(a, -0.12), as); break;
    case "cowboy": out = shape("M12 42 Q20 34 30 38 Q64 46 98 38 Q108 34 116 42 Q100 54 64 50 Q28 54 12 42 Z", a, as, 2) + shape("M34 40 Q32 12 52 14 Q64 22 76 14 Q96 12 94 40 Q64 46 34 40 Z", a, as, 2.5) + `<path d="M35 36 Q64 42 93 36 L93 40 Q64 46 35 40 Z" fill="${acc}"/>`; break;
  }
  switch (c.headExtra) {
    case "goggles": out += ln("M28 40 Q64 30 100 40", 4, "#3a2a24") + circ(51, 35, 9, "#2b2330", "#a0702a", 3.5) + circ(77, 35, 9, "#2b2330", "#a0702a", 3.5) + ln("M60 35 L68 35", 3, "#3a2a24") + ln("M46 31 L50 35 M72 31 L76 35", 2, "#8a7fa0"); break;
    case "sunglassesUp": out += `<path d="M38 30 H60 Q59 40 50 40 Q40 40 38 30 Z M68 30 H90 Q88 40 78 40 Q69 40 68 30 Z" fill="#111"/>` + ln("M60 32 H68", 2.5, "#111"); break;
    case "foxMask": out += `<g transform="rotate(24 92 36)"><path d="M80 26 L82 14 L90 22 L98 22 L106 14 L106 28 Q108 44 93 50 Q78 44 80 26 Z" fill="#fff" stroke="#adb5bd" stroke-width="2"/><path d="M84 30 L90 32 M102 30 L96 32" stroke="#e63946" stroke-width="2.5" stroke-linecap="round"/><path d="M88 40 Q93 44 98 40" stroke="#e63946" stroke-width="2" fill="none"/></g>`; break;
    case "clawClip": out += `<path d="M84 22 Q96 18 100 28 L96 30 Q92 24 86 26 Z" fill="${acc}" stroke="${accs}" stroke-width="1.5"/>` + ln("M88 24 L90 30 M92 23 L94 29 M96 24 L97 29", 1.2, as); break;
    case "butterflyClips": out += [[40, 34], [52, 28], [88, 36]].map(([x, y]) => `<path d="M${x} ${y} Q${x - 6} ${y - 6} ${x - 6} ${y} Q${x - 6} ${y + 5} ${x} ${y} Q${x + 6} ${y - 6} ${x + 6} ${y} Q${x + 6} ${y + 5} ${x} ${y} Z" fill="${acc}" fill-opacity=".85" stroke="${accs}" stroke-width="1"/>`).join(""); break;
    case "hairPins": out += ln("M84 30 L96 40 M96 30 L84 40", 2.5, acc) + ln("M38 34 L48 34", 2.5, "#ffd166"); break;
    case "ribbon": out += `<path d="M96 40 L104 34 L104 46 Z M96 40 L88 34 L88 46 Z" fill="${acc}" stroke="${accs}" stroke-width="1.2"/>` + ln("M96 40 L100 56 M96 40 L92 56", 2, acc); break;
    case "flowerClip": out += [0, 72, 144, 216, 288].map((d) => circ(36 + 5 * Math.cos((d * Math.PI) / 180), 40 + 5 * Math.sin((d * Math.PI) / 180), 4, acc, "#fff", 1)).join("") + circ(36, 40, 2.5, "#ffd166"); break;
    case "sakura": out += [0, 72, 144, 216, 288].map((d) => `<ellipse cx="${92 + 5 * Math.cos((d * Math.PI) / 180)}" cy="${34 + 5 * Math.sin((d * Math.PI) / 180)}" rx="3.5" ry="2.5" transform="rotate(${d} ${92 + 5 * Math.cos((d * Math.PI) / 180)} ${34 + 5 * Math.sin((d * Math.PI) / 180)})" fill="#ffc8dd" stroke="#ff8fab" stroke-width=".8"/>`).join("") + circ(92, 34, 1.8, "#ff4d8d"); break;
    case "starClip": out += star(90, 34, 7, "#ffd166", "#e8a800"); break;
    case "twinBows": out += [[34, 36], [94, 36]].map(([x, y]) => `<path d="M${x} ${y} L${x - 9} ${y - 6} Q${x - 12} ${y} ${x - 9} ${y + 6} Z M${x} ${y} L${x + 9} ${y - 6} Q${x + 12} ${y} ${x + 9} ${y + 6} Z" fill="${acc}" stroke="${accs}" stroke-width="1.4" stroke-linejoin="round"/>` + circ(x, y, 2.4, shade(acc, -0.15), accs, 1) + ln(`M${x - 1} ${y + 2} L${x - 4} ${y + 12} M${x + 1} ${y + 2} L${x + 4} ${y + 12}`, 1.6, acc)).join(""); break;
    case "pearlClips": out += [[36, 40], [42, 34], [48, 30], [86, 32], [92, 38]].map(([x, y]) => circ(x, y, 2.4, "#fffaf0", "#d6ccc2", 0.8)).join(""); break;
    case "headScarf": out += shape("M30 42 Q30 18 64 16 Q98 18 98 42 Q64 34 30 42 Z", acc, accs, 2) + `<path d="M${30} 42 Q24 50 20 60 Q28 58 32 50 Z" fill="${acc}" stroke="${accs}" stroke-width="1.2"/>` + [44, 56, 68, 80].map((x) => circ(x, 28, 1.6, "#fff")).join(""); break;
    case "sprout": out += ln("M64 22 V10", 2.5, "#2f9e44") + shape("M64 14 Q54 10 52 2 Q62 2 64 14 Z", "#69db7c", "#2f9e44", 1.5) + shape("M64 12 Q72 8 76 0 Q66 0 64 12 Z", "#8ce99a", "#2f9e44", 1.5); break;
  }
  return out;
}

function held(c: AvatarConfig, p: Pose): string {
  if (p.wave) return "";
  const x = 86 + p.feet, y = 103, a = c.accentColor, as = shade(a, -0.35);
  const at = (inner: string) => `<g transform="translate(${x} ${y})">${inner}</g>`;
  switch (c.held) {
    case "boba": return at(`<path d="M-1 -14 L9 -14 L8 2 L0 2 Z" fill="#f1dcc2" stroke="#8b5e3c" stroke-width="1.2"/>${ln("M6 -14 L9 -22", 2, a)}${[1, 4, 7].map((dx) => circ(dx, -1, 1.2, "#3a2a24")).join("")}<rect x="-1.5" y="-15.5" width="11" height="2" rx="1" fill="${a}"/>`);
    case "coffee": return at(`<path d="M-1 -14 L9 -14 L8 2 L0 2 Z" fill="#a0703f" stroke="#5c3d2e" stroke-width="1.2" opacity=".9"/><rect x="-1.5" y="-16" width="11" height="3" rx="1" fill="#f8f9fa" stroke="#adb5bd" stroke-width=".8"/>${ln("M5 -16 L7 -22", 1.8, "#212529")}<rect x="0" y="-8" width="8" height="4" fill="${a}"/>`);
    case "phone": return at(`<rect x="-1" y="-15" width="9" height="15" rx="2" fill="${a}" stroke="${as}" stroke-width="1.2"/><rect x="0.5" y="-13" width="6" height="10" rx="1" fill="#bde0fe"/>${circ(1.8, -13.5, 0.7, "#212529")}`);
    case "controller": return at(`<path d="M-6 -6 Q-8 2 -3 2 L1 -1 L7 -1 L11 2 Q16 2 14 -6 Q12 -10 4 -10 Q-4 -10 -6 -6 Z" fill="#343a40" stroke="#111" stroke-width="1.2"/>${ln("M-3 -6 H1 M-1 -8 V-4", 1.2, "#adb5bd")}${circ(9, -7, 1, a)}${circ(11, -5, 1, "#4cc9f0")}`);
    case "plushie": return at(`${circ(4, -6, 7, "#ffc8dd", "#ff8fab", 1.5)}${circ(-1, -12, 2.5, "#ffc8dd", "#ff8fab", 1.2)}${circ(9, -12, 2.5, "#ffc8dd", "#ff8fab", 1.2)}${circ(2, -7, 0.9, INK)}${circ(6, -7, 0.9, INK)}${ln("M3 -4 Q4 -3 5 -4", 0.8, INK)}`);
    case "book": return at(`<rect x="-2" y="-14" width="12" height="15" rx="1.5" fill="${a}" stroke="${as}" stroke-width="1.2"/><rect x="0" y="-12" width="8" height="3" fill="#fff3b0"/>${ln("M-2 -14 V1", 2, as)}`);
    case "wand": return at(`${ln("M2 0 L10 -20", 2.5, "#8b5e3c")}${star(11, -22, 6, "#ffd166", "#e8a800")}${circ(4, -24, 1, "#fff")}${circ(16, -16, 1, "#fff")}`);
    case "sword": return at(`<g transform="rotate(20)"><rect x="1" y="-32" width="5" height="28" rx="1" fill="#dee2e6" stroke="#868e96" stroke-width="1"/><rect x="-3" y="-5" width="13" height="3" rx="1" fill="#c9a227"/><rect x="2" y="-2" width="3" height="7" fill="${a}"/></g>`);
    case "umbrella": return at(`${ln("M3 2 V-26", 1.8, "#495057")}<path d="M-14 -24 Q3 -42 20 -24 Q16 -27 12 -24 Q8 -28 3 -24 Q-2 -28 -6 -24 Q-10 -27 -14 -24 Z" fill="${a}" stroke="${as}" stroke-width="1.5"/>${ln("M3 2 Q3 5 0 5", 1.8, "#495057")}`);
    case "iceCream": return at(`<path d="M0 -6 L8 -6 L4 4 Z" fill="#e9c46a" stroke="#c9952b" stroke-width="1"/>${circ(4, -10, 5, "#ffc8dd", "#ff8fab", 1)}${circ(4, -16, 4, "#bde0fe", "#74c0fc", 1)}${circ(5, -20, 1.6, "#e63946")}`);
    case "onigiri": return at(`<path d="M4 -16 Q-6 -2 -4 0 L12 0 Q14 -2 4 -16 Z" fill="#fff" stroke="#ced4da" stroke-width="1.2"/><rect x="0" y="-6" width="8" height="6" fill="#2b2d42"/>`);
    case "balloon": return at(`${ln("M3 0 Q0 -14 6 -28", 1, "#adb5bd")}<ellipse cx="7" cy="-36" rx="8" ry="10" fill="${a}" stroke="${as}" stroke-width="1.2"/><path d="M5 -40 Q6 -43 9 -42" stroke="#fff" stroke-width="1.5" fill="none" opacity=".7"/>`);
    case "bouquet": return at(`<path d="M-2 -6 L10 -6 L5 4 Z" fill="#d4a373" stroke="#8b5e3c" stroke-width="1"/>${[[0, -10, "#ffc8dd"], [5, -13, "#fff3b0"], [10, -10, "#cdb4db"], [3, -7, "#ffafcc"], [8, -7, "#bde0fe"]].map(([cx, cy, col]) => circ(cx as number, cy as number, 3, col as string, "#fff", 0.8)).join("")}`);
    case "microphone": return at(`<rect x="2" y="-8" width="4" height="12" rx="1.5" fill="#343a40"/>${circ(4, -11, 4.5, "#adb5bd", "#495057", 1.2)}${ln("M1 -12 H7 M1 -10 H7", 0.7, "#495057")}`);
    case "paintbrush": return at(`<g transform="rotate(25)">${ln("M3 4 V-18", 2.5, "#c9a227")}<rect x="1.5" y="-22" width="3" height="4" fill="#adb5bd"/><path d="M1.5 -22 Q3 -30 4.5 -22 Z" fill="${a}"/></g>`);
    case "matcha": return at(`<path d="M-1 -14 L9 -14 L8 2 L0 2 Z" fill="#b2f2bb" stroke="#2f9e44" stroke-width="1.2" opacity=".95"/><rect x="0" y="-12" width="8" height="5" fill="#f8f9fa" opacity=".8"/><rect x="-1.5" y="-16" width="11" height="3" rx="1" fill="#f8f9fa" stroke="#adb5bd" stroke-width=".8"/>${ln("M5 -16 L7 -22", 1.8, "#2f9e44")}`);
    case "tumbler": return at(`<path d="M-2 -20 L10 -20 L8 2 L0 2 Z" fill="${a}" stroke="${as}" stroke-width="1.2"/><rect x="-3" y="-23" width="14" height="4" rx="1.5" fill="${shade(a, -0.2)}"/>${ln("M7 -23 L9 -30", 2, "#f8f9fa")}<path d="M10 -16 Q15 -14 15 -9 Q15 -4 9 -4" fill="none" stroke="${as}" stroke-width="2"/>`);
    case "digicam": return at(`<rect x="-4" y="-12" width="16" height="11" rx="2" fill="#ced4da" stroke="#495057" stroke-width="1.2"/>${circ(4, -6.5, 3.2, "#343a40", "#212529", 1)}${circ(4, -6.5, 1.4, "#74c0fc")}<rect x="8" y="-11" width="3" height="2" fill="#fff"/>`);
    case "lollipop": return at(`${ln("M3 2 V-14", 1.8, "#f8f9fa")}${circ(3, -19, 6, a, as, 1.2)}<path d="M3 -19 m-3 0 a3 3 0 1 1 6 0" stroke="#fff" stroke-width="1.4" fill="none"/>`);
    default: return "";
  }
}

function buddy(c: AvatarConfig, frame: number): string {
  if (c.buddy === "none") return "";
  const bob = [0, -2, -3, -2][frame % 4];
  const x = 15, y = 30 + bob, a = c.accentColor, as2 = shade(a, -0.35);
  const at = (inner: string) => `<g transform="translate(${x} ${y})">${inner}</g>`;
  const eyesAt = (dx: number, dy: number, gap = 4) => circ(dx - gap / 2, dy, 1, INK) + circ(dx + gap / 2, dy, 1, INK);
  switch (c.buddy) {
    case "chick": return at(`${circ(0, 0, 8, "#ffe066", "#e8a800", 1.2)}<path d="M2 1 L7 2.5 L2 4 Z" fill="#f77f00"/>${eyesAt(-1, -2, 5)}${ln("M-2 -8 Q0 -12 2 -8", 1.2, "#e8a800")}`);
    case "slime": return at(`<path d="M-9 6 Q-10 -8 0 -9 Q10 -8 9 6 Z" fill="#80ed99" fill-opacity=".85" stroke="#2f9e44" stroke-width="1.2"/>${eyesAt(0, -1)}${circ(-4, -5, 1.4, "#fff")}`);
    case "ghost": return at(`<path d="M-8 8 L-8 -2 Q-8 -10 0 -10 Q8 -10 8 -2 L8 8 L5 5 L2 8 L-1 5 L-4 8 Z" fill="#f8f9fa" stroke="#adb5bd" stroke-width="1.2"/>${eyesAt(0, -2)}`);
    case "bat": return at(`<path d="M0 -2 L-12 -8 Q-10 -2 -13 2 Q-6 0 -4 4 L0 1 L4 4 Q6 0 13 2 Q10 -2 12 -8 Z" fill="#3c1f4a" stroke="#1f0f27" stroke-width="1"/>${circ(-1.5, -1, 0.9, "#ffd166")}${circ(1.5, -1, 0.9, "#ffd166")}`);
    case "wisp": return at(`<circle r="9" fill="${a}" opacity=".25"/><path d="M0 7 Q-7 4 -5 -2 Q-3 -8 0 -11 Q2 -5 5 -3 Q7 3 0 7 Z" fill="${shade(a, 0.4)}" stroke="${a}" stroke-width="1"/>${eyesAt(0, 0, 3.5)}`);
    case "star": return at(`${star(0, 0, 9, "#ffd166", "#e8a800")}${eyesAt(0, -0.5, 4)}${ln("M-1.5 2 Q0 3 1.5 2", 0.8, INK)}`);
    case "cloud": return at(`${circ(-5, 1, 5, "#fff", "#ced4da", 1)}${circ(1, -3, 6, "#fff", "#ced4da", 1)}${circ(6, 1, 5, "#fff", "#ced4da", 1)}<rect x="-5" y="1" width="11" height="5" fill="#fff"/>${eyesAt(0, 0)}`);
    case "frog": return at(`<ellipse cx="0" cy="2" rx="9" ry="6.5" fill="#80ed99" stroke="#2f9e44" stroke-width="1.2"/>${circ(-4, -4, 3, "#80ed99", "#2f9e44", 1)}${circ(4, -4, 3, "#80ed99", "#2f9e44", 1)}${circ(-4, -4, 1.2, INK)}${circ(4, -4, 1.2, INK)}${ln("M-3 3 Q0 5 3 3", 0.9, "#2f9e44")}`);
    case "kitty": return at(`<ellipse cx="0" cy="2" rx="8" ry="6.5" fill="${shade(a, 0.5)}" stroke="${as2}" stroke-width="1.2"/><path d="M-7 -2 L-6 -9 L-2 -4 Z M7 -2 L6 -9 L2 -4 Z" fill="${shade(a, 0.5)}" stroke="${as2}" stroke-width="1"/>${eyesAt(0, 0)}${ln("M-1 3 Q0 4 1 3", 0.8, INK)}${ln("M-9 2 L-5 2.5 M9 2 L5 2.5", 0.6, INK)}`);
    case "puppy": return at(`<ellipse cx="0" cy="2" rx="8" ry="6.5" fill="#e9d5bd" stroke="#8b5e3c" stroke-width="1.2"/><ellipse cx="-7" cy="1" rx="2.6" ry="5" fill="#8b5e3c"/><ellipse cx="7" cy="1" rx="2.6" ry="5" fill="#8b5e3c"/>${eyesAt(0, 0)}${circ(0, 3, 1.2, INK)}<path d="M-1 5 Q0 8 1 5" fill="#ff8fa3"/>`);
    case "bunny": return at(`<ellipse cx="0" cy="3" rx="7.5" ry="6" fill="#fff" stroke="#ced4da" stroke-width="1.2"/><ellipse cx="-3" cy="-7" rx="2" ry="6" fill="#fff" stroke="#ced4da" stroke-width="1"/><ellipse cx="3" cy="-7" rx="2" ry="6" fill="#fff" stroke="#ced4da" stroke-width="1"/>${eyesAt(0, 2)}${circ(0, 4.5, 0.9, "#ff8fa3")}`);
    case "drone": return at(`<rect x="-6" y="-2" width="12" height="6" rx="2" fill="#495057"/>${ln("M-6 -2 L-10 -6 M6 -2 L10 -6", 1.5, "#495057")}<ellipse cx="-10" cy="-7" rx="5" ry="1.2" fill="#adb5bd"/><ellipse cx="10" cy="-7" rx="5" ry="1.2" fill="#adb5bd"/>${circ(0, 1, 1.6, "#4cc9f0")}`);
    default: return "";
  }
}

function aura(c: AvatarConfig, frame: number): string {
  if (c.aura === "none") return "";
  const t = frame % 4, a = c.accentColor;
  const spots = [[14, 30], [112, 40], [20, 96], [108, 98], [30, 14], [98, 16]].map(([x, y], k) => [x, y - ((t + k) % 4) * 3] as const);
  switch (c.aura) {
    case "sparkles": return spots.map(([x, y], k) => star(x, y, k % 2 ? 3 : 4.5, "#fff3b0", "#ffd166")).join("");
    case "hearts": return spots.map(([x, y], k) => heart(x, y, k % 2 ? 3 : 4, k % 2 ? "#ffafcc" : "#ff4d8d")).join("");
    case "bubbles": return spots.map(([x, y], k) => `<circle cx="${x}" cy="${y}" r="${k % 2 ? 3 : 4.5}" fill="#bde0fe" fill-opacity=".35" stroke="#74c0fc" stroke-width="1"/>`).join("");
    case "notes": return spots.slice(0, 4).map(([x, y], k) => `<text x="${x}" y="${y}" font-size="11" font-family="Arial" fill="${k % 2 ? a : "#7b5cd6"}">${k % 2 ? "♪" : "♫"}</text>`).join("");
    case "flames": return [[30, 112], [98, 112], [20, 104], [108, 104]].map(([x, y], k) => `<path d="M${x} ${y} Q${x - 6} ${y - 8} ${x} ${y - 16 - ((t + k) % 2) * 3} Q${x + 6} ${y - 8} ${x} ${y} Z" fill="#f77f00" opacity=".75"/><path d="M${x} ${y} Q${x - 3} ${y - 5} ${x} ${y - 9} Q${x + 3} ${y - 5} ${x} ${y} Z" fill="#ffd166"/>`).join("");
    case "snow": return spots.map(([x, y]) => circ(x, y + t * 2, 1.8, "#fff", "#ced4da", 0.6)).join("");
    case "petals": return spots.map(([x, y], k) => `<ellipse cx="${x}" cy="${y + t * 2}" rx="3" ry="1.8" transform="rotate(${k * 40 + t * 20} ${x} ${y + t * 2})" fill="#ffc8dd" stroke="#ff8fab" stroke-width=".6"/>`).join("");
    case "stars": return spots.map(([x, y], k) => ((t + k) % 2 ? star(x, y, k % 2 ? 2.5 : 4, "#fff", "#ffd43b") : circ(x, y, 1.2, "#fff3bf"))).join("");
    case "rain": return `<g opacity=".9">${circ(52, 6, 7, "#ced4da")}${circ(62, 3, 8, "#ced4da")}${circ(73, 6, 7, "#ced4da")}<rect x="50" y="6" width="25" height="6" fill="#ced4da"/>${[54, 60, 66, 72].map((x, k) => ln(`M${x} ${15 + ((t + k) % 4) * 3} l-1.5 4`, 1.4, "#74c0fc")).join("")}</g>`;
    case "bows": return spots.slice(0, 4).map(([x, y]) => `<path d="M${x} ${y} L${x - 5} ${y - 3} L${x - 5} ${y + 3} Z M${x} ${y} L${x + 5} ${y - 3} L${x + 5} ${y + 3} Z" fill="${a}"/>`).join("");
    case "glitch": return [[20, 40 + t * 6], [100, 70 - t * 5], [26, 96 - t * 4]].map(([x, y], k) => `<rect x="${x}" y="${y}" width="${10 + k * 4}" height="2" fill="${k % 2 ? "#4cc9f0" : "#ff4d8d"}" opacity=".8"/>`).join("");
    default: return "";
  }
}

function effects(kind: string | null, hand?: string): string {
  const runner = runnerEffect(kind, hand);
  if (runner) return runner;
  switch (kind) {
    case "z1": return `<text x="100" y="34" font-family="Arial" font-weight="bold" font-size="16" fill="#5c7cfa">z</text>`;
    case "z2": return `<text x="100" y="30" font-family="Arial" font-weight="bold" font-size="14" fill="#5c7cfa">z</text><text x="110" y="18" font-family="Arial" font-weight="bold" font-size="18" fill="#5c7cfa">Z</text>`;
    case "sparkle1": return star(14, 30, 9) + star(114, 44, 7);
    case "sparkle2": return star(18, 48, 7) + star(110, 24, 9);
    case "question": return `<text x="102" y="36" font-family="Arial" font-weight="bold" font-size="26" fill="#fa5252" stroke="#fff" stroke-width="1">?</text>`;
    case "bang": return `<text x="100" y="34" font-family="Arial" font-weight="bold" font-size="28" fill="#ff8a3d" stroke="#fff" stroke-width="1">!</text>`;
    case "notes": return `<text x="12" y="40" font-family="Arial" font-size="18" fill="#a88be8">♪</text><text x="104" y="30" font-family="Arial" font-size="16" fill="#ee8fb4">♫</text>`;
    case "dots1": case "dots2": case "dots3": {
      const n = Number(kind.slice(4));
      return [[100, 40, 3], [108, 30, 4], [118, 18, 5]].slice(0, n).map(([x, y, r]) => circ(x, y, r, "#fff", "#8a6f62", 1.5)).join("");
    }
    case "hearts1": return heart(18, 40, 6, "#ff4d8d") + heart(108, 30, 5, "#ffafcc");
    case "hearts2": return heart(22, 30, 5, "#ffafcc") + heart(112, 42, 6, "#ff4d8d") + heart(100, 16, 4, "#ff4d8d");
    case "achoo": return `<text x="70" y="38" font-family="Arial" font-weight="bold" font-size="14" fill="#4dabf7" stroke="#fff" stroke-width=".8">achoo!</text>` + circ(104, 52, 2, "#a5d8ff") + circ(112, 58, 1.6, "#a5d8ff");
    case "haha1": return `<text x="94" y="34" font-family="Arial" font-weight="bold" font-size="14" fill="#f59f00" stroke="#fff" stroke-width=".8">ha</text>`;
    case "haha2": return `<text x="96" y="28" font-family="Arial" font-weight="bold" font-size="14" fill="#f59f00" stroke="#fff" stroke-width=".8">ha</text><text x="8" y="40" font-family="Arial" font-weight="bold" font-size="13" fill="#f59f00" stroke="#fff" stroke-width=".8">ha</text>`;
    case "stars0": case "stars1": case "stars2": case "stars3": {
      const t = Number(kind.slice(5));
      return [0, 1, 2].map((k) => { const a = ((t * 30 + k * 120) * Math.PI) / 180; return star(64 + Math.cos(a) * 26, 22 + Math.sin(a) * 7, 5); }).join("");
    }
    case "camera": return `<g transform="translate(100 64)"><rect x="-10" y="-8" width="20" height="14" rx="3" fill="#495057" stroke="#212529" stroke-width="1.2"/><circle cx="0" cy="-1" r="4.5" fill="#74c0fc" stroke="#212529" stroke-width="1.2"/><rect x="4" y="-11" width="5" height="3" rx="1" fill="#212529"/></g>`;
    case "flash": return `<g transform="translate(100 64)"><rect x="-10" y="-8" width="20" height="14" rx="3" fill="#495057" stroke="#212529" stroke-width="1.2"/><circle cx="0" cy="-1" r="4.5" fill="#fff" stroke="#212529" stroke-width="1.2"/></g>` + star(108, 48, 12, "#fff9db", "#ffd43b") + star(118, 38, 6, "#fff", "#ffd43b");
    default: return "";
  }
}

// ================================================================ frames

/** One 128×128 frame as an SVG string. */
const BIG_HAIR = ["afro", "curly", "fluffy"];
/** Lift and widen headwear a little when the hair is big. */
const hatLift = (c: AvatarConfig, svg: string) => (svg && BIG_HAIR.includes(c.hairStyle) ? `<g transform="translate(64 40) scale(1.14) translate(-64 -48)">${svg}</g>` : svg);

/** The figure is drawn a bit smaller than the frame so jumps and tall hats never get cut off. */
export const FIGURE_SCALE = 0.86;
const FIGURE_PIVOT = { x: 64, y: 120 };

export function avatarFrameSvg(c: AvatarConfig, anim: AnimName, i: number): string {
  const uid = String(++uidCounter % 1_000_000);
  const p = pose(anim, i);
  const hp = hairPaint(c, uid);
  const t = torso(c, p, uid);
  const head = `<ellipse cx="64" cy="58" rx="34" ry="31" fill="${c.skin}" stroke="${shade(c.skin, -0.25)}" stroke-width="2"/>`;
  const shadow = `<ellipse cx="64" cy="118" rx="${26 - Math.abs(p.dy) / 2}" ry="4" fill="#000" opacity=".18"/>`;
  const defs = `<defs>${hp.defs}${patternDef(c, uid)}</defs>`;
  const figure = `<g transform="rotate(${p.spin} ${SPIN_CENTRE.x} ${SPIN_CENTRE.y})"><g transform="translate(64 112) rotate(${p.lean}) scale(${p.sx} ${p.sy}) translate(-64 -112) translate(0 ${p.dy})">
    ${backItem(c, p)}${hatLift(c, headwear(c, "back"))}${hairBack(c, hp.fill)}${t.back}${legs(c, p)}${shoes(c, p)}${t.front}${bottomsFront(c)}${neck(c)}${head}${cheeks(c)}${faceMark(c)}<g transform="translate(${p.look} 0)">${eyes(c, p.eyes)}</g>${brows(c, p.eyes)}${mouth(c, p.mouth)}${faceGear(c)}${hairFront(c, hp.fill)}${earrings(c)}${hatLift(c, headwear(c, "front"))}${held(c, p)}
  </g></g>`;
  const fit = `translate(${FIGURE_PIVOT.x} ${FIGURE_PIVOT.y}) scale(${FIGURE_SCALE}) translate(${-FIGURE_PIVOT.x} ${-FIGURE_PIVOT.y})`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128">${defs}${aura(c, i)}${shadow}<g transform="${fit}">${figure}</g>${buddy(c, i)}${effects(p.extra, c.skin)}</svg>`;
}

/** Where a hat from the level-up hat system sits on each frame. */
export function avatarAnchor(c: AvatarConfig, anim: AnimName, i: number) {
  const p = pose(anim, i);
  const tall = ["beanie", "cap", "backwardsCap", "bucket", "bearHat", "frogHat", "bandana", "hoodUp"].includes(c.head) || c.headExtra === "goggles" ? 15 : c.head === "witch" ? 2 : ["afro", "spaceBuns", "fluffy", "mohawk"].includes(c.hairStyle) ? 12 : 24;
  return toFrame(posedPoint(p, 64, tall));
}

/** Where the scarf knot sits on each frame (the trailing scarf hangs from here). */
export function avatarNeck(_c: AvatarConfig, anim: AnimName, i: number) {
  return toFrame(posedPoint(pose(anim, i), 64, 88));
}

function toFrame({ x, y }: { x: number; y: number }) {
  const k = FIGURE_SCALE;
  return { x: +(FIGURE_PIVOT.x + (x - FIGURE_PIVOT.x) * k).toFixed(1), y: +(FIGURE_PIVOT.y + (y - FIGURE_PIVOT.y) * k).toFixed(1) };
}

export function avatarManifest(c: AvatarConfig) {
  const names = Object.keys(ANIMS) as AnimName[];
  return {
    frameSize: 128,
    hatScale: FIGURE_SCALE,
    // The trailing scarf tail (only when the character wears a scarf).
    scarf: c.neck === "scarf" ? { color: c.accentColor, edge: shade(c.accentColor, -0.4) } : null,
    animations: Object.fromEntries(names.map((n, row) => [n, { row, ...ANIMS[n], anchors: Array.from({ length: ANIMS[n].frames }, (_, i) => avatarAnchor(c, n, i)), necks: Array.from({ length: ANIMS[n].frames }, (_, i) => avatarNeck(c, n, i)) }])),
  };
}
