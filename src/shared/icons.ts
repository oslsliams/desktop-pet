// the pet's icon set: one consistent hand-drawn style (thick round cocoa outline
// + one soft pastel fill) for every icon, food, collectible and zone, instead
// of platform emoji. Each icon is drawn in a 32×32 box. Pure strings, so the
// UI, the canvas game and tests can all use them.

export const INK = "#4a3730";
export const P = {
  cream: "#fff4dd", peach: "#ffb4a2", butter: "#ffe29a", mint: "#b8f2e6", lilac: "#d9c8ff", rose: "#ffc8dd",
  sky: "#bde0fe", leaf: "#b5e6a5", tan: "#f2c48d", berry: "#ff8fa3", lime: "#d7f59a", sand: "#f6e3c3", stone: "#d6d0c8", white: "#ffffff",
};

const c = (x: number, y: number, r: number, f = "none") => `<circle cx="${x}" cy="${y}" r="${r}" fill="${f}"/>`;
const dot = (x: number, y: number, r = 1.3) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${INK}" stroke="none"/>`;
const p = (d: string, f = "none") => `<path d="${d}" fill="${f}"/>`;
const star = (x: number, y: number, r: number, f: string) => p(`M${x} ${y - r} l${r * 0.29} ${r * 0.62} ${r * 0.67} ${r * 0.08} -${r * 0.5} ${r * 0.46} ${r * 0.13} ${r * 0.66} -${r * 0.59} -${r * 0.33} -${r * 0.59} ${r * 0.33} ${r * 0.13} -${r * 0.66} -${r * 0.5} -${r * 0.46} ${r * 0.67} -${r * 0.08} Z`, f);

