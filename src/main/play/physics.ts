// Tiny platformer physics for things that live on the desktop (the pet, the
// fetch ball). Pure functions so it can be unit-tested. Coordinates are
// screen points; a body's (x, y) is its FEET (bottom centre).
//
// Tuning notes come from platformer "game feel" guides: stronger gravity on
// the way down, a short coyote time before walking off a ledge becomes a fall,
// and a terminal velocity so long drops stay readable.

export interface Rect { x: number; y: number; w: number; h: number }
/** A ledge you can stand on: the top edge of a window, or a screen floor. */
export interface Surface { id: number; x1: number; x2: number; y: number }

export type BodyState = "ground" | "air" | "held" | "frozen";
export interface Body {
  x: number;
  y: number;
  vx: number;
  vy: number;
  state: BodyState;
  /** Surface currently stood on (window id, or negative for screen floors). */
  on: number | null;
  /** Left edge of that surface last frame, so we can ride windows that move. */
  onX1: number;
  coyote: number;
  /** Rough height of the body, for bumping into the top of the screen. */
  height: number;
  /** Sticks every landing (no bounce): the pet is a runner, the ball is not. */
  stick?: boolean;
}

export const PHYS = {
  gravityUp: 0.85,
  gravityDown: 1.2,
  maxFall: 28,
  airDrag: 0.995,
  wallBounce: 0.45,
  floorBounceMin: 9, // landings faster than this bounce a little
  floorBounce: 0.28,
  coyoteFrames: 6,
  standTolerance: 4,
  maxThrow: 34,
};

export function newBody(x: number, y: number, height = 110): Body {
  return { x, y, vx: 0, vy: 0, state: "air", on: null, onX1: 0, coyote: 0, height };
}

/** Screen floors (bottom of each work area) plus the tops of app windows. */
export function buildSurfaces(workAreas: Rect[], windows: (Rect & { id: number })[]): Surface[] {
  const floors = workAreas.map((a, i) => ({ id: -1 - i, x1: a.x, x2: a.x + a.w, y: a.y + a.h }));
  const ledges = windows
    .filter((w) => {
      const area = workAreas.find((a) => w.x + w.w / 2 >= a.x && w.x + w.w / 2 <= a.x + a.w);
      // Ignore windows hugging the top of the screen (maximised/fullscreen): standing there would hide him.
      return area && w.y > area.y + 40 && w.y < area.y + area.h - 40;
    })
    .map((w) => ({ id: w.id, x1: w.x, x2: w.x + w.w, y: w.y }));
  return [...floors, ...ledges];
}

export function surfaceUnder(surfaces: Surface[], x: number, y: number, tol = PHYS.standTolerance): Surface | null {
  let best: Surface | null = null;
  for (const s of surfaces) if (x >= s.x1 && x <= s.x2 && Math.abs(s.y - y) <= tol && (!best || s.y < best.y)) best = s;
  return best;
}

function areaFor(areas: Rect[], x: number, y: number): Rect {
  return areas.find((a) => x >= a.x && x <= a.x + a.w && y >= a.y - 400 && y <= a.y + a.h + 400) ?? areas.reduce((p, a) => (Math.abs(a.x + a.w / 2 - x) < Math.abs(p.x + p.w / 2 - x) ? a : p), areas[0]);
}

export interface StepEvents {
  landed?: number; // impact speed
  bounced?: "wall" | "ceiling" | "floor";
  walkedOff?: boolean;
  rescued?: boolean;
}

