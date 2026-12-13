import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { api } from "./api";
import { iconSvg } from "../../shared/icons";
import { Icon } from "./Icon";
import { Scarf } from "./Scarf";

/** Icon for each drop-menu trick (taught tricks get the wand). */
const TRICK_ICON: Record<string, string> = { "convert-jpg": "image", "convert-png": "image", "convert-webp": "image", "convert-pdf": "pdf", "compress-email": "compress", "compress-custom": "compress", "merge-pdf": "merge", "video-to-mp3": "music", "audio-to-video": "video" };

type Anim =
  | "idle" | "walk" | "sleep" | "happy" | "confused" | "eating" | "fall" | "held"
  | "sit" | "dangle" | "climb" | "wave" | "yawn" | "dance" | "look" | "surprised"
  | "run" | "crouch" | "jump" | "land" | "roll" | "ledge" | "mantle" | "perch" | "slide"
  | "think" | "talk" | "love" | "stretch" | "sneeze" | "laugh" | "dizzy" | "snap";
interface AnimInfo { row: number; frames: number; fps: number; anchors?: { x: number; y: number }[]; necks?: { x: number; y: number }[] }
interface Skin { name: string; manifest: { frameSize: number; hatScale?: number; scarf?: { color: string; edge: string } | null; animations: Record<string, AnimInfo> }; sheet: string }
/** Runner moves come straight from the physics loop and beat mood animations. */
const PHYS_FIRST = ["held", "fall", "climb", "run", "crouch", "jump", "land", "roll", "ledge", "mantle", "slide"];
interface MenuTrick { id: string; name: string; icon: string; asksTargetMB: boolean }
type BubbleAction = { label: string; kind: "reveal" | "open" | "copy" | "undo" | "run" | "dismiss" | "ignore" | "reply" | "update"; payload?: any };
interface Bubble { text: string; actions?: BubbleAction[]; error?: boolean; suggestion?: { kind: string; files: string[] } }
interface PetState {
  busy: boolean;
  queue: number;
  focus: { mode: "idle" | "focus" | "adventure"; endsAt: number; minutes: number };
  shelf: number;
  hat: string | null;
  name?: string;
  look: { scale: number; walking: boolean; walkSpeed: number; sleepAfterMin: number; reduceMotion: boolean; saver?: boolean };
  paused: boolean;
}
interface ShelfItem { path: string; name: string; size: number; thumb: string | null }

