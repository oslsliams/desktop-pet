// Moves the pet around the real desktop: gravity, standing
// on window tops, riding windows, being picked up and thrown, wandering,
// and running routes across windows like a parkour course.
import fs from "node:fs";
import path from "node:path";
import { ChildProcess, spawn } from "node:child_process";
import { app, BrowserWindow, screen } from "electron";
import { Body, buildSurfaces, newBody, Rect, solveJump, step, Surface, throwVelocity } from "./physics";

export type Mode = "idle" | "away";
export interface PlayHost {
  pet: () => BrowserWindow | null;
  petSize: () => { w: number; h: number; footFromTop: number };
  send: (channel: string, payload?: unknown) => void;
  canWander: () => boolean;
  walkSpeed: () => number;
  onBigLanding: (impact: number) => void;
  savePosition: (x: number, y: number) => void;
  /** Moments worth a line of dialogue ("thrown", "ride", "dangle", …). */
  onEvent: (event: string, data?: Record<string, number>) => void;
  isLateNight: () => boolean;
  /** Battery saver: calmer behaviour and a slower loop while standing around. */
  saver: () => boolean;
  /** Pet size setting (1 = 128 px sprite), for reach and grip distances. */
  scale: () => number;
}

/**
 * How often the loop runs. Moving needs a smooth 60 fps, but standing still doesn't:
 * most of the time he's sitting or idling, so the loop slows right down then.
 * (Each timer firing wakes the CPU, which is what costs battery.)
 */
export const TICK = { smooth: 16, walking: 33, still: 250, stillSaver: 500, asleep: 1000, paused: 2000 } as const;

/** Idle behaviours (each maps to an animation of the same name). */
type ActKind = "sit" | "dangle" | "climb" | "wave" | "yawn" | "dance" | "look" | "surprised"
  | "route" | "ledge" | "land" | "roll" | "perch";
interface Act {
  kind: ActKind;
  until: number;
  side?: "left" | "right";
  climbY?: number;
  topY?: number;
  phase?: "walk" | "up" | "hang" | "run" | "crouch" | "air" | "mantle";
  edgeX?: number;
  /** Runner: the window he's going for, where he takes off and the exact point he aims at. */
  surf?: number;
  takeoffX?: number;
  aim?: { x: number; y: number };
  clearance?: number;
  /** Climbing: x of the wall, and the window it belongs to (none = screen edge). */
  wallX?: number;
  win?: number;
}
/** Short reactions that end on their own even when he can't wander. */
const TIMED: ActKind[] = ["land", "roll", "look", "wave", "surprised"];


export class PlayController {
  private body: Body;
  private windows: (Rect & { id: number })[] = [];
  private helper: ChildProcess | null = null;
  private timer: NodeJS.Timeout | null = null;
  /** Screen locked / Mac asleep: do nothing at all. */
  paused = false;
  private helperStopped = false;
  private substeps = 1;
  private displayCache: Rect[] | null = null;
  private surfaceCache: { windows: unknown; areas: Rect[]; surfaces: Surface[] } | null = null;
  mode: Mode = "idle";
  private facing: 1 | -1 = 1;
  private lastSent = "";
  private grab: { dx: number; dy: number; samples: { x: number; y: number; t: number }[] } | null = null;
  private wander = { dir: 0, until: 0, next: Date.now() + 4000 };
  private lastSave = 0;
  asleep = false;
  private act: Act | null = null;
  private lastWave = 0;
  private lastFace = 0;
  private lastOnX1: number | null = null;
  private lastOnY: number | null = null;

  constructor(private host: PlayHost) {
    const area = screen.getPrimaryDisplay().workArea;
    this.body = newBody(area.x + area.width - 200, area.y + area.height);
    this.body.stick = true;
  }

  // ------------------------------------------------------------ lifecycle

  start(startX?: number, startY?: number) {
    if (startX !== undefined && startY !== undefined) {
      const { w, footFromTop } = this.host.petSize();
      this.body.x = startX + w / 2;
      this.body.y = startY + footFromTop;
    }
    this.startHelper();
    const forget = () => (this.displayCache = null);
    screen.on("display-added", forget);
    screen.on("display-removed", forget);
    screen.on("display-metrics-changed", forget);
    this.schedule(0);
  }

