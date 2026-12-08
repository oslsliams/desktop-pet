// the pet's runner move set: the poses for running windows like a parkour course.
// Shared by the Character Creator renderer (avatar.ts) and the bundled skins
// (scripts/make-sprites.mjs), so every skin moves the same way.
//
// Poses are drawn facing right (the renderer mirrors him when he faces left).
// Game-feel notes: a crouch before every jump (anticipation), a tuck in the air,
// squash on landing, and a roll that carries speed out of a big drop.

export const RUNNER_ANIMS = {
  run: { frames: 4, fps: 12 },
  crouch: { frames: 2, fps: 10 },
  jump: { frames: 2, fps: 10 },
  land: { frames: 2, fps: 10 },
  roll: { frames: 4, fps: 14 },
  ledge: { frames: 2, fps: 3 },
  mantle: { frames: 3, fps: 9 },
  perch: { frames: 4, fps: 1.2 },
  slide: { frames: 2, fps: 6 },
} as const;
export type RunnerAnim = keyof typeof RUNNER_ANIMS;

export interface PoseLike {
  dy: number;
  sx: number;
  sy: number;
  eyes: string;
  mouth: string;
  extra: string | null;
  lean: number;
  feet: number;
  wave: number;
  look: number;
  /** Whole-body rotation around the middle of the body (rolls). */
  spin: number;
}

/** Fills in a runner pose. Returns false if `anim` isn't one of the runner moves. */
export function runnerPose(anim: string, i: number, p: PoseLike): boolean {
  switch (anim) {
    // Sprint: hard forward lean, long stride, eyes on the line ahead.
    case "run": p.lean = [11, 13, 11, 13][i]; p.dy = [0, -5, 0, -5][i]; p.feet = [-2, 0, 2, 0][i]; p.look = 3; p.mouth = "flat"; p.extra = i % 2 ? "speed2" : "speed1"; p.sy = [1, 1.02, 1, 1.02][i]; break;
    // Anticipation: load up before the jump.
    case "crouch": p.sy = [0.9, 0.84][i]; p.sx = [1.06, 1.1][i]; p.dy = [4, 8][i]; p.lean = 7; p.look = 3; p.mouth = "flat"; p.feet = 1.5; break;
    // In the air: tucked, leaning into the jump.
    case "jump": p.sy = [1.06, 0.94][i]; p.sx = [0.95, 1.04][i]; p.lean = [9, 14][i]; p.feet = [2, 2.5][i]; p.dy = [-3, -6][i]; p.look = 3; p.mouth = "flat"; break;
    // Stick the landing: squash, then settle.
    case "land": p.sy = [0.82, 0.95][i]; p.sx = [1.14, 1.04][i]; p.dy = [8, 3][i]; p.feet = 1.5; p.mouth = "flat"; p.extra = i === 0 ? "dust" : null; break;
    // Roll out of a big drop: a full turn, tucked small.
    case "roll": p.spin = [0, 90, 180, 270][i]; p.sy = 0.84; p.sx = 0.92; p.dy = 6; p.feet = 2.5; p.eyes = "closed"; p.mouth = "flat"; break;
    // Hanging from a window's top edge by the arms.
    case "ledge": p.extra = "grip"; p.sy = 1.06; p.sx = 0.96; p.dy = [2, 4][i]; p.feet = [-1, 1][i]; p.mouth = "flat"; p.lean = [-2, 2][i]; break;
    // Pulling up over the edge.
    case "mantle": p.extra = i === 0 ? "grip" : null; p.wave = [0, -110, -40][i]; p.lean = [4, 16, 8][i]; p.sy = [1.04, 0.9, 0.96][i]; p.dy = [-2, 4, 2][i]; p.feet = [1, 2, 1.5][i]; p.mouth = "flat"; break;
    // Perched on the highest edge like he owns it: crouched low, watching the screen.
    case "perch": p.sy = 0.86; p.sx = 1.08; p.dy = 8; p.lean = [3, 3, 4, 3][i]; p.feet = 2; p.look = [2, 2, -2, -2][i]; p.mouth = "flat"; if (i === 1) p.eyes = "blink"; break;
    // Sliding down a window's side.
    case "slide": p.lean = [-6, -7][i]; p.sy = 1.04; p.feet = [1.5, 1][i]; p.extra = "sparks"; p.mouth = "flat"; break;
    default: return false;
  }
  return true;
}

/** Effects drawn on top of a frame (speed lines behind him, landing dust). */
export function runnerEffect(kind: string | null, hand = "#ffdcbf"): string | null {
  const line = (x1: number, y: number, len: number, o: number) => `<path d="M${x1} ${y} h${len}" stroke="#9aa3b5" stroke-width="2.4" stroke-linecap="round" opacity="${o}"/>`;
  switch (kind) {
    case "speed1": return line(4, 70, 16, 0.7) + line(10, 86, 12, 0.5) + line(2, 100, 18, 0.6);
    case "speed2": return line(8, 74, 14, 0.5) + line(2, 90, 18, 0.7) + line(10, 104, 10, 0.45);
    // Both hands gripping the edge above his head (the ledge line runs through them).
    case "grip": return [50, 78].map((x) => `<ellipse cx="${x}" cy="12" rx="7.5" ry="6.5" fill="${hand}" stroke="#2b2330" stroke-width="2"/>`).join("");
    case "sparks": return `<g stroke="#ffb347" stroke-width="2" stroke-linecap="round"><path d="M100 112 l8 -4"/><path d="M98 118 l10 0"/><path d="M102 106 l6 -7"/></g>`;
    case "dust": return `<g fill="#cfc6bd" opacity=".85"><circle cx="34" cy="116" r="5"/><circle cx="26" cy="112" r="3.5"/><circle cx="94" cy="116" r="5"/><circle cx="102" cy="112" r="3.5"/></g>`;
    default: return null;
  }
}

/** Centre of the body, which rolls spin around (frame coordinates, before scaling). */
export const SPIN_CENTRE = { x: 64, y: 72 };

/**
 * Where a point on the unposed figure ends up after the pose transform
 * (lean around the feet, squash, bob, then spin around the body centre).
 * Used for hat and scarf anchors.
 */
export function posedPoint(p: PoseLike, x: number, y: number): { x: number; y: number } {
  // translate(0, dy)
  let px = x, py = y + p.dy;
  // scale around (64,112)
  px = 64 + (px - 64) * p.sx;
  py = 112 + (py - 112) * p.sy;
  // rotate lean around (64,112)
  const a = (p.lean * Math.PI) / 180;
  let rx = 64 + (px - 64) * Math.cos(a) - (py - 112) * Math.sin(a);
  let ry = 112 + (px - 64) * Math.sin(a) + (py - 112) * Math.cos(a);
  if (p.spin) {
    const s = (p.spin * Math.PI) / 180;
    const cx = SPIN_CENTRE.x, cy = SPIN_CENTRE.y;
    const nx = cx + (rx - cx) * Math.cos(s) - (ry - cy) * Math.sin(s);
    const ny = cy + (rx - cx) * Math.sin(s) + (ry - cy) * Math.cos(s);
    rx = nx;
    ry = ny;
  }
  return { x: rx, y: ry };
}
