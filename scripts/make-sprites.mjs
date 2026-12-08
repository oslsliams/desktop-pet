// Draws the level-up hats (assets/hats/<id>.png).
// The pet itself is always the user's Character Creator character, rendered at runtime.
// Edit the drawings here and re-run `npm run sprites`.
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

// ---------- hats (original, generic designs) ----------
// Drawn in a 64×48 box; the point (32,44) sits on the pet's head.
const HATS = {
  sprout: `<path d="M32 44 V26" stroke="#2f9e44" stroke-width="3" stroke-linecap="round"/><path d="M32 30 Q18 26 16 14 Q30 14 32 30 Z" fill="#69db7c" stroke="#2f9e44" stroke-width="2"/><path d="M32 26 Q44 22 48 10 Q34 10 32 26 Z" fill="#8ce99a" stroke="#2f9e44" stroke-width="2"/>`,
  party: `<path d="M20 44 L32 6 L44 44 Z" fill="#ff8787" stroke="#c92a2a" stroke-width="2" stroke-linejoin="round"/><path d="M24 32 L40 32 M22 38 L42 38 M27 20 L37 20" stroke="#ffe066" stroke-width="3"/><circle cx="32" cy="6" r="4" fill="#74c0fc" stroke="#1971c2" stroke-width="1.5"/>`,
  flower: `<path d="M10 42 Q32 34 54 42" stroke="#2f9e44" stroke-width="3" fill="none"/>${[14, 24, 34, 44, 52].map((x, i) => `<circle cx="${x}" cy="${40 - (i % 2) * 3}" r="5" fill="${["#ffa8a8", "#ffe066", "#b197fc", "#ffa8a8", "#ffe066"][i]}" stroke="#fff" stroke-width="1.5"/><circle cx="${x}" cy="${40 - (i % 2) * 3}" r="1.8" fill="#f08c00"/>`).join("")}`,
  propeller: `<path d="M12 44 Q12 22 32 22 Q52 22 52 44 Z" fill="#4dabf7" stroke="#1864ab" stroke-width="2"/><path d="M12 44 Q32 36 52 44" stroke="#ffd43b" stroke-width="4" fill="none"/><path d="M32 22 V14" stroke="#495057" stroke-width="2"/><ellipse cx="22" cy="12" rx="10" ry="3" fill="#ff6b6b"/><ellipse cx="42" cy="12" rx="10" ry="3" fill="#ffd43b"/><circle cx="32" cy="12" r="2.5" fill="#495057"/>`,
  chef: `<rect x="18" y="30" width="28" height="14" rx="2" fill="#fff" stroke="#adb5bd" stroke-width="2"/><path d="M18 32 Q8 28 12 18 Q14 8 24 12 Q28 2 38 6 Q46 2 50 12 Q58 16 50 28 Q48 32 46 32 Z" fill="#fff" stroke="#adb5bd" stroke-width="2"/>`,
  headphones: `<path d="M10 44 Q10 14 32 14 Q54 14 54 44" stroke="#343a40" stroke-width="5" fill="none"/><rect x="4" y="34" width="12" height="14" rx="4" fill="#e64980" stroke="#343a40" stroke-width="2"/><rect x="48" y="34" width="12" height="14" rx="4" fill="#e64980" stroke="#343a40" stroke-width="2"/>`,
  tophat: `<ellipse cx="32" cy="42" rx="22" ry="4" fill="#212529"/><rect x="20" y="10" width="24" height="32" rx="2" fill="#343a40" stroke="#000" stroke-width="1.5"/><rect x="20" y="32" width="24" height="5" fill="#c92a2a"/>`,
  cowboy: `<path d="M4 38 Q32 50 60 38 Q56 44 32 46 Q8 44 4 38 Z" fill="#a0703a" stroke="#6b4423" stroke-width="2"/><path d="M18 40 Q16 18 26 14 Q32 20 38 14 Q48 18 46 40 Z" fill="#b8844a" stroke="#6b4423" stroke-width="2"/><path d="M18 36 Q32 40 46 36" stroke="#6b4423" stroke-width="3" fill="none"/>`,
  wizard: `<path d="M8 44 Q32 36 56 44 Q32 50 8 44 Z" fill="#5f3dc4" stroke="#3b2483" stroke-width="2"/><path d="M18 42 L36 2 Q38 0 40 4 L46 42 Z" fill="#7048e8" stroke="#3b2483" stroke-width="2" stroke-linejoin="round"/><circle cx="30" cy="28" r="2" fill="#ffe066"/><circle cx="38" cy="18" r="1.5" fill="#ffe066"/><path d="M36 34 l1.5 3 3 .4 -2.2 2.1 .5 3 -2.8 -1.4 -2.8 1.4 .5 -3 -2.2 -2.1 3 -.4 Z" fill="#ffe066"/>`,
  halo: `<ellipse cx="32" cy="26" rx="18" ry="6" fill="none" stroke="#ffd43b" stroke-width="5"/><ellipse cx="32" cy="26" rx="18" ry="6" fill="none" stroke="#fff3bf" stroke-width="1.5"/>`,
  crown: `<path d="M12 44 L10 18 L22 30 L32 12 L42 30 L54 18 L52 44 Z" fill="#fcc419" stroke="#e67700" stroke-width="2" stroke-linejoin="round"/><circle cx="22" cy="38" r="3" fill="#fa5252"/><circle cx="32" cy="36" r="3.5" fill="#4dabf7"/><circle cx="42" cy="38" r="3" fill="#51cf66"/>`,
  astronaut: `<circle cx="32" cy="30" r="24" fill="rgba(208,235,255,.35)" stroke="#dee2e6" stroke-width="4"/><path d="M16 22 Q22 12 32 10" stroke="#fff" stroke-width="3" fill="none" stroke-linecap="round" opacity=".8"/><rect x="26" y="2" width="12" height="5" rx="2" fill="#adb5bd"/>`,
};
{
  const dir = path.resolve("assets/hats");
  fs.mkdirSync(dir, { recursive: true });
  for (const [id, art] of Object.entries(HATS)) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="96" viewBox="0 0 64 48">${art}</svg>`;
    await sharp(Buffer.from(svg)).png().toFile(path.join(dir, `${id}.png`));
  }
  console.log("wrote hats");
}