/** Body of each icon (inside a 32×32 viewBox, drawn with the ink stroke). */
export const ICONS: Record<string, string> = {
  // ---------- interface ----------
  map: p("M4 8 L11 5 L21 8 L28 5 V24 L21 27 L11 24 L4 27 Z", P.mint) + p("M11 5 V24 M21 8 V27") + p("M14 15 l2 2 l4 -4"),
  egg: p("M16 4 Q25 6 25 18 Q25 28 16 28 Q7 28 7 18 Q7 6 16 4 Z", P.cream) + `<circle cx="13" cy="13" r="2" fill="${P.peach}" stroke="none"/><circle cx="19" cy="20" r="2.6" fill="${P.mint}" stroke="none"/>`,
  heart: p("M16 27 C4 19 4 9 10.5 7.5 C13.5 6.8 15.5 9 16 10.5 C16.5 9 18.5 6.8 21.5 7.5 C28 9 28 19 16 27 Z", P.rose),
  bowl: p("M4 16 H28 Q28 26 16 26 Q4 26 4 16 Z", P.peach) + p("M10 12 q2 -4 0 -7 M16 12 q2 -4 0 -7 M22 12 q2 -4 0 -7"),
  pack: p("M8 11 Q8 6 16 6 Q24 6 24 11 V25 Q24 27 22 27 H10 Q8 27 8 25 Z", P.lilac) + p("M12 6 V4 H20 V6") + p("M11 17 H21 V22 H11 Z", P.white),
  gear: p("M16 4 l2.4 3 3.6 -1 1 3.6 3.6 1 -1 3.6 3 2.4 -3 2.4 1 3.6 -3.6 1 -1 3.6 -3.6 -1 -2.4 3 -2.4 -3 -3.6 1 -1 -3.6 -3.6 -1 1 -3.6 -3 -2.4 3 -2.4 -1 -3.6 3.6 -1 1 -3.6 3.6 1 Z", P.butter) + c(16, 16, 4, P.white),
  wand: p("M6 26 L19 13") + p("M19 13 l4 -4") + star(23, 7.5, 4.5, P.butter) + dot(9, 9, 1.2) + dot(27, 18, 1.2),
  ball: c(16, 16, 11, P.lime) + p("M5.5 12 Q16 19 26.5 12 M5.5 20 Q16 13 26.5 20"),
  shelf: p("M5 12 H27 V25 Q27 27 25 27 H7 Q5 27 5 25 Z", P.butter) + p("M11 12 V7 H21 V12", P.white) + p("M12 19 H20"),
  convert: p("M6 12 Q8 6 16 6 Q22 6 25 10 M26 20 Q24 26 16 26 Q10 26 7 22") + p("M25 4 V10 H19 M7 28 V22 H13"),
  compress: p("M7 5 H25 V27 H7 Z", P.sky) + p("M16 9 V14 M13 11 L16 14 L19 11 M16 23 V18 M13 21 L16 18 L19 21"),
  merge: p("M5 6 H15 V20 H5 Z", P.cream) + p("M17 12 H27 V26 H17 Z", P.peach) + p("M15 13 L17 13"),
  music: p("M12 22 V7 L25 4 V19") + c(9, 22, 3.5, P.lilac) + c(22, 19, 3.5, P.lilac),
  video: p("M4 9 H21 V24 H4 Z", P.peach) + p("M21 14 L28 10 V23 L21 19 Z", P.butter),
  image: p("M4 6 H28 V26 H4 Z", P.sky) + c(11, 12, 2.5, P.butter) + p("M4 22 L12 15 L18 20 L22 16 L28 22 V26 H4 Z", P.leaf),
  pdf: p("M8 4 H20 L26 10 V28 H8 Z", P.cream) + p("M20 4 V10 H26") + p("M12 16 H22 M12 20 H22 M12 24 H18"),
  zip: p("M7 4 H25 V28 H7 Z", P.butter) + p("M16 4 V8 M14 8 H18 M16 10 V12 M14 12 H18 M16 14 V16") + p("M13 18 H19 V24 H13 Z", P.white),
  folder: p("M4 9 Q4 7 6 7 H13 L16 10 H26 Q28 10 28 12 V24 Q28 26 26 26 H6 Q4 26 4 24 Z", P.butter),
  sparkle: star(16, 16, 11, P.butter) + star(26, 6, 3, P.rose),
  paw: c(16, 21, 6, P.peach) + c(8, 13, 3, P.peach) + c(13, 8, 3, P.peach) + c(19, 8, 3, P.peach) + c(24, 13, 3, P.peach),
  peek: p("M4 16 Q16 4 28 16 Q16 28 4 16 Z", P.mint) + c(16, 16, 4.5, P.white) + dot(16, 16, 2),
  berry: p("M16 9 Q26 9 25 18 Q24 27 16 28 Q8 27 7 18 Q6 9 16 9 Z", P.berry) + p("M11 6 L16 10 L21 6 M16 10 V4") + dot(12, 16, 0.9) + dot(19, 15, 0.9) + dot(15, 21, 0.9) + dot(21, 21, 0.9),
  trophy: p("M10 5 H22 V12 Q22 19 16 19 Q10 19 10 12 Z", P.butter) + p("M10 8 H6 Q6 14 10 14 M22 8 H26 Q26 14 22 14 M16 19 V24 M11 27 H21 V24 H11 Z"),
  flame: p("M16 4 Q25 12 24 20 Q23 28 16 28 Q9 28 8 20 Q8 15 12 12 Q12 17 15 17 Q12 10 16 4 Z", P.peach) + p("M16 18 Q20 21 19 24 Q16 27 13 24 Q12 21 16 18 Z", P.butter),
  target: c(16, 16, 12, P.rose) + c(16, 16, 7, P.white) + c(16, 16, 2.5, P.peach),
  clock: c(16, 16, 12, P.cream) + p("M16 9 V16 L21 19"),
  sniff: c(14, 14, 9, P.mint) + p("M21 21 L28 28"),
  lock: p("M8 14 H24 V27 H8 Z", P.butter) + p("M11 14 V10 Q11 5 16 5 Q21 5 21 10 V14") + dot(16, 20, 1.6),
  check: c(16, 16, 12, P.mint) + p("M10 16 L14.5 20.5 L22 12"),
  close: p("M9 9 L23 23 M23 9 L9 23"),
  undo: p("M9 11 H20 Q27 11 27 18 Q27 25 20 25 H12") + p("M13 6 L8 11 L13 16"),
  hat: p("M4 22 Q16 17 28 22 Q16 27 4 22 Z", P.lilac) + p("M9 21 L14 6 Q16 4 18 6 L23 21", P.lilac) + star(16, 14, 2.5, P.butter),
  shirt: p("M10 5 L4 10 L8 15 L10 13 V27 H22 V13 L24 15 L28 10 L22 5 Q16 10 10 5 Z", P.sky),
  palette: p("M16 4 Q28 4 28 15 Q28 21 22 21 Q19 21 19 24 Q19 28 15 28 Q4 27 4 16 Q4 4 16 4 Z", P.cream) + c(11, 12, 2.2, P.peach) + c(17, 9, 2.2, P.butter) + c(23, 13, 2.2, P.mint) + c(10, 19, 2.2, P.lilac),
  dice: p("M6 6 H26 V26 H6 Z", P.white) + dot(11, 11, 1.8) + dot(21, 11, 1.8) + dot(16, 16, 1.8) + dot(11, 21, 1.8) + dot(21, 21, 1.8),
  bell: p("M8 22 Q9 20 9 14 Q9 7 16 7 Q23 7 23 14 Q23 20 24 22 Z", P.butter) + p("M13 25 Q16 28 19 25 M16 7 V4"),
  moon: p("M21 4 Q11 6 11 16 Q11 26 21 28 Q8 30 5 18 Q4 6 21 4 Z", P.lilac) + star(24, 12, 3, P.butter),
  sun: c(16, 16, 7, P.butter) + p("M16 3 V6 M16 26 V29 M3 16 H6 M26 16 H29 M7 7 L9 9 M23 23 L25 25 M7 25 L9 23 M23 9 L25 7"),
  plus: p("M16 7 V25 M7 16 H25"),
  pencil: p("M6 26 L8 19 L21 6 L26 11 L13 24 Z", P.butter) + p("M18 9 L23 14"),
  copy: p("M10 10 H24 V27 H10 Z", P.white) + p("M7 23 V5 H20"),
  share: p("M16 4 V19 M10 10 L16 4 L22 10") + p("M7 16 V27 H25 V16", P.sky),
  trash: p("M7 9 H25 M13 9 V5 H19 V9") + p("M9 9 L10 27 H22 L23 9", P.stone),
  play: p("M10 6 L26 16 L10 26 Z", P.mint),
  pause: p("M9 6 H14 V26 H9 Z M18 6 H23 V26 H18 Z", P.butter),
  eye: p("M4 16 Q16 6 28 16 Q16 26 4 16 Z", P.white) + c(16, 16, 4, P.sky),
  keyboard: p("M3 9 H29 V24 H3 Z", P.cream) + p("M7 13 H9 M12 13 H14 M17 13 H19 M22 13 H24 M7 17 H9 M23 17 H25 M11 20 H21"),
  // ---------- foods ----------
  cookie: c(16, 16, 11, P.tan) + dot(12, 13, 1.6) + dot(19, 11, 1.4) + dot(18, 19, 1.7) + dot(12, 20, 1.2),
  berries: c(11, 19, 6, P.berry) + c(21, 19, 6, P.berry) + p("M11 13 Q14 6 16 5 Q18 6 21 13"),
  pizza: p("M5 8 Q16 3 27 8 L16 28 Z", P.butter) + p("M5 8 Q16 3 27 8", P.tan) + c(13, 12, 2, P.berry) + c(19, 14, 2, P.berry) + c(16, 20, 1.6, P.berry),
  candy: p("M10 16 L4 11 V21 Z M22 16 L28 11 V21 Z", P.lilac) + c(16, 16, 6.5, P.rose) + p("M12 13 Q16 19 20 13"),
  sandwich: p("M4 14 L16 6 L28 14 Z", P.tan) + p("M4 14 H28 V18 H4 Z", P.leaf) + p("M4 18 H28 V24 H4 Z", P.tan),
  watermelon: p("M4 12 H28 Q28 27 16 27 Q4 27 4 12 Z", P.berry) + p("M4 12 Q4 27 16 27 Q28 27 28 12", P.leaf) + p("M6.5 12 Q7 23 16 24 Q25 23 25.5 12 Z", P.berry) + dot(12, 16) + dot(16, 18) + dot(20, 16),
  noodles: p("M4 15 H28 Q28 27 16 27 Q4 27 4 15 Z", P.butter) + p("M9 15 Q10 8 13 6 M14 15 Q15 8 18 6 M19 15 Q20 8 23 6"),
  onigiri: p("M16 5 Q28 20 26 25 Q24 28 16 28 Q8 28 6 25 Q4 20 16 5 Z", P.white) + p("M11 21 H21 V28 H11 Z", "#55606e"),
  sock: p("M10 4 H19 V17 L25 21 Q28 25 24 27 L13 27 Q8 27 9 21 Z", P.stone) + p("M10 8 H19"),
  // ---------- collectibles ----------
  pebble: p("M5 20 Q5 11 15 10 Q27 9 27 19 Q27 26 16 26 Q5 26 5 20 Z", P.stone),
  leaf: p("M6 26 Q6 8 26 6 Q26 24 8 26", P.leaf) + p("M6 26 L18 14"),
  acorn: p("M8 14 Q8 8 16 8 Q24 8 24 14 Z", P.tan) + p("M9 14 Q9 26 16 27 Q23 26 23 14 Z", P.butter) + p("M16 8 V4"),
  feather: p("M8 26 Q6 12 24 5 Q26 18 10 24 Z", P.sky) + p("M8 26 L20 10 M12 20 L9 17 M15 16 L12 13"),
  shell: p("M16 26 L5 14 Q8 6 16 5 Q24 6 27 14 Z", P.rose) + p("M16 26 L11 9 M16 26 V6 M16 26 L21 9"),
  mushroom: p("M5 16 Q6 5 16 5 Q26 5 27 16 Z", P.peach) + p("M12 16 V25 Q12 27 14 27 H18 Q20 27 20 25 V16", P.cream) + `<circle cx="12" cy="11" r="1.6" fill="#fff" stroke="none"/><circle cx="20" cy="10" r="2" fill="#fff" stroke="none"/>`,
  flower: [0, 72, 144, 216, 288].map((d) => c(16 + 6 * Math.cos((d * Math.PI) / 180), 14 + 6 * Math.sin((d * Math.PI) / 180), 4.2, P.rose)).join("") + c(16, 14, 3.5, P.butter) + p("M16 22 V29"),
  button: c(16, 16, 11, P.peach) + dot(13, 13, 1.6) + dot(19, 13, 1.6) + dot(13, 19, 1.6) + dot(19, 19, 1.6),
  paperclip: p("M12 24 V9 Q12 5 16 5 Q20 5 20 9 V22 Q20 26 17 26 Q14 26 14 22 V10"),
  marble: c(16, 16, 11, P.sky) + p("M9 18 Q16 10 23 15") + c(12, 12, 2, P.white),
  key: c(10, 12, 6, P.butter) + p("M15 15 L27 27 M22 22 L25 19 M25 25 L28 22"),
  compass: c(16, 16, 12, P.cream) + p("M16 7 L19 16 L16 25 L13 16 Z", P.peach) + dot(16, 16, 1.6),
  kite: p("M16 3 L26 13 L16 25 L6 13 Z", P.rose) + p("M16 3 V25 M6 13 H26") + p("M16 25 Q12 28 16 30 Q20 31 17 32"),
  cassette: p("M4 8 H28 V24 H4 Z", P.lilac) + c(11, 15, 3, P.white) + c(21, 15, 3, P.white) + p("M10 24 L12 20 H20 L22 24"),
  snowglobe: c(16, 13, 10, P.sky) + p("M8 23 H24 L26 28 H6 Z", P.tan) + dot(12, 10, 0.9) + dot(18, 8, 0.9) + dot(20, 14, 0.9) + p("M13 19 L16 14 L19 19 Z", P.leaf),
  camera: p("M4 10 H10 L12 7 H20 L22 10 H28 V26 H4 Z", P.stone) + c(16, 18, 5, P.sky),
  gem: p("M9 6 H23 L28 13 L16 27 L4 13 Z", P.lilac) + p("M4 13 H28 M12 6 L16 13 L20 6 M16 13 V27"),
  telescope: p("M5 17 L23 8 L26 14 L8 23 Z", P.sky) + p("M14 20 L11 29 M15 19 L20 29"),
  bottle: p("M13 3 H19 V9 Q24 12 24 18 V26 Q24 28 22 28 H10 Q8 28 8 26 V18 Q8 12 13 9 Z", P.mint) + p("M11 18 H21 V23 H11 Z", P.cream),
  rocket: p("M16 3 Q24 9 22 21 H10 Q8 9 16 3 Z", P.white) + c(16, 12, 2.6, P.sky) + p("M10 17 L6 23 H10 M22 17 L26 23 H22") + p("M13 21 L16 28 L19 21", P.peach),
  meteor: c(20, 20, 7, P.stone) + p("M4 4 L14 14 M9 3 L16 10 M3 10 L10 16"),
  star: star(16, 16, 12, P.butter),
  rainbow: p("M3 24 Q3 8 16 8 Q29 8 29 24", "none") + p("M3 24 Q3 8 16 8 Q29 8 29 24 H24 Q24 13 16 13 Q8 13 8 24 Z", P.rose) + p("M8 24 Q8 13 16 13 Q24 13 24 24 H20 Q20 17 16 17 Q12 17 12 24 Z", P.mint),
};

