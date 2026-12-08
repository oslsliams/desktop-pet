// the pet's signature: a scarf tail that trails behind him when he moves.
// A tiny rope simulation (verlet points + length constraints). The window
// moving under it is what makes it trail: points keep their place on the
// screen while the window slides away, so the tail streams out behind.
// It only runs while he's moving and stops once it has settled (battery).
import { memo, useEffect, useRef } from "react";

const SEGMENTS = 7;
const MOVING = new Set(["walk", "run", "jump", "fall", "held", "roll", "crouch", "land", "mantle", "ledge", "climb", "slide"]);

interface Props {
  color: string;
  edge: string;
  /** Neck point in sprite pixels for the current frame, already mirrored for facing. */
  neck: () => { x: number; y: number };
  size: number; // sprite size in px
  face: 1 | -1;
  anim: string;
  still: boolean; // reduced motion / asleep: hang straight, never simulate
}

export const Scarf = memo(function Scarf({ color, edge, neck, size, face, anim, still }: Props) {
  const pathRef = useRef<SVGPathElement>(null);
  const edgeRef = useRef<SVGPathElement>(null);
  const pts = useRef<{ x: number; y: number; px: number; py: number }[]>([]);
  const raf = useRef(0);
  const k = size / 128;
  const pad = size * 0.6; // room around the sprite for the tail to swing into
  const seg = 6.5 * k;

  const draw = () => {
    const p = pts.current;
    if (!p.length) return;
    const d = `M${p[0].x} ${p[0].y}` + p.slice(1).map((q) => ` L${q.x.toFixed(1)} ${q.y.toFixed(1)}`).join("");
    pathRef.current?.setAttribute("d", d);
    edgeRef.current?.setAttribute("d", d);
  };

  const anchor = () => {
    const n = neck();
    return { x: n.x + pad, y: n.y + pad };
  };

  const reset = () => {
    const a = anchor();
    pts.current = Array.from({ length: SEGMENTS }, (_, i) => {
      const x = a.x - face * i * seg * 0.35, y = a.y + i * seg * 0.94;
      return { x, y, px: x, py: y };
    });
    draw();
  };

  useEffect(reset, [size, face]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (still) {
      reset();
      return;
    }
    let lastX = window.screenX, lastY = window.screenY, last = 0, calm = 0;
    const tick = (t: number) => {
      raf.current = requestAnimationFrame(tick);
      if (t - last < 30) return; // ~30 fps is plenty for cloth
      last = t;
      const p = pts.current;
      if (!p.length) return;
      // Window motion this frame: the cloth stays behind in screen space.
      const dx = window.screenX - lastX, dy = window.screenY - lastY;
      lastX = window.screenX;
      lastY = window.screenY;
      const moving = MOVING.has(anim);
      const flutter = anim === "run" ? Math.sin(t / 70) * 0.7 : 0;
      let energy = 0;
      const sx = Math.max(-40, Math.min(40, dx)), sy = Math.max(-40, Math.min(40, dy));
      for (let i = 1; i < p.length; i++) {
        const q = p[i];
        // Keep the cloth where it was on screen (no added speed), then integrate.
        q.x -= sx;
        q.px -= sx;
        q.y -= sy;
        q.py -= sy;
        const vx = (q.x - q.px) * 0.9, vy = (q.y - q.py) * 0.9;
        q.px = q.x;
        q.py = q.y;
        q.x += vx - (moving ? face * 0.25 * k : 0);
        q.y += vy + 0.55 * k + flutter * (i / p.length);
        energy += Math.abs(vx) + Math.abs(vy);
      }
      const a = anchor();
      p[0].x = p[0].px = a.x;
      p[0].y = p[0].py = a.y;
      for (let it = 0; it < 3; it++) {
        for (let i = 1; i < p.length; i++) {
          const A = p[i - 1], B = p[i];
          const ex = B.x - A.x, ey = B.y - A.y;
          const len = Math.hypot(ex, ey) || 1;
          const f = (len - seg) / len;
          if (i === 1) {
            B.x -= ex * f;
            B.y -= ey * f;
          } else {
            A.x += ex * f * 0.5;
            A.y += ey * f * 0.5;
            B.x -= ex * f * 0.5;
            B.y -= ey * f * 0.5;
          }
        }
      }
      draw();
      // Settled and not moving: stop until something changes.
      calm = !moving && energy < 0.15 && dx === 0 && dy === 0 ? calm + 1 : 0;
      if (calm > 20) cancelAnimationFrame(raf.current);
    };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
  }, [anim, face, still, size]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <svg
      className="scarf"
      width={size + pad * 2}
      height={size + pad * 2}
      style={{ left: -pad, top: -pad }}
      aria-hidden
    >
      <path ref={edgeRef} fill="none" stroke={edge} strokeWidth={9 * k} strokeLinecap="round" strokeLinejoin="round" />
      <path ref={pathRef} fill="none" stroke={color} strokeWidth={6 * k} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
});