/** Advance one frame (~16 ms). Mutates and returns the body. */
export function step(b: Body, surfaces: Surface[], areas: Rect[]): StepEvents {
  const ev: StepEvents = {};
  if (b.state === "held" || b.state === "frozen") return ev;
  const area = areaFor(areas, b.x, b.y);

  if (b.state === "ground") {
    const s = surfaces.find((x) => x.id === b.on);
    if (s && b.x >= s.x1 && b.x <= s.x2) {
      // Ride the window if it moved.
      b.x += s.x1 - b.onX1;
      b.onX1 = s.x1;
      b.y = s.y;
      b.coyote = PHYS.coyoteFrames;
    } else {
      // Either walked off the end, or the window moved/closed: brief coyote time, then fall.
      const other = surfaceUnder(surfaces, b.x, b.y);
      if (other) {
        b.on = other.id;
        b.onX1 = other.x1;
        b.y = other.y;
      } else if (--b.coyote <= 0 || !s) {
        b.state = "air";
        b.on = null;
        b.vy = Math.max(b.vy, 0);
        ev.walkedOff = true;
      }
    }
    if (b.state === "ground") {
      b.x += b.vx;
      b.vx *= 0.8;
    }
  }

  if (b.state === "air") {
    const prevY = b.y;
    b.vy = Math.min(PHYS.maxFall, b.vy + (b.vy > 0 ? PHYS.gravityDown : PHYS.gravityUp));
    b.vx *= PHYS.airDrag;
    b.x += b.vx;
    b.y += b.vy;
    // Land on the highest surface we passed through while moving down.
    if (b.vy > 0) {
      let hit: Surface | null = null;
      for (const s of surfaces) {
        if (b.x >= s.x1 && b.x <= s.x2 && prevY <= s.y + 0.5 && b.y >= s.y && (!hit || s.y < hit.y)) hit = s;
      }
      if (hit) {
        const impact = b.vy;
        b.y = hit.y;
        if (impact > PHYS.floorBounceMin && !b.stick) {
          b.vy = -impact * PHYS.floorBounce; // little bounce, stay airborne
          ev.bounced = "floor";
          ev.landed = impact;
        } else {
          b.state = "ground";
          b.on = hit.id;
          b.onX1 = hit.x1;
          b.vy = 0;
          b.coyote = PHYS.coyoteFrames;
          ev.landed = impact;
        }
      }
    }
  }

  // Screen edges: bounce off the sides and the top.
  const left = area.x + 20, right = area.x + area.w - 20, top = area.y + b.height;
  if (b.x < left) { b.x = left; b.vx = Math.abs(b.vx) * PHYS.wallBounce; ev.bounced ??= "wall"; }
  if (b.x > right) { b.x = right; b.vx = -Math.abs(b.vx) * PHYS.wallBounce; ev.bounced ??= "wall"; }
  if (b.state === "air" && b.y < top && b.vy < 0) { b.y = top; b.vy = Math.abs(b.vy) * PHYS.wallBounce; ev.bounced ??= "ceiling"; }
  // Fell through everything (screen unplugged, glitch): put him back on a floor.
  if (b.y > area.y + area.h + 300) {
    b.x = area.x + area.w / 2;
    b.y = area.y + area.h;
    b.vx = b.vy = 0;
    b.state = "air";
    ev.rescued = true;
  }
  return ev;
}

/** Release velocity from recent pointer samples (last ~80 ms), clamped. */
export function throwVelocity(samples: { x: number; y: number; t: number }[], now: number): { vx: number; vy: number } {
  const recent = samples.filter((s) => now - s.t <= 90);
  if (recent.length < 2) return { vx: 0, vy: 0 };
  const a = recent[0], z = recent[recent.length - 1];
  const dt = Math.max(1, z.t - a.t) / 16.67; // in frames
  const clamp = (v: number) => Math.max(-PHYS.maxThrow, Math.min(PHYS.maxThrow, v));
  return { vx: clamp((z.x - a.x) / dt), vy: clamp((z.y - a.y) / dt) };
}

/** Upward speed needed to rise `height` px under gravityUp (for jumps). */
export const jumpSpeed = (height: number) => Math.min(26, Math.sqrt(2 * PHYS.gravityUp * Math.max(0, height)));

export interface JumpPlan { vx: number; vy: number; frames: number }

/**
 * Launch velocity for a jump from `from` that comes down through `to` (both are feet
 * positions), with an arc that peaks `clearance` px above the higher of the two.
 * Simulates the same per-frame physics as step(), so the landing is exact.
 * Returns null if the jump is too high or too far for him.
 */
export function solveJump(from: { x: number; y: number }, to: { x: number; y: number }, clearance = 40, maxVx = 15): JumpPlan | null {
  const rise = from.y - to.y; // > 0 when the target is higher
  const apex = Math.max(rise, 0) + clearance;
  let vy0 = -Math.sqrt(2 * PHYS.gravityUp * apex);
  if (vy0 < -26) return null; // higher than he can jump
  // Discrete physics rises a little more than the formula says; trim so the arc peaks where we want.
  vy0 = -Math.max(1, Math.sqrt(2 * PHYS.gravityUp * apex) - PHYS.gravityUp / 2);
  let y = from.y, vy = vy0, frames = 0;
  // Fly until we come down through the target height (or give up).
  while (frames < 400) {
    vy = Math.min(PHYS.maxFall, vy + (vy > 0 ? PHYS.gravityDown : PHYS.gravityUp));
    y += vy;
    frames++;
    if (vy > 0 && y >= to.y) break;
  }
  if (frames >= 400) return null;
  const d = PHYS.airDrag;
  const travel = (d * (1 - d ** frames)) / (1 - d); // sum of the drag-decayed steps
  const vx = (to.x - from.x) / travel;
  if (Math.abs(vx) > maxVx) return null; // too far
  return { vx, vy: vy0, frames };
}