  private schedule(ms: number) {
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = null;
      try {
        this.tick();
      } finally {
        this.schedule(this.nextDelay());
      }
    }, ms);
  }

  /** Something just happened (grabbed, a game started…): run the next frame now, not in 150 ms. */
  kick() {
    this.schedule(0);
  }

  private nextDelay(): number {
    const pet = this.host.pet();
    const sleepy = this.paused || this.asleep || !pet || pet.isDestroyed() || !pet.isVisible();
    this.setHelperRunning(!sleepy);
    if (this.paused || !pet || pet.isDestroyed() || !pet.isVisible() || this.mode === "away") return TICK.paused;
    const b = this.body;
    this.substeps = 1;
    // Held, flying or climbing: full 60 fps so it stays smooth.
    const k = this.act?.kind;
    if (this.grab || b.state !== "ground" || k === "climb" || k === "ledge" || k === "roll" || k === "land" || (k === "route" && this.act!.phase !== "run")) return TICK.smooth;
    const walking = this.moving || this.wander.dir !== 0 || this.mode !== "idle" || k === "route"
      || ((k === "dangle" || k === "perch") && this.act!.edgeX !== undefined && Math.abs(b.x - this.act!.edgeX) > 2);
    if (walking) {
      this.substeps = 2;
      return TICK.walking;
    }
    if (this.asleep) return TICK.asleep;
    return this.host.saver() ? TICK.stillSaver : TICK.still;
  }

  /** The window-list helper isn't needed while he sleeps; freeze it instead of letting it poll. */
  private setHelperRunning(run: boolean) {
    if (!this.helper || this.helper.exitCode !== null || run === !this.helperStopped) return;
    try {
      this.helper.kill(run ? "SIGCONT" : "SIGSTOP");
      this.helperStopped = !run;
    } catch {
      /* already gone */
    }
  }

  stop() {
    if (this.timer) clearTimeout(this.timer);
    this.setHelperRunning(true);
    this.helper?.kill();
  }

  /** Window positions on macOS come from a tiny bundled helper; elsewhere we only use screen floors. */
  private startHelper() {
    if (process.platform !== "darwin") return;
    const bin = app.isPackaged ? path.join(process.resourcesPath, "native", "windows-helper") : path.join(app.getAppPath(), "native", "bin", "windows-helper");
    if (!fs.existsSync(bin)) return;
    try {
      this.helper = spawn(bin, [String(process.pid)], { stdio: ["ignore", "pipe", "ignore"] });
      let buf = "";
      this.helper.stdout?.on("data", (d: Buffer) => {
        buf += d.toString();
        const lines = buf.split("\n");
        buf = lines.pop() ?? "";
        const last = lines.filter(Boolean).pop();
        if (last) {
          try {
            this.windows = JSON.parse(last);
          } catch {
            /* partial line */
          }
        }
      });
      this.helper.on("exit", () => (this.helper = null));
    } catch {
      this.helper = null;
    }
  }

  /** Rebuilt only when the window list or the displays change, not every frame. */
  private surfaces(): Surface[] {
    const areas = this.areas();
    const c = this.surfaceCache;
    if (c && c.windows === this.windows && c.areas === areas) return c.surfaces;
    const surfaces = buildSurfaces(areas, this.windows);
    this.surfaceCache = { windows: this.windows, areas, surfaces };
    return surfaces;
  }
  private areas(): Rect[] {
    return (this.displayCache ??= screen.getAllDisplays().map((d) => ({ x: d.workArea.x, y: d.workArea.y, w: d.workArea.width, h: d.workArea.height })));
  }

  // ------------------------------------------------------------ the loop

  private tick() {
    const pet = this.host.pet();
    if (this.paused || !pet || pet.isDestroyed() || this.mode === "away") return;
    if (!pet.isVisible()) return;
    const surfaces = this.surfaces();
    const areas = this.areas();
    const cursor = screen.getCursorScreenPoint();
    const b = this.body;
    const now = Date.now();

    if (this.grab) {
      const { w, footFromTop } = this.host.petSize();
      b.x = cursor.x - this.grab.dx + w / 2;
      b.y = cursor.y - this.grab.dy + footFromTop;
      this.grab.samples.push({ x: cursor.x, y: cursor.y, t: now });
      if (this.grab.samples.length > 12) this.grab.samples.shift();
    } else if (this.act?.kind === "climb" && this.act.phase !== "walk") {
      this.climbTick(now);
    } else if (this.act?.kind === "ledge") {
      this.ledgeTick(surfaces, now);
    } else {
      // Walking runs at 30 fps with two physics steps per window move: same speed, half the work.
      for (let sub = 0; sub < this.substeps; sub++) {
        const prevOn = b.state === "ground" ? b.on : null;
        this.think(surfaces, cursor, now);
        const ev = step(b, surfaces, areas);
        if (ev.landed !== undefined) {
          this.host.send("pet:land", { impact: ev.landed });
          const planned = this.act?.kind === "route" && this.act.phase === "air";
          const onTarget = planned && b.on === this.act!.surf;
          if (ev.landed > 15) {
            // Big drop: roll out of it and carry the speed.
            this.act = { kind: "roll", until: now + 520 };
            b.vx = this.facing * 6;
            this.host.onBigLanding(ev.landed);
          } else {
            this.act = ev.landed > 3 ? { kind: "land", until: now + 220 } : null;
            if (onTarget) this.host.onEvent("stick");
            else if (!planned && b.state === "ground" && (b.on ?? -1) >= 0 && ev.landed > 6) this.host.onEvent("landed-window");
          }
        }
        if (b.state === "air" && this.tryLedge(surfaces, now)) break;
        if (ev.walkedOff) {
          // Our window vanished/moved away (vs. stepping off its edge ourselves).
          const stillThere = prevOn !== null && surfaces.some((x) => x.id === prevOn);
          this.host.onEvent(prevOn !== null && prevOn >= 0 && !stillThere ? "floor-gone" : "walked-off");
          this.act = null;
        }
        if (ev.bounced === "wall") this.facing = (b.vx > 0 ? 1 : -1) as 1 | -1;
        // Riding a window that's being dragged around.
        if (b.state === "ground" && (b.on ?? -1) >= 0) {
          const sNow = surfaces.find((x) => x.id === b.on);
          if (sNow && this.lastOnX1 !== null && this.lastOnY !== null && (Math.abs(sNow.x1 - this.lastOnX1) > 3 || Math.abs(sNow.y - this.lastOnY) > 3)) this.host.onEvent("ride");
          this.lastOnX1 = sNow?.x1 ?? null;
          this.lastOnY = sNow?.y ?? null;
        } else {
          this.lastOnX1 = this.lastOnY = null;
        }
      }
    }

    if (this.act && TIMED.includes(this.act.kind) && now > this.act.until) this.act = null;
    void areas;
    if (!(this.act?.kind === "climb" && this.act.phase !== "walk")) this.place(pet);

    const climbing = this.act?.kind === "climb" && this.act.phase !== "walk";
    const act = this.act;
    const anim = this.grab
      ? "held"
      : climbing
        ? "climb"
        : act?.kind === "ledge"
          ? act.phase === "mantle" ? "mantle" : "ledge"
          : b.state === "air"
            ? act?.kind === "route" ? "jump" : act?.kind === "roll" ? "roll" : "fall"
            : act?.kind === "route" && act.phase === "crouch"
              ? "crouch"
              : this.moving
                ? this.running ? "run" : "walk"
                : act && act.kind !== "route"
                  ? act.kind
                  : null;
    const msg = JSON.stringify({ anim, facing: this.facing, mode: this.mode, wall: climbing ? this.act!.side : null });
    if (msg !== this.lastSent) {
      this.lastSent = msg;
      this.host.send("pet:phys", JSON.parse(msg));
    }
    if (b.state === "ground" && now - this.lastSave > 5000) {
      this.lastSave = now;
      const [x, y] = pet.getPosition();
      this.host.savePosition(x, y);
    }
  }

  private moving = false;
  /** Sprinting (route run-up) rather than strolling. */
  private running = false;

  /** Decide where to walk this frame. */
  private think(surfaces: Surface[], cursor: { x: number; y: number }, now: number) {
    const b = this.body;
    this.moving = false;
    this.running = false;
    if (b.state !== "ground") return;
    const surface = surfaces.find((s) => s.id === b.on);
    let target: number | null = null;
    let speed = this.host.walkSpeed();

    if (this.mode === "idle" && this.host.canWander() && !this.asleep) {
      target = this.idleBrain(surface, cursor, now);
    }

    if (this.running) speed = Math.max(5, speed * 2.3);
    if (target !== null && Math.abs(target - b.x) > 2) {
      const dir = Math.sign(target - b.x) as 1 | -1;
      b.x += dir * Math.min(speed, Math.abs(target - b.x));
      this.facing = dir;
      this.moving = true;
    }
  }

  /** Pick and run idle behaviours. Returns an x to walk towards, or null to stand still. */
  private idleBrain(surface: Surface | undefined, cursor: { x: number; y: number }, now: number): number | null {
    const b = this.body;
    const { h, footFromTop } = this.host.petSize();
    const centre = { x: b.x, y: b.y - 60 };
    const cursorDist = Math.hypot(cursor.x - centre.x, cursor.y - centre.y);

    // Cursor comes close: a look and a nod, not a big wave (not too often).
    if (cursorDist < 170 && now - this.lastWave > 90_000 && (!this.act || ["sit", "look", "perch"].includes(this.act.kind))) {
      this.lastWave = now;
      this.facing = cursor.x >= b.x ? 1 : -1;
      this.act = { kind: "look", until: now + 1600 };
      this.host.onEvent("wave");
      return null;
    }
    // Keep an eye on the cursor when it's nearby.
    if (!this.act && this.wander.dir === 0 && cursorDist < 420 && now - this.lastFace > 900 && Math.abs(cursor.x - b.x) > 30) {
      this.lastFace = now;
      this.facing = cursor.x >= b.x ? 1 : -1;
    }

    if (this.act) {
      const act = this.act;
      if (act.kind === "route") return this.routeTick(act, now);
      if ((act.kind === "dangle" || act.kind === "perch") && act.edgeX !== undefined && Math.abs(b.x - act.edgeX) > 2) {
        // Still walking to the edge.
        return act.edgeX;
      }
      if (act.kind === "climb" && act.phase === "walk") {
        // Sprint to the foot of the wall, then go straight up it.
        const standX = act.side === "left" ? act.wallX! + 22 : act.wallX! - 22;
        if (Math.abs(b.x - standX) > 3) {
          this.running = true;
          return standX;
        }
        act.phase = "up";
        act.climbY = b.y - 64 + 14; // sprite centre
        this.host.onEvent("climb");
        void h;
        void footFromTop;
        return null;
      }
      if (now > act.until) this.act = null;
      return null;
    }

    if (this.wander.dir !== 0) {
      if (now > this.wander.until) this.wander.dir = 0;
      else {
        const nextX = b.x + this.wander.dir * this.host.walkSpeed();
        // At a window's edge: usually turn around, sometimes hop off for fun.
        if (surface && surface.id >= 0 && (nextX < surface.x1 + 10 || nextX > surface.x2 - 10) && Math.random() < 0.985) this.wander.dir = -this.wander.dir as 1 | -1;
        return b.x + this.wander.dir * 100;
      }
    }

    if (now < this.wander.next) return null;
    this.wander.next = now + (this.host.saver() ? 7000 + Math.random() * 11000 : 3500 + Math.random() * 6500);
    const area = screen.getDisplayNearestPoint({ x: Math.round(b.x), y: Math.round(b.y) }).workArea;
    const nearWall: "left" | "right" | null = b.x - area.x < 280 ? "left" : area.x + area.width - b.x < 280 ? "right" : null;
    const onWindow = !!surface && surface.id >= 0 && surface.x2 - surface.x1 > 160;
    const late = this.host.isLateNight();
    const calm = this.host.saver(); // battery saver: more sitting, less running about
    // He's a runner: most of the time he's running lines across your windows.
    const highest = onWindow && this.isHighest(surface!);
    const options: [string, number][] = [
      ["route", calm ? 12 : 36], ["walk", calm ? 8 : 10], ["sit", calm ? 24 : 6], ["look", 10], ["yawn", late ? 10 : calm ? 4 : 1],
      ["perch", highest ? 18 : onWindow ? 4 : 0], ["dangle", onWindow ? 8 : 0], ["climb", calm ? 2 : nearWall ? 9 : 6],
    ];
    const total = options.reduce((n, [, w]) => n + w, 0);
    let r = Math.random() * total;
    const forced = process.argv.includes("--debug-climb") ? "climb" : process.argv.includes("--debug-route") ? "route" : null;
    const choice = forced ?? options.find(([, w]) => (r -= w) < 0)?.[0] ?? "walk";
    switch (choice) {
      case "route": {
        const plan = surface ? this.planRoute(this.surfaces(), surface) : null;
        // No window tops to jump between (big windows up against the menu bar): run up a window's side instead.
        const wall = plan || !surface ? null : this.findWall(surface);
        if (plan) {
          this.act = plan;
          this.wander.next = now + 1200 + Math.random() * 2500; // keep the flow going between lines
          this.host.onEvent("route");
        } else if (wall) {
          this.act = wall;
        } else {
          this.wander.dir = Math.random() < 0.5 ? -1 : 1;
          this.wander.until = now + 1200 + Math.random() * 2000;
        }
        break;
      }
      case "perch": {
        const goRight = Math.abs(surface!.x2 - b.x) < Math.abs(b.x - surface!.x1);
        this.act = { kind: "perch", until: now + 9000 + Math.random() * 12_000, edgeX: goRight ? surface!.x2 - 14 : surface!.x1 + 14 };
        this.facing = goRight ? -1 : 1; // crouched on the edge, looking back over the screen
        this.host.onEvent("perch");
        break;
      }
      case "walk":
        this.wander.dir = Math.random() < 0.5 ? -1 : 1;
        this.wander.until = now + 1200 + Math.random() * 2800;
        break;
      case "dangle": {
        const goRight = Math.abs(surface!.x2 - b.x) < Math.abs(b.x - surface!.x1);
        this.facing = goRight ? 1 : -1;
        this.act = { kind: "dangle", until: now + 10_000 + Math.random() * 15_000, edgeX: goRight ? surface!.x2 - 16 : surface!.x1 + 16 };
        this.host.onEvent("dangle");
        break;
      }
      case "climb": {
        const wall = surface ? this.findWall(surface) : null;
        if (wall) this.act = wall;
        break;
      }
      default:
        this.startAct(choice as ActKind, choice === "sit" ? 6000 + Math.random() * 9000 : choice === "look" ? 2600 : choice === "yawn" ? 1800 : 3200);
    }
    return null;
  }

  // ------------------------------------------------------------ runner

  /** How far above his feet his hands reach when hanging (matches the "grip" frame). */
  private reach() {
    return 102 * this.host.scale();
  }

  private isHighest(s: Surface) {
    return this.surfaces().every((o) => o.id < 0 || o.id === s.id || o.y >= s.y - 4 || o.x2 < s.x1 - 600 || o.x1 > s.x2 + 600);
  }

  /** Pick another window (or the floor) he can reach, and how to get there. */
  private planRoute(surfaces: Surface[], cur: Surface): Act | null {
    const b = this.body;
    const candidates = surfaces
      .filter((s) => s.id !== cur.id && s.x2 - s.x1 > 90 && Math.abs(s.y - cur.y) < 700)
      // Prefer going up and staying nearby; a little randomness keeps routes varied.
      .map((s) => ({ s, score: (cur.y - s.y) * 0.6 - Math.abs((s.x1 + s.x2) / 2 - b.x) * 0.3 + Math.random() * 260 }))
      .sort((p, q) => q.score - p.score);
    for (const { s } of candidates.slice(0, 6)) {
      const centre = (s.x1 + s.x2) / 2;
      const dir: 1 | -1 = centre >= b.x ? 1 : -1;
      const inset = Math.min(70, (s.x2 - s.x1) / 2);
      // Higher windows: sometimes come up just short and catch the ledge (the cool way up).
      const ledge = s.id >= 0 && s.y < cur.y - 60 && Math.random() < 0.4;
      const aim = ledge
        ? { x: dir > 0 ? s.x1 - 10 : s.x2 + 10, y: s.y + this.reach() }
        : { x: dir > 0 ? s.x1 + inset : s.x2 - inset, y: s.y };
      let takeoffX = aim.x - dir * (130 + Math.random() * 90);
      // Never take off from right under the target (he'd jump up through it).
      if (s.y < cur.y && takeoffX > s.x1 - 30 && takeoffX < s.x2 + 30) takeoffX = dir > 0 ? s.x1 - 60 : s.x2 + 60;
      takeoffX = Math.min(cur.x2 - 14, Math.max(cur.x1 + 14, takeoffX));
      if (Math.abs(aim.x - takeoffX) < 20) continue;
      const clearance = 30 + Math.random() * 40;
      if (!solveJump({ x: takeoffX, y: cur.y }, aim, clearance)) continue;
      return { kind: "route", until: Date.now() + 12_000, phase: "run", surf: s.id, takeoffX, aim, clearance };
    }
    return null;
  }

  /** Run-up, crouch, launch. The flight itself is plain physics. */
  private routeTick(act: Act, now: number): number | null {
    const b = this.body;
    if (now > act.until) {
      this.act = null;
      return null;
    }
    if (act.phase === "run") {
      if (Math.abs(b.x - act.takeoffX!) > 3) {
        this.running = true;
        return act.takeoffX!;
      }
      act.phase = "crouch";
      act.until = now + 170; // anticipation
      this.facing = act.aim!.x >= b.x ? 1 : -1;
      return null;
    }
    if (act.phase === "crouch") {
      if (now < act.until - 0) return null;
      const plan = solveJump({ x: b.x, y: b.y }, act.aim!, act.clearance);
      if (!plan) {
        this.act = null;
        return null;
      }
      b.state = "air";
      b.on = null;
      b.vx = plan.vx;
      b.vy = plan.vy;
      act.phase = "air";
      act.until = now + 6000;
      this.facing = plan.vx >= 0 ? 1 : -1;
      this.host.onEvent("jump");
    }
    return null;
  }

  /** In the air near a window's top corner with his hands at edge height: grab it. */
  private tryLedge(surfaces: Surface[], now: number): boolean {
    const b = this.body;
    if (b.vy < -1 || Math.abs(b.vx) > 14 || this.grab) return false;
    const reach = this.reach();
    for (const s of surfaces) {
      if (s.id < 0 || Math.abs(b.y - (s.y + reach)) > 22) continue;
      const left = b.x >= s.x1 - 34 && b.x <= s.x1 + 6;
      const right = b.x <= s.x2 + 34 && b.x >= s.x2 - 6;
      if (!left && !right) continue;
      const side = left ? "left" : "right";
      this.act = { kind: "ledge", until: now + 600 + Math.random() * 700, surf: s.id, side, phase: "hang" };
      b.state = "frozen";
      b.vx = b.vy = 0;
      this.facing = left ? 1 : -1;
      this.ledgeTick(surfaces, now);
      this.host.onEvent("ledge");
      return true;
    }
    return false;
  }

  /** Hanging on (following the window if it moves), then pulling up onto it. */
  private ledgeTick(surfaces: Surface[], now: number) {
    const b = this.body;
    const act = this.act!;
    const s = surfaces.find((x) => x.id === act.surf);
    if (!s) {
      // The window went away under his hands.
      this.act = null;
      b.state = "air";
      return;
    }
    const k = this.host.scale();
    b.x = act.side === "left" ? s.x1 - 6 * k : s.x2 + 6 * k;
    b.y = s.y + this.reach();
    if (act.phase === "hang" && now > act.until) {
      act.phase = "mantle";
      act.until = now + 340;
    } else if (act.phase === "mantle" && now > act.until) {
      b.x = act.side === "left" ? s.x1 + 22 * k : s.x2 - 22 * k;
      b.y = s.y;
      b.state = "ground";
      b.on = s.id;
      b.onX1 = s.x1;
      b.vx = b.vy = 0;
      this.act = { kind: "land", until: now + 200 };
      this.host.onEvent("mantle");
    }
  }

  private startAct(kind: ActKind, ms: number) {
    this.act = { kind, until: Date.now() + ms };
    this.wander.dir = 0;
    this.host.onEvent(kind);
  }

  /** Climbing the side of the screen: up, a short hang at the top, then let go. */
  /**
   * A wall he can run up from where he stands: the side of a tall window that comes down
   * to his level, or the edge of the screen. Returns a climb act, or null.
   */
  private findWall(cur: Surface): Act | null {
    const b = this.body;
    const area = screen.getDisplayNearestPoint({ x: Math.round(b.x), y: Math.round(b.y) }).workArea;
    const walls: { x: number; side: "left" | "right"; win?: number; top: number }[] = [
      { x: area.x, side: "left", top: area.y + 120 + Math.random() * Math.max(60, area.height * 0.4) },
      { x: area.x + area.width, side: "right", top: area.y + 120 + Math.random() * Math.max(60, area.height * 0.4) },
    ];
    for (const w of this.windows) {
      if (w.y + w.h < cur.y - 30 || w.y > cur.y - 220) continue; // must reach down to him and be tall enough
      // Left side of the window: the wall is on his right. Right side: on his left.
      if (w.x > area.x + 60) walls.push({ x: w.x, side: "right", win: w.id, top: w.y });
      if (w.x + w.w < area.x + area.width - 60) walls.push({ x: w.x + w.w, side: "left", win: w.id, top: w.y });
    }
    const options = walls
      .map((wl) => ({ wl, stand: wl.side === "left" ? wl.x + 22 : wl.x - 22 }))
      .filter(({ stand }) => stand > cur.x1 + 4 && stand < cur.x2 - 4 && stand > area.x + 10 && stand < area.x + area.width - 10)
      .sort((p, q) => Math.abs(p.stand - b.x) - Math.abs(q.stand - b.x))
      .slice(0, 3);
    if (!options.length) return null;
    const { wl } = options[Math.floor(Math.random() * options.length)];
    const k = this.host.scale();
    // Window walls: climb to the top corner. Screen edges: a random height.
    const topY = wl.win !== undefined ? Math.max(wl.top + this.reach() - 50 * k, area.y + 110) : wl.top;
    return { kind: "climb", until: Date.now() + 60_000, side: wl.side, phase: "walk", wallX: wl.x, win: wl.win, topY };
  }

  /** Climbing a wall: up, a beat at the top, then pull up onto the window or wall-jump off with a flip. */
  private climbTick(now: number) {
    const pet = this.host.pet();
    const act = this.act!;
    if (!pet || act.climbY === undefined || act.topY === undefined || act.wallX === undefined) return;
    const k = this.host.scale();
    const away: 1 | -1 = act.side === "left" ? 1 : -1;
    if (act.phase === "up") {
      act.climbY -= 2.6;
      if (act.climbY <= act.topY) {
        // Top corner of a window he can stand on: grab the edge and pull up.
        const s = act.win !== undefined ? this.surfaces().find((x) => x.id === act.win) : undefined;
        if (s) {
          this.act = { kind: "ledge", until: now + 250, surf: s.id, side: act.side === "right" ? "left" : "right", phase: "hang" };
          this.facing = act.side === "right" ? 1 : -1;
          this.body.state = "frozen";
          this.ledgeTick(this.surfaces(), now);
          return;
        }
        act.phase = "hang";
        act.until = now + 900 + Math.random() * 1600;
        this.host.onEvent("climb-top");
      }
    } else if (act.phase === "hang" && now > act.until) {
      // Wall-jump: kick off away from the wall and flip.
      this.teleport(act.wallX + away * 60 * k, act.climbY + 50 * k, away * 7);
      this.body.vy = -9;
      this.facing = away;
      this.act = { kind: "roll", until: now + 520 };
      this.host.onEvent("walljump");
      return;
    }
    // Place the window so his (rotated) feet are against the wall.
    const { w, h } = this.host.petSize();
    const spriteCentreX = act.wallX + away * 54 * k;
    const x = Math.round(spriteCentreX - w / 2);
    const y = Math.round(act.climbY - (h - 6 - 64));
    if (!this.moveWindow(pet, x, y, "climb")) {
      this.act = null;
      this.teleport(spriteCentreX, act.climbY);
      return;
    }
    this.body.x = spriteCentreX;
    this.body.state = "frozen";
  }

  private place(pet: BrowserWindow) {
    const { w, footFromTop } = this.host.petSize();
    if (!Number.isFinite(this.body.x) || !Number.isFinite(this.body.y)) {
      // Never hand the window manager a bad number: log it and drop him back onto the screen.
      console.error("play: bad body state", JSON.stringify(this.body), { w, footFromTop });
      const a = screen.getPrimaryDisplay().workArea;
      Object.assign(this.body, newBody(a.x + a.width / 2, a.y + 100), { stick: true });
    }
    const x = Math.round(this.body.x - w / 2);
    const y = Math.round(this.body.y - footFromTop);
    if (!this.moveWindow(pet, x, y, "place")) {
      const a = screen.getPrimaryDisplay().workArea;
      Object.assign(this.body, newBody(a.x + a.width / 2, a.y + 100), { stick: true });
      this.act = null;
    }
  }

  /** The only way the pet window moves: checks the numbers first so a bad frame can't throw. */
  private moveWindow(pet: BrowserWindow, x: number, y: number, why: string): boolean {
    const ok = (n: number) => Number.isInteger(n) && Math.abs(n) < 100_000;
    if (!ok(x) || !ok(y)) {
      console.error(`play: refused window move (${why})`, x, y, JSON.stringify(this.body), JSON.stringify(this.act));
      return false;
    }
    // `| 0` also turns -0 (from Math.round(-0.3) at the left screen edge) into 0: Electron rejects -0.
    x |= 0;
    y |= 0;
    const [cx, cy] = pet.getPosition();
    if (cx !== x || cy !== y) pet.setPosition(x, y);
    return true;
  }

  // ------------------------------------------------------------ grabbing & throwing

  grabPet() {
    this.kick();
    const pet = this.host.pet();
    if (!pet) return;
    const c = screen.getCursorScreenPoint();
    const [x, y] = pet.getPosition();
    this.grab = { dx: c.x - x, dy: c.y - y, samples: [{ x: c.x, y: c.y, t: Date.now() }] };
    this.body.state = "held";
    this.wander.dir = 0;
    this.act = null;
    this.host.onEvent("grabbed");
  }

  releasePet() {
    this.kick();
    if (!this.grab) return;
    const v = throwVelocity(this.grab.samples, Date.now());
    this.grab = null;
    this.body.state = "air";
    this.body.on = null;
    this.body.vx = v.vx;
    this.body.vy = v.vy;
    if (Math.abs(v.vx) > 1) this.facing = (v.vx > 0 ? 1 : -1) as 1 | -1;
    if (Math.hypot(v.vx, v.vy) > 10) this.host.onEvent("thrown");
  }

  /** Put him somewhere specific (reset position, coming back from a trip). */
  teleport(x: number, y: number, vx = 0) {
    this.kick();
    this.body.x = x;
    this.body.y = y;
    this.body.vx = vx;
    this.body.vy = 0;
    this.body.state = "air";
    this.body.on = null;
  }

  /** A quick reaction pose (e.g. surprised when a file lands in Downloads). */
  react(kind: ActKind, ms = 1600) {
    this.kick();
    if (this.mode !== "idle" || this.body.state !== "ground" || this.grab) return;
    this.act = { kind, until: Date.now() + ms };
  }

  /** How many app windows are on screen (for chatter like "so many windows!"). */
  windowCount() {
    return this.windows.length;
  }

  /** Where his feet are (for walking off screen to go exploring). */
  feet() {
    return { x: this.body.x, y: this.body.y };
  }

  setMode(mode: Mode) {
    this.kick();
    this.act = null;
    this.mode = mode;
    this.wander.dir = 0;
    if (mode === "idle" && this.body.state === "frozen") this.body.state = "air";
  }
}
