import { describe, expect, it } from "vitest";
import { buildSurfaces, newBody, step, throwVelocity, jumpSpeed, PHYS, solveJump } from "../src/main/play/physics";

const area = { x: 0, y: 25, w: 1440, h: 875 }; // floor at y = 900
const run = (b: ReturnType<typeof newBody>, surfaces: ReturnType<typeof buildSurfaces>, n = 200) => {
  const events = [];
  for (let i = 0; i < n; i++) events.push(step(b, surfaces, [area]));
  return events;
};

describe("desktop physics", () => {
  it("falls and lands on the screen floor", () => {
    const b = newBody(500, 300);
    const s = buildSurfaces([area], []);
    const ev = run(b, s);
    expect(b.state).toBe("ground");
    expect(b.y).toBe(900);
    expect(ev.some((e) => e.landed)).toBe(true);
  });
  it("lands on top of a window instead of falling through it", () => {
    const b = newBody(500, 100);
    const s = buildSurfaces([area], [{ id: 7, x: 300, y: 400, w: 500, h: 300 }]);
    run(b, s);
    expect(b.on).toBe(7);
    expect(b.y).toBe(400);
  });
  it("ignores maximised windows hugging the top of the screen", () => {
    expect(buildSurfaces([area], [{ id: 1, x: 0, y: 33, w: 1440, h: 860 }]).some((x) => x.id === 1)).toBe(false);
  });
  it("rides a window that moves, and falls when it closes", () => {
    const b = newBody(500, 100);
    let s = buildSurfaces([area], [{ id: 7, x: 300, y: 400, w: 500, h: 300 }]);
    run(b, s);
    s = buildSurfaces([area], [{ id: 7, x: 350, y: 380, w: 500, h: 300 }]); // dragged right and up
    step(b, s, [area]);
    expect([b.x, b.y]).toEqual([550, 380]);
    s = buildSurfaces([area], []); // window closed
    run(b, s);
    expect(b.y).toBe(900);
  });
  it("walks off a ledge after coyote time", () => {
    const b = newBody(790, 100);
    const s = buildSurfaces([area], [{ id: 7, x: 300, y: 400, w: 500, h: 300 }]);
    run(b, s);
    b.x = 820; // stepped past the right edge
    const ev = run(b, s, PHYS.coyoteFrames + 1);
    expect(ev.some((e) => e.walkedOff)).toBe(true);
  });
  it("bounces off the sides of the screen", () => {
    const b = newBody(30, 500);
    b.vx = -20;
    const ev = run(b, buildSurfaces([area], []), 3);
    expect(ev.some((e) => e.bounced === "wall")).toBe(true);
    expect(b.vx).toBeGreaterThan(0);
  });
  it("throw velocity comes from recent pointer movement and is clamped", () => {
    const v = throwVelocity([{ x: 0, y: 0, t: 0 }, { x: 50, y: -20, t: 33 }], 40);
    expect(v.vx).toBeCloseTo(25, 0);
    expect(throwVelocity([{ x: 0, y: 0, t: 0 }, { x: 900, y: 0, t: 16 }], 20).vx).toBe(PHYS.maxThrow);
    expect(throwVelocity([{ x: 0, y: 0, t: 0 }], 10)).toEqual({ vx: 0, vy: 0 });
  });
  it("jump speed reaches the requested height", () => {
    const b = newBody(500, 900);
    b.state = "air";
    b.vy = -jumpSpeed(150);
    let peak = 900;
    for (let i = 0; i < 60; i++) {
      step(b, buildSurfaces([area], []), [area]);
      peak = Math.min(peak, b.y);
    }
    expect(900 - peak).toBeGreaterThan(130);
  });
});

describe("runner jumps", () => {
  const areas = [{ x: 0, y: 0, w: 1600, h: 1000 }];
  const fly = (from: { x: number; y: number }, target: { id: number; x1: number; x2: number; y: number }, aimX: number, clearance = 40) => {
    const plan = solveJump(from, { x: aimX, y: target.y }, clearance);
    expect(plan).not.toBeNull();
    const b = newBody(from.x, from.y);
    b.stick = true;
    b.vx = plan!.vx;
    b.vy = plan!.vy;
    const surfaces = [{ id: -1, x1: 0, x2: 1600, y: 1000 }, target];
    for (let i = 0; i < 400 && b.state === "air"; i++) step(b, surfaces, areas);
    return b;
  };

  it("lands on a higher window, close to where it aimed", () => {
    const b = fly({ x: 300, y: 1000 }, { id: 7, x1: 500, x2: 900, y: 700 }, 560);
    expect(b.on).toBe(7);
    expect(Math.abs(b.x - 560)).toBeLessThan(8);
  });

  it("drops down to a lower window too", () => {
    const b = fly({ x: 900, y: 500 }, { id: 3, x1: 300, x2: 700, y: 800 }, 650, 30);
    expect(b.on).toBe(3);
    expect(Math.abs(b.x - 650)).toBeLessThan(8);
  });

  it("sticks the landing instead of bouncing", () => {
    const b = fly({ x: 200, y: 300 }, { id: -1, x1: 0, x2: 1600, y: 1000 }, 400, 60);
    expect(b.state).toBe("ground");
  });

  it("refuses jumps that are too high or too far", () => {
    expect(solveJump({ x: 0, y: 1000 }, { x: 100, y: 400 })).toBeNull();
    expect(solveJump({ x: 0, y: 1000 }, { x: 1500, y: 1000 }, 20)).toBeNull();
  });
});