/** Zone scenes for the pet's World cards (120×120, same ink style). */
export const ZONE_ART: Record<string, string> = {
  meadow: `${c(70, 44, 22, P.butter)}${p("M10 110 Q40 70 70 96 Q90 76 120 92 V120 H10 Z", P.leaf)}${c(34, 98, 5, P.white)}${c(34, 98, 2, P.peach)}`,
  woods: `${p("M40 18 L62 58 H50 L68 92 H12 L30 58 H18 Z", P.mint)}${p("M88 30 L106 62 H96 L112 92 H64 L80 62 H70 Z", P.leaf)}${p("M34 92 H46 V110 H34 Z", P.tan)}${p("M84 92 H94 V110 H84 Z", P.tan)}`,
  caves: `${p("M8 112 Q10 40 60 30 Q110 40 112 112 Z", P.lilac)}${p("M36 112 Q38 70 60 66 Q82 70 84 112 Z", "#7a6aa8")}${p("M24 50 L30 30 L36 50 Z", P.sky)}${p("M86 44 L92 22 L98 44 Z", P.rose)}`,
  clouds: `${c(40, 64, 18, P.white)}${c(62, 54, 22, P.white)}${c(86, 66, 16, P.white)}${p("M30 76 H96 L84 100 H44 Z", P.leaf)}${star(98, 24, 8, P.butter)}`,
  peaks: `${p("M6 112 L46 36 L66 70 L82 48 L116 112 Z", P.peach)}${p("M40 48 L46 36 L52 48 Q46 52 40 48 Z", P.white)}${p("M58 30 Q62 22 58 14 M66 30 Q72 22 68 12", "none")}`,
  shore: `${p("M0 90 Q30 80 60 90 Q90 100 120 88 V120 H0 Z", P.sky)}${p("M0 104 Q40 96 80 106 Q100 110 120 104 V120 H0 Z", P.sand)}${star(30, 30, 9, P.butter)}${star(82, 20, 6, P.butter)}${star(100, 50, 5, P.rose)}`,
};

export function iconSvg(name: string, size = 24, strokeWidth = 2.4): string {
  const body = ICONS[name] ?? ICONS.sparkle;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 32 32" fill="none"><g stroke="${INK}" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round">${body}</g></svg>`;
}

export function zoneArtSvg(zone: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" fill="none"><g stroke="${INK}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">${ZONE_ART[zone] ?? ""}</g></svg>`;
}
