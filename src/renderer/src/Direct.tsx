// Point and direct: a see-through layer over the screen. Your windows are outlined;
// hover one to see what the pet will do there, click to send them. Esc cancels.
// It only exists while you're choosing, so it costs nothing the rest of the time.
import { useEffect, useMemo, useState } from "react";
import { api } from "./api";

interface Win { x: number; y: number; w: number; h: number; app: string; standable: boolean }

export function Direct() {
  const [data, setData] = useState<{ windows: Win[]; name: string; origin: { x: number; y: number } } | null>(null);
  const [mouse, setMouse] = useState<{ x: number; y: number } | null>(null);

  useEffect(() => {
    api.directInit().then(setData);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && api.directCancel();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const o = data?.origin ?? { x: 0, y: 0 };
  // Front-most window under the cursor (the list comes front to back).
  const hover = useMemo(() => {
    if (!data || !mouse) return null;
    const sx = mouse.x + o.x, sy = mouse.y + o.y;
    return data.windows.find((w) => sx >= w.x && sx <= w.x + w.w && sy >= w.y && sy <= w.y + w.h) ?? null;
  }, [data, mouse, o.x, o.y]);

  if (!data) return null;
  const hint = !mouse ? "" : hover ? (hover.standable ? `Land on ${hover.app || "this window"}` : `Climb the side of ${hover.app || "this window"}`) : "Run here";

  return (
    <div
      className="direct"
      onMouseMove={(e) => setMouse({ x: e.clientX, y: e.clientY })}
      onClick={(e) => api.directPick({ x: e.clientX + o.x, y: e.clientY + o.y })}
      onContextMenu={(e) => (e.preventDefault(), api.directCancel())}
    >
      {data.windows.map((w, i) => (
        <div
          key={i}
          className={`direct-win ${w === hover ? "hover" : ""} ${w.standable ? "standable" : ""}`}
          style={{ left: w.x - o.x, top: w.y - o.y, width: w.w, height: w.h }}
        />
      ))}
      <div className="direct-pill">
        Click where <strong>{data.name}</strong> should go <span>· Esc to cancel</span>
      </div>
      {mouse && (
        <div className="direct-tip" style={{ left: mouse.x + 16, top: mouse.y + 16 }}>
          {hint}
        </div>
      )}
    </div>
  );
}