const BASE = 128;
/** The little status badge by his head while he works for you. The mic one means the microphone is on. */
const ASSIST_ICON: Record<string, string> = { listening: "🎙", thinking: "💭", speaking: "💬", processing: "⚙︎", awaiting: "?", success: "✓", error: "!" };
const ASSIST_LABEL: Record<string, string> = { listening: "Listening (microphone on)", thinking: "Thinking", speaking: "Speaking", processing: "Working on it", awaiting: "Waiting for your OK", success: "Done", error: "Something went wrong" };
const fmtSize = (b: number) => (b > 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
const fmtLeft = (ms: number) => {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

export function Pet() {
  const [skin, setSkin] = useState<Skin | null>(null);
  const [anim, setAnim] = useState<Anim>("idle");
  // The current sprite frame lives in a ref: frames are drawn straight onto the element,
  // so the whole pet doesn't re-render several times a second.
  const frameRef = useRef(0);
  const drawFrame = useRef<(f: number) => void>(() => {});
  const hatRef = useRef<HTMLImageElement>(null);
  const [facing, setFacing] = useState<1 | -1>(1);
  const [bubble, setBubble] = useState<Bubble | null>(null);
  // While a conversation is waiting for your reply, passing remarks must not replace it.
  const talking = useRef(false);
  useEffect(() => {
    talking.current = !!bubble?.actions?.some((a) => a.kind === "reply");
  }, [bubble]);
  const [menu, setMenu] = useState<{ files: string[]; bytes: number; tricks: MenuTrick[] } | null>(null);
  const [menuIndex, setMenuIndex] = useState(0);
  const [askMB, setAskMB] = useState<{ id: string; files: string[] } | null>(null);
  const [mb, setMb] = useState("10");
  const [state, setState] = useState<PetState | null>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const [hatImg, setHatImg] = useState<string | null>(null);
  const [shelfOpen, setShelfOpen] = useState(false);
  const [shelf, setShelf] = useState<ShelfItem[]>([]);
  const [asleep, setAsleep] = useState(false); // screen locked: stop animating
  const [, setTick] = useState(0);
  // Physics & play
  const [phys, setPhys] = useState<{ anim: Anim | null; facing: 1 | -1; mode: string; wall?: "left" | "right" | null }>({ anim: null, facing: 1, mode: "idle" });
  const [forcedSleep, setForcedSleep] = useState(false);
  // Kile 2.0: what the assistant is doing for you (listening, thinking, waiting for your OK…).
  const [assist, setAssist] = useState<{ state: string; detail?: string }>({ state: "idle" });
  const [landKey, setLandKey] = useState(0);
  const [hard, setHard] = useState(false);
  const [particles, setParticles] = useState<{ id: number; emoji: string; x: number }[]>([]);
  const spawn = useCallback((emojis: string[]) => {
    const now = Date.now();
    const list = emojis.map((emoji, i) => ({ id: now + i, emoji, x: -30 + Math.random() * 60 }));
    setParticles((p) => [...p, ...list].slice(-16));
    setTimeout(() => setParticles((p) => p.filter((x) => !list.includes(x))), 1400);
  }, []);

  const spriteRef = useRef<HTMLDivElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const badgeRef = useRef<HTMLButtonElement>(null);
  const lastActive = useRef(Date.now());
  const animTimer = useRef<number | undefined>(undefined);
  const bubbleTimer = useRef<number | undefined>(undefined);
  const pointer = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const strokes = useRef({ dist: 0, last: 0, x: 0, y: 0 });

  const osReduce = typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  const reduceMotion = !!state?.look.reduceMotion || osReduce;
  const saver = !!state?.look.saver;
  const scale = state?.look.scale ?? 1;
  const SPRITE = Math.round(BASE * scale);

  const say = useCallback((b: Bubble | string | null | undefined, ms?: number) => {
    if (!b) return;
    const next = typeof b === "string" ? { text: b } : b;
    setBubble(next);
    window.clearTimeout(bubbleTimer.current);
    const life = ms ?? (next.suggestion ? 30000 : next.actions?.some((a) => a.kind === "reply") ? 20000 : next.actions?.length ? 12000 : next.error ? 9000 : 5000);
    bubbleTimer.current = window.setTimeout(() => setBubble(null), life);
  }, []);

  const play = useCallback((a: Anim, ms = 0) => {
    setAnim(a);
    frameRef.current = 0;
    window.clearTimeout(animTimer.current);
    if (ms) animTimer.current = window.setTimeout(() => setAnim("idle"), ms);
  }, []);

  const wake = useCallback(() => {
    lastActive.current = Date.now();
    setAnim((a) => (a === "sleep" ? "idle" : a));
  }, []);

  const loadSkin = useCallback(async () => {
    const init = await api.init();
    setSkin(init.skin);
    return init;
  }, []);

  const refreshShelf = useCallback(async () => setShelf(await api.shelfList()), []);

  useEffect(() => {
    loadSkin().then((init) => say(init.hello));
    const offs = [
      api.on("settings:changed", () => loadSkin()),
      api.on("pet:state", (s: PetState) => setState(s)),
      api.on("pet:progress", (t: string | null) => {
        setProgress(t);
        if (t) setAnim("eating");
      }),
      api.on("pet:react", (r: { anim: Anim; text?: string; actions?: BubbleAction[]; error?: boolean }) => {
        wake();
        play(r.anim, r.anim === "happy" || r.anim === "confused" ? 3500 : 0);
        if (r.text) say({ text: r.text, actions: r.actions, error: r.error });
      }),
      api.on("pet:suggest", (s: { kind: string; text: string; files: string[]; options: { label: string; trickId: string; targetMB?: number }[] }) => {
        wake();
        play("happy", 1500);
        say({
          text: s.text,
          suggestion: { kind: s.kind, files: s.files },
          actions: [
            ...s.options.map((o) => ({ label: o.label, kind: "run" as const, payload: { trickId: o.trickId, targetMB: o.targetMB, files: s.files } })),
            { label: "Not now", kind: "dismiss" as const },
            { label: "Don't ask again", kind: "ignore" as const, payload: s.kind },
          ],
        });
      }),
      api.on("pet:open-shelf", () => {
        refreshShelf();
        setShelfOpen(true);
      }),
      api.on("pet:sleep-mode", (on: boolean) => setAsleep(on)),
      api.on("pet:phys", (p: { anim: Anim | null; facing: 1 | -1; mode: string }) => {
        setPhys(p);
        if (p.anim) wake();
      }),
      api.on("pet:land", (l: { impact: number }) => {
        if (l.impact < 3) return;
        setHard(l.impact > 14);
        setLandKey((k) => k + 1);
      }),
      api.on("pet:munch", (emojis: string[]) => {
        play("eating", 1500);
        spawn(emojis);
      }),
      // A line of dialogue that doesn't interrupt what he's doing.
      api.on("pet:assist", (a: { state: string; detail?: string }) => {
        setAssist(a);
        wake();
        // Reuse the existing animations: the character shows the work.
        const anim: Partial<Record<string, Anim>> = { listening: "look", thinking: "think", processing: "think", awaiting: "look", success: "happy", error: "confused" };
        const next = anim[a.state];
        if (next) play(next, a.state === "success" || a.state === "error" ? 2200 : 0);
        else if (a.state === "idle") setAnim((cur) => (cur === "think" || cur === "look" ? "idle" : cur));
      }),
      api.on("pet:say", (m: { text: string; anim?: Anim }) => {
        if (talking.current) return;
        if (m.anim) play(m.anim, 2200);
        say(m.text, Math.min(7000, 2600 + m.text.length * 45));
      }),
      // You stepped away: he dozes off until you're back.
      api.on("pet:force-sleep", (on: boolean) => {
        setForcedSleep(on);
        setAnim(on ? "sleep" : "idle");
        if (!on) lastActive.current = Date.now();
      }),
    ];
    return () => offs.forEach((off) => off());
  }, [loadSkin, play, say, wake, refreshShelf]);

  // Hat image follows the setting.
  useEffect(() => {
    if (!state?.hat) return setHatImg(null);
    api.hatImage(state.hat).then(setHatImg);
  }, [state?.hat]);

  // Countdown re-render while focusing/adventuring.
  useEffect(() => {
    if (!state || state.focus.mode === "idle") return;
    const id = window.setInterval(() => setTick((t) => t + 1), 1000);
    return () => window.clearInterval(id);
  }, [state]);

  // Frame ticker (paused while the screen is locked; slower with reduced motion).
  const moodAnim = ["happy", "eating", "confused", "wave", "think", "talk", "love", "laugh", "dizzy", "snap", "surprised"].includes(anim) || (anim === "look" && assist.state !== "idle");
  const shownAnim: Anim =
    phys.anim && PHYS_FIRST.includes(phys.anim)
      ? phys.anim
      : forcedSleep || anim === "sleep"
        ? "sleep"
        : moodAnim
          ? anim
          : phys.anim ?? anim;
  const info = skin?.manifest.animations[shownAnim] ?? skin?.manifest.animations.idle;
  useEffect(() => {
    if (!info || asleep) return;
    // Battery saver plays a little slower; reduced motion slower still.
    // At most 10 fps: every new frame makes the window re-composite, and chunky frames suit the style.
    // Standing idle (most of the time): a slow 2.5 fps breath. Each frame costs a redraw.
    const base = shownAnim === "idle" ? Math.min(info.fps, 2.5) : info.fps;
    const fps = reduceMotion ? Math.min(base, 2) : Math.min(10, saver ? Math.max(1, base * 0.7) : base);
    const id = window.setInterval(() => {
      frameRef.current = (frameRef.current + 1) % info.frames;
      drawFrame.current(frameRef.current);
    }, 1000 / fps);
    return () => window.clearInterval(id);
  }, [info, asleep, reduceMotion, saver, shownAnim]);

  // Falling asleep when ignored (walking/wandering now lives in the physics loop).
  useEffect(() => {
    if (!state) return;
    const tick = window.setInterval(() => {
      if (state.busy || menu || askMB || shelfOpen || pointer.current || asleep) return;
      setAnim((a) => {
        if (a === "idle" && Date.now() - lastActive.current > state.look.sleepAfterMin * 60_000) {
          api.speech("sleep").then((t: string | null) => say(t, 3000));
          return "sleep";
        }
        return a;
      });
    }, 4000);
    return () => window.clearInterval(tick);
  }, [state, menu, askMB, shelfOpen, asleep, say]);
  useEffect(() => api.asleep(anim === "sleep"), [anim]);

  // Tell the main process which parts of the window should catch the mouse (only when they change).
  const sentRects = useRef("");
  useLayoutEffect(() => {
    const rects = [spriteRef.current, overlayRef.current, badgeRef.current]
      .filter(Boolean)
      .map((el) => el!.getBoundingClientRect())
      .filter((r) => r.width > 0)
      .map((r) => ({ x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }));
    const key = JSON.stringify(rects);
    if (key === sentRects.current) return;
    sentRects.current = key;
    api.hitRects(rects);
  });

  // Keyboard: arrows/enter/number keys in the drop menu, Escape closes things.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMenu(null);
        setAskMB(null);
        setShelfOpen(false);
        setBubble(null);
        return;
      }
      if (!menu) return;
      if (e.key === "ArrowDown" || e.key === "ArrowRight") setMenuIndex((i) => (i + 1) % menu.tricks.length);
      else if (e.key === "ArrowUp" || e.key === "ArrowLeft") setMenuIndex((i) => (i - 1 + menu.tricks.length) % menu.tricks.length);
      else if (e.key === "Enter") choose(menu.tricks[menuIndex]);
      else if (/^[1-9]$/.test(e.key) && menu.tricks[+e.key - 1]) choose(menu.tricks[+e.key - 1]);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // ----- input -----
  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    wake();
    pointer.current = { x: e.screenX, y: e.screenY, moved: false };
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const p = pointer.current;
    if (p && !p.moved && Math.hypot(e.screenX - p.x, e.screenY - p.y) > 4) {
      p.moved = true;
      api.dragStart();
    }
    // Petting: stroke the mouse back and forth over the pet.
    if (!p && !state?.busy) {
      const s = strokes.current;
      const now = Date.now();
      if (now - s.last > 600) s.dist = 0;
      s.dist += Math.hypot(e.screenX - s.x, e.screenY - s.y);
      s.x = e.screenX;
      s.y = e.screenY;
      s.last = now;
      if (s.dist > 900) {
        s.dist = -2000; // cooldown
        wake();
        api.petted();
      }
    }
  };
  const onPointerUp = () => {
    const p = pointer.current;
    pointer.current = null;
    if (!p) return;
    if (p.moved) api.dragEnd();
    else if (!menu) {
      // Wait a beat: if a second click follows, it's a double-click (chat), not a poke.
      window.clearTimeout(clickTimer.current);
      clickTimer.current = window.setTimeout(() => {
        play("happy", 1200);
        api.speech("hello").then((t: string | null) => say(t, 2500));
      }, 260);
    }
  };
  const clickTimer = useRef<number | undefined>(undefined);
  // Double-click: chat with him.
  const onDoubleClick = () => {
    window.clearTimeout(clickTimer.current);
    setShelfOpen(false);
    play("wave", 1400);
    api.openChat();
  };
  const toggleShelf = () => {
    // Empty shelf: just a short hint (6 s), not a panel that stays open.
    if (!state?.shelf) {
      setShelfOpen(false);
      return say("Shelf's empty. Drop files on me and pick “Hold on shelf”, or hold ⌥ while dropping.", 6000);
    }
    refreshShelf();
    setShelfOpen((o) => !o);
  };

  // Backup releases for dragging: letting go anywhere, losing the pointer, or the window losing
  // focus all count as dropping him, so he can never stay stuck to the cursor.
  useEffect(() => {
    const release = () => {
      const p = pointer.current;
      pointer.current = null;
      if (p?.moved) api.dragEnd();
    };
    window.addEventListener("pointerup", release);
    window.addEventListener("pointercancel", release);
    window.addEventListener("blur", release);
    return () => {
      window.removeEventListener("pointerup", release);
      window.removeEventListener("pointercancel", release);
      window.removeEventListener("blur", release);
    };
  }, []);

  const onDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    if (anim !== "eating" && !state?.busy) {
      wake();
      setAnim("eating");
    }
  };
  const onDragLeave = () => !state?.busy && !menu && setAnim("idle");
  const onDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    const files = Array.from(e.dataTransfer.files).map((f) => api.pathForFile(f)).filter(Boolean);
    if (!files.length) return setAnim("idle");
    // Hold Option/Alt while dropping to put files straight on the shelf.
    if (e.altKey) {
      api.shelfAdd(files);
      return setAnim("idle");
    }
    const r: { files: string[]; bytes: number; tricks: MenuTrick[]; lastTargetMB: number } = await api.tricksFor(files);
    setMb(String(r.lastTargetMB));
    if (!r.files.length) {
      play("confused", 3000);
      return say({ text: "I couldn't find any files in that.", error: true });
    }
    api.speech("eating").then((t: string | null) => t && say(t, 1500));
    setMenuIndex(0);
    setMenu({ files: r.files, bytes: r.bytes, tricks: r.tricks });
  };

  function choose(t: MenuTrick) {
    if (!menu) return;
    if (t.asksTargetMB) setAskMB({ id: t.id, files: menu.files });
    else api.run({ id: t.id, files: menu.files });
    setMenu(null);
  }

  const doAction = (a: BubbleAction) => {
    switch (a.kind) {
      case "reveal": api.reveal(a.payload); break;
      case "open": api.open(a.payload); break;
      case "update": api.updateNow(); break;
      case "copy": api.copy(a.payload); say("Copied!", 1500); return;
      case "undo": api.undo(a.payload); break;
      case "ignore": api.ignoreSuggestion(a.payload); break;
      case "reply": talking.current = false; api.talkReply(a.payload); break;
      case "run":
        if (a.payload?.trickId) api.run({ id: a.payload.trickId, files: a.payload.files, targetMB: a.payload.targetMB, fromSuggestion: true });
        else api.bubbleRun(a.payload);
        break;
    }
    setBubble(null);
  };

  const face = phys.anim || phys.mode !== "idle" ? phys.facing : facing;
  const peekTilt = phys.wall === "left" ? "rotate(90deg)" : phys.wall === "right" ? "rotate(-90deg)" : "";
  const peekFace = phys.wall ? 1 : face;
  const cols = skin ? Math.max(...Object.values(skin.manifest.animations).map((a) => a.frames)) : 1;
  const k = skin ? SPRITE / skin.manifest.frameSize : 1;
  const f = info ? frameRef.current % info.frames : 0;
  const hs = skin?.manifest.hatScale ?? 1; // creator characters are drawn a bit smaller
  const hatPos = (fr: number) => {
    const a = info?.anchors?.[fr] ?? { x: 64, y: 24 };
    return { left: (peekFace === 1 ? a.x : BASE - a.x) * k - 32 * k * hs, top: a.y * k - 44 * k * hs };
  };
  // Scarf knot for the frame on screen right now (mirrored when he faces left).
  const neckAt = () => {
    const n = info?.necks?.[frameRef.current % (info?.frames || 1)] ?? { x: 64, y: 88 };
    return { x: (peekFace === -1 ? BASE - n.x : n.x) * k, y: n.y * k };
  };
  const spritePos = (fr: number) => (info ? `-${fr * SPRITE}px -${info.row * SPRITE}px` : "0 0");
  drawFrame.current = (fr) => {
    if (spriteRef.current) spriteRef.current.style.backgroundPosition = spritePos(fr);
    if (hatRef.current) {
      const h = hatPos(fr);
      hatRef.current.style.left = `${h.left}px`;
      hatRef.current.style.top = `${h.top}px`;
    }
  };
  const focusLeft = state && state.focus.mode !== "idle" ? fmtLeft(state.focus.endsAt - Date.now()) : null;

  return (
    <div className={`pet-stage ${reduceMotion ? "reduce-motion" : ""}`} onDragOver={onDragOver} onDrop={onDrop}>
      <div className="pet-overlay" ref={overlayRef}>
        {menu && (
          <div className="trick-menu" role="menu" aria-label="Tricks">
            <div className="trick-menu-title">
              {menu.files.length === 1 ? "What should I do with it?" : `${menu.files.length} files`} <span className="muted-inline">· {fmtSize(menu.bytes)}</span>
            </div>
            {menu.tricks.map((t, i) => (
              <button key={t.id} className={`trick-chip ${i === menuIndex ? "focused" : ""}`} role="menuitem" onClick={() => choose(t)} onMouseEnter={() => setMenuIndex(i)} title={i < 9 ? `Press ${i + 1}` : undefined}>
                <Icon name={TRICK_ICON[t.id] ?? "wand"} size={20} /> {t.name}
              </button>
            ))}
            {menu.tricks.length === 0 && <div className="trick-menu-title muted-inline">No tricks for these yet. Teach me one!</div>}
            <button className="trick-chip feed" onClick={() => (api.feed(menu.files), setMenu(null))} title="Eaten files go to the tummy, not the bin, and you can spit them back out."><Icon name="bowl" size={20} /> Feed{state?.name ? ` to ${state.name}` : ""}</button>
            <button className="trick-chip shelf" onClick={() => (api.shelfAdd(menu.files), setMenu(null), setAnim("idle"))}><Icon name="shelf" size={20} /> Hold on shelf</button>
            <button className="trick-chip cancel" onClick={() => (setMenu(null), setAnim("idle"))}>Never mind</button>
          </div>
        )}
        {askMB && (
          <form
            className="trick-menu"
            onSubmit={(e) => {
              e.preventDefault();
              const n = Number(mb);
              if (n > 0) api.run({ id: askMB.id, files: askMB.files, targetMB: n });
              setAskMB(null);
            }}
          >
            <label className="trick-menu-title" htmlFor="mb">Shrink to how many MB?</label>
            <div className="presets">
              {[2, 8, 10, 20, 25].map((n) => (
                <button key={n} type="button" className="trick-chip" onClick={() => setMb(String(n))}>{n}</button>
              ))}
            </div>
            <input id="mb" type="number" min="0.1" step="0.1" value={mb} onChange={(e) => setMb(e.target.value)} autoFocus />
            <div className="row">
              <button className="trick-chip" type="submit">Shrink</button>
              <button className="trick-chip cancel" type="button" onClick={() => setAskMB(null)}>Cancel</button>
            </div>
          </form>
        )}
        {shelfOpen && !menu && !askMB && (
          <div className="trick-menu shelf-panel">
            <div className="trick-menu-title">Shelf · drag files out</div>
            {shelf.length === 0 && <div className="muted-inline">Empty. Drop files on me and pick “Hold on shelf”, or hold ⌥ while dropping.</div>}
            {shelf.map((it) => (
              <div
                key={it.path}
                className="shelf-item"
                draggable
                onDragStart={(e) => {
                  e.preventDefault();
                  api.shelfDrag(it.path);
                }}
                onDoubleClick={() => api.open(it.path)}
                title={it.path}
              >
                {it.thumb ? <img src={it.thumb} alt="" /> : <span className="shelf-icon"><Icon name="pdf" size={22} /></span>}
                <span className="shelf-name">{it.name}</span>
                <button className="x" aria-label={`Remove ${it.name}`} onClick={() => (api.shelfRemove(it.path), setShelf(shelf.filter((s) => s.path !== it.path)))}><Icon name="close" size={14} /></button>
              </div>
            ))}
            {shelf.length > 0 && (
              <div className="row">
                <button
                  className="trick-chip"
                  onClick={async () => {
                    const r = await api.tricksFor(shelf.map((s) => s.path));
                    setShelfOpen(false);
                    setMenuIndex(0);
                    setMenu({ files: r.files, bytes: r.bytes, tricks: r.tricks });
                  }}
                >
                  <Icon name="wand" size={18} /> Use a trick
                </button>
                <button className="trick-chip cancel" onClick={() => (api.shelfClear(), setShelf([]))}>Clear</button>
              </div>
            )}
          </div>
        )}
        {!menu && !askMB && !shelfOpen && (progress || bubble) && (
          <div className={`bubble ${bubble?.error ? "error" : ""}`} onClick={() => !bubble?.actions && setBubble(null)}>
            {progress ? (
              <>
                {progress}
                {state && state.queue > 0 && <span className="bubble-hint">{state.queue} more waiting</span>}
                <div className="bubble-actions">
                  <button onClick={() => api.cancel()}>Cancel</button>
                </div>
              </>
            ) : (
              <>
                {bubble!.text}
                {bubble!.actions && (
                  <div className={`bubble-actions ${bubble!.actions.some((a) => a.kind === "reply") ? "replies" : ""}`}>
                    {bubble!.actions.map((a, i) => (
                      <button key={i} className={a.kind === "dismiss" || a.kind === "ignore" ? "quiet" : a.kind === "reply" ? "reply" : ""} onClick={(e) => (e.stopPropagation(), doAction(a))}>
                        {a.label}
                      </button>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        )}
        {focusLeft && !menu && !askMB && !shelfOpen && !bubble && !progress && (
          <div className="focus-pill" title={state!.focus.mode === "focus" ? "Focus time left" : "Back from adventure in"}>
            <Icon name={state!.focus.mode === "focus" ? "target" : "map"} size={18} /> {focusLeft}
          </div>
        )}
      </div>
      <div
        key={landKey}
        className={`sprite-wrap ${landKey && !reduceMotion && !phys.wall ? (hard ? "land-hard" : "land") : ""} ${shownAnim === "fall" && !reduceMotion ? "stretch" : ""}`}
        // On a wall he turns 90° around his middle. (The landing squash pivots at the feet;
        // without this he'd rotate around his feet and half of him would leave the window.)
        style={{ width: SPRITE, height: SPRITE, transform: peekTilt || undefined, transformOrigin: phys.wall ? "50% 50%" : undefined }}
      >
        {landKey > 0 && !reduceMotion && <span className={`dust ${hard ? "big" : ""}`} aria-hidden />}
        {particles.map((p) => (
          <span key={p.id} className="particle" style={{ left: SPRITE / 2 + p.x }} aria-hidden dangerouslySetInnerHTML={{ __html: iconSvg(p.emoji, 24) }} />
        ))}
        {skin?.manifest.scarf && info?.necks && (
          <Scarf
            color={skin.manifest.scarf.color}
            edge={skin.manifest.scarf.edge}
            neck={neckAt}
            size={SPRITE}
            face={peekFace === -1 ? -1 : 1}
            anim={shownAnim}
            still={reduceMotion || asleep || !!phys.wall /* on a wall: it hangs still (saves redraws) */}
          />
        )}
        <div
          ref={spriteRef}
          className={`sprite ${state?.busy ? "busy" : ""}`}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onDoubleClick={onDoubleClick}
          onDragLeave={onDragLeave}
          onContextMenu={(e) => {
            e.preventDefault();
            wake();
            api.contextMenu();
          }}
          aria-label="Desktop pet"
          style={
            skin && info
              ? {
                  width: SPRITE,
                  height: SPRITE,
                  backgroundImage: `url(${skin.sheet})`,
                  backgroundSize: `${cols * SPRITE}px auto`,
                  backgroundPosition: spritePos(f),
                  transform: `scaleX(${peekFace})`,
                  opacity: state?.paused ? 0.6 : 1,
                }
              : { width: SPRITE, height: SPRITE }
          }
        />
        {assist.state !== "idle" && (
          <div className={`assist-badge ${assist.state} ${reduceMotion ? "still" : ""}`} role="status" aria-label={ASSIST_LABEL[assist.state] ?? assist.state} title={assist.detail ? `${ASSIST_LABEL[assist.state]}: ${assist.detail}` : ASSIST_LABEL[assist.state]}>
            {ASSIST_ICON[assist.state] ?? "•"}
          </div>
        )}
        {state && state.shelf > 0 && (
          <button ref={badgeRef} className="shelf-badge" onClick={toggleShelf} title="Your shelf">
            <Icon name="shelf" size={16} /> {state.shelf}
          </button>
        )}
      </div>
    </div>
  );
}
