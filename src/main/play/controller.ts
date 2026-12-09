// Moves the pet around the real desktop: gravity, standing
// on window tops, riding windows, being picked up and thrown, wandering,
// and running routes across windows like a parkour course.
import fs from "node:fs";
import { usableArea } from "./area";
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
  onEvent: (event: string, data?: Record<string, number | string>) => void;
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
export const TICK = { smooth: 16, walking: 33, climb: 50, still: 400, stillSaver: 500, asleep: 1000, paused: 2000 } as const;

/** Idle behaviours (each maps to an animation of the same name). */
type ActKind = "sit" | "dangle" | "climb" | "wave" | "yawn" | "dance" | "look" | "surprised" | "stretch" | "sneeze" | "dizzy"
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
const TIMED: ActKind[] = ["land", "roll", "look", "wave", "surprised", "stretch", "sneeze", "dizzy", "dance"];


export class PlayController {
  private body: Body;
  private windows: (Rect & { id: number; app?: string })[] = [];
  /** Sent somewhere by you (point and direct): the surfaces still to reach, then the spot. */
  private directed: { hops: number[]; finalX: number; finalSurf: number; then?: Act; until: number; retries: number; quiet: boolean } | null = null;
  /** Follow-me: chase your cursor across windows for a while. */
  private follow: { until: number; lastPlan: number; lastCursor: { x: number; y: number }; stillSince: number } | null = null;
  private helper: ChildProcess | null = null;
  private timer: NodeJS.Timeout | null = null;
  /** Screen locked / Mac asleep: do nothing at all. */
  paused = false;
  private helperStopped = false;
  private substeps = 1;
  private cursor = { x: 0, y: 0 };
  private cursorAt = 0;
  /** Where we last put the pet window, so we don't have to ask the window server every frame. */
  private winPos: { x: number; y: number; at: number } | null = null;
  private displayCache: Rect[] | null = null;
  private displayAt = 0;
  private surfaceCache: { windows: unknown; areas: Rect[]; surfaces: Surface[] } | null = null;
  mode: Mode = "idle";
  private facing: 1 | -1 = 1;
  private lastSent = "";
  private grab: { dx: number; dy: number; samples: { x: number; y: number; t: number }[]; shakes?: number; dir?: number } | null = null;
  private wander = { dir: 0, until: 0, next: Date.now() + 4000 };
  private lastSave = 0;
  asleep = false;
  private act: Act | null = null;
  private lastWave = 0;
  private lastFace = 0;
  private lastOnX1: number | null = null;
  private lastOnY: number | null = null;

  constructor(private host: PlayHost) {
    const area = usableArea(screen.getPrimaryDisplay());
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
    const k = this.act?.kind;
    // Being held follows your hand: full 60 fps.
    if (this.grab) return TICK.smooth;
    // Climbing is slow and steady: 30 fps (climbTick moves twice as far per frame).
    if (k === "climb" && this.act!.phase !== "walk") return TICK.climb;
    // Jumps, falls, rolls and landings: 30 fps with two physics steps per frame, so the arcs
    // (and the jump solver's exact landings) are the same as at 60 fps, for half the window moves.
    if (b.state !== "ground" || k === "ledge" || k === "roll" || k === "land" || (k === "route" && this.act!.phase !== "run")) {
      this.substeps = 2;
      return TICK.walking;
    }
    const walking = this.moving || this.wander.dir !== 0 || this.mode !== "idle" || k === "route" || !!this.directed || !!this.follow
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
    // Windows: the taskbar can show up after we start (launch at login) without a display event,
    // so look again every 15 s there. Elsewhere display events are enough.
    if (process.platform === "win32" && Date.now() - this.displayAt > 15_000) this.displayCache = null;
    if (!this.displayCache) this.displayAt = Date.now();
    return (this.displayCache ??= screen.getAllDisplays().map((d) => {
      const a = usableArea(d);
      return { x: a.x, y: a.y, w: a.width, h: a.height };
    }));
  }

  // ------------------------------------------------------------ the loop

  private tick() {
    const pet = this.host.pet();
    if (this.paused || !pet || pet.isDestroyed() || this.mode === "away") return;
    if (!pet.isVisible()) return;
    const surfaces = this.surfaces();
    const areas = this.areas();
    const b = this.body;
    const now = Date.now();
    // Asking macOS for the cursor costs a round trip: every frame only while held or following.
    if (this.grab || this.follow || now - this.cursorAt > 200) {
      this.cursor = screen.getCursorScreenPoint();
      this.cursorAt = now;
    }
    const cursor = this.cursor;

    if (this.grab) {
      const { w, footFromTop } = this.host.petSize();
      b.x = cursor.x - this.grab.dx + w / 2;
      b.y = cursor.y - this.grab.dy + footFromTop;
      const last = this.grab.samples[this.grab.samples.length - 1];
      const dx = cursor.x - last.x;
      // Shaking him side to side: count sharp changes of direction.
      if (Math.abs(dx) > 18) {
        const dir = dx > 0 ? 1 : -1;
        if (this.grab.dir && dir !== this.grab.dir) this.grab.shakes = (this.grab.shakes ?? 0) + 1;
        this.grab.dir = dir;
      }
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
          if (planned && !this.directed) this.restAfterStunt(now);
          const onTarget = planned && b.on === this.act!.surf;
          if (ev.landed > 15) {
            // Big drop: roll out of it and carry the speed.
            this.act = { kind: "roll", until: now + 520 };
            b.vx = this.facing * 6;
            this.host.onBigLanding(ev.landed);
          } else {
            this.act = ev.landed > 3 ? { kind: "land", until: now + 220 } : null;
            if (onTarget) this.host.onEvent("stick", { app: this.appOf(b.on) });
            else if (!planned && b.state === "ground" && (b.on ?? -1) >= 0 && ev.landed > 6) this.host.onEvent("landed-window", { app: this.appOf(b.on) });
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
    // Shaken or flung hard: dizzy once he's back on his feet.
    if (this.dizzyPending && !this.grab && b.state === "ground") {
      this.dizzyPending = false;
      this.startAct("dizzy", 2600);
    }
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
  private dizzyPending = false;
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

    if (this.follow) this.followTick(cursor, now);
    if (this.directed) {
      target = this.directTick(surfaces, now);
    } else if (this.mode === "idle" && this.host.canWander() && !this.asleep) {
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
    this.wander.next = now + (this.host.saver() ? 14_000 + Math.random() * 14_000 : 9000 + Math.random() * 10_000);
    const area = usableArea(screen.getDisplayNearestPoint({ x: Math.round(b.x), y: Math.round(b.y) }));
    const nearWall: "left" | "right" | null = b.x - area.x < 280 ? "left" : area.x + area.width - b.x < 280 ? "right" : null;
    const onWindow = !!surface && surface.id >= 0 && surface.x2 - surface.x1 > 160;
    const late = this.host.isLateNight();
    const calm = this.host.saver(); // battery saver: more sitting, less running about
    // He's a runner: most of the time he's running lines across your windows.
    const highest = onWindow && this.isHighest(surface!);
    const options: [string, number][] = [
      ["route", calm ? 10 : 30], ["walk", calm ? 8 : 10], ["sit", calm ? 24 : 6], ["look", 10], ["yawn", late ? 10 : calm ? 4 : 1],
      // Little fidgets so standing around never looks frozen (cheap: just a few frames each).
      ["stretch", calm ? 4 : 3], ["sneeze", 0.8], ["dance", late ? 0.5 : 1.5],
      ["perch", highest ? 18 : onWindow ? 4 : 0], ["dangle", onWindow ? 8 : 0], ["climb", calm ? 1 : nearWall ? 6 : 3],
    ];
    const total = options.reduce((n, [, w]) => n + w, 0);
    let r = Math.random() * total;
    const forced = process.argv.includes("--debug-climb") ? "climb" : process.argv.includes("--debug-route") ? "route" : null;
    const choice = forced ?? options.find(([, w]) => (r -= w) < 0)?.[0] ?? "walk";
    switch (choice) {
      case "route": {
        const plan = surface ? this.planRoute(this.surfaces(), surface) : null;
        // No window tops to jump between (big windows up against the menu bar): run up a window's side instead.
        const wall = plan || !surface || Math.random() > 0.35 ? null : this.findWall(surface);
        if (plan) {
          this.act = plan;
          this.wander.next = now + 9000 + Math.random() * 8000; // a stunt, then a breather
          this.host.onEvent("route");
        } else if (wall) {
          this.act = wall;
        } else if (Math.random() < 0.6) {
          this.startAct(Math.random() < 0.5 ? "look" : "sit", 4000 + Math.random() * 6000); // nothing to run: scout instead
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
        this.startAct(choice as ActKind, choice === "sit" ? 6000 + Math.random() * 9000 : choice === "look" ? 2600 : choice === "yawn" ? 1800 : choice === "stretch" ? 2600 : choice === "sneeze" ? 1100 : 3200);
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
      // Higher windows: sometimes come up just short and catch the ledge (the cool way up).
      const act = this.hopAct(cur, s, { ledge: s.id >= 0 && s.y < cur.y - 60 && Math.random() < 0.4, random: true });
      if (act) return act;
    }
    return null;
  }

  /**
   * One jump from the surface he's on to another one. `aimX` lands at a specific spot;
   * `ledge` aims just short so he catches the edge. Null if he can't make it.
   */
  private hopAct(cur: Surface, s: Surface, o: { ledge?: boolean; aimX?: number; random?: boolean; from?: number } = {}): Act | null {
    const from = o.from ?? this.body.x;
    const centre = (s.x1 + s.x2) / 2;
    const dir: 1 | -1 = (o.aimX ?? centre) >= from ? 1 : -1;
    const inset = Math.min(70, (s.x2 - s.x1) / 2);
    const aim = o.ledge
      ? { x: dir > 0 ? s.x1 - 10 : s.x2 + 10, y: s.y + this.reach() }
      : { x: o.aimX !== undefined ? Math.min(s.x2 - 16, Math.max(s.x1 + 16, o.aimX)) : dir > 0 ? s.x1 + inset : s.x2 - inset, y: s.y };
    let takeoffX = aim.x - dir * (o.random ? 130 + Math.random() * 90 : 170);
    // Never take off from right under the target (he'd jump up through it).
    if (s.y < cur.y && takeoffX > s.x1 - 30 && takeoffX < s.x2 + 30) takeoffX = dir > 0 ? s.x1 - 60 : s.x2 + 60;
    takeoffX = Math.min(cur.x2 - 14, Math.max(cur.x1 + 14, takeoffX));
    if (Math.abs(aim.x - takeoffX) < 20) return null;
    const clearance = o.random ? 30 + Math.random() * 40 : 45;
    if (!solveJump({ x: takeoffX, y: cur.y }, aim, clearance)) return null;
    return { kind: "route", until: Date.now() + 12_000, phase: "run", surf: s.id, takeoffX, aim, clearance };
  }

  // ------------------------------------------------------------ point and direct

  /** App that owns a window id (for memory: "spent most of the day on Chrome"). */
  appOf(id: number | null | undefined): string {
    if (id === null || id === undefined || id < 0) return "the desktop";
    return this.windows.find((w) => w.id === id)?.app || "a window";
  }

  /** Window rectangles (front to back) and which ones he can stand on, for the direct-mode overlay. */
  snapshot() {
    const standable = new Set(this.surfaces().map((s) => s.id));
    return this.windows.map((w) => ({ x: w.x, y: w.y, w: w.w, h: w.h, app: w.app ?? "", standable: standable.has(w.id) }));
  }

  /**
   * Shortest chain of jumps from one surface to another (breadth-first over the windows on
   * screen; at most a couple of dozen surfaces, so this is cheap and only runs when asked).
   */
  private findPath(surfaces: Surface[], fromId: number, toId: number): number[] | null {
    if (fromId === toId) return [];
    const byId = new Map(surfaces.map((s) => [s.id, s]));
    const prev = new Map<number, number>();
    const queue = [fromId];
    const seen = new Set([fromId]);
    while (queue.length) {
      const id = queue.shift()!;
      const cur = byId.get(id)!;
      for (const s of surfaces) {
        if (seen.has(s.id) || s.x2 - s.x1 < 60) continue;
        const startX = (cur.x1 + cur.x2) / 2;
        if (!this.hopAct(cur, s, { from: startX })) continue;
        seen.add(s.id);
        prev.set(s.id, id);
        if (s.id === toId) {
          const path = [toId];
          let p = id;
          while (p !== fromId) {
            path.unshift(p);
            p = prev.get(p)!;
          }
          return path;
        }
        queue.push(s.id);
      }
    }
    return null;
  }

  /**
   * Run to a point on screen: onto the window you clicked (by a chain of jumps if needed),
   * up the side of a window he can't stand on, or along the floor.
   */
  goTo(x: number, y: number, quiet = false): boolean {
    this.kick();
    const b = this.body;
    const surfaces = this.surfaces();
    const win = this.windows.find((w) => x >= w.x && x <= w.x + w.w && y >= w.y && y <= w.y + w.h);
    const area = usableArea(screen.getDisplayNearestPoint({ x: Math.round(x), y: Math.round(y) }));
    const floor = surfaces.find((s) => s.id < 0 && x >= s.x1 && x <= s.x2) ?? surfaces.find((s) => s.id < 0);
    let target: Surface | undefined;
    let finalX = x;
    let then: Act | undefined;
    if (win) {
      target = surfaces.find((s) => s.id === win.id);
      if (!target) {
        // Can't stand on top of it (it's up against the menu bar): run to its side and climb it.
        const side = x - win.x < win.x + win.w - x ? "right" : "left"; // wall on his right = window's left edge
        const wallX = side === "right" ? win.x : win.x + win.w;
        if (wallX <= area.x + 30 || wallX >= area.x + area.width - 30) return false;
        target = floor;
        finalX = side === "right" ? wallX - 22 : wallX + 22;
        const topY = Math.max(win.y + this.reach() - 50 * this.host.scale(), area.y + 110);
        then = { kind: "climb", until: Date.now() + 60_000, side, phase: "walk", wallX, win: win.id, topY };
      }
    } else {
      target = floor;
    }
    if (!target) return false;
    const fromId = b.state === "ground" && b.on !== null ? b.on : null;
    const hops = fromId === null ? [] : this.findPath(surfaces, fromId, target.id);
    if (hops === null) return false;
    this.directed = { hops, finalX: Math.min(target.x2 - 16, Math.max(target.x1 + 16, finalX)), finalSurf: target.id, then, until: Date.now() + 40_000, retries: 0, quiet };
    this.act = null;
    this.wander.dir = 0;
    this.asleep = false;
    return true;
  }

  /** Follow-me: chase your cursor across windows for `ms` (stops if you click him or go still). */
  startFollow(ms = 60_000) {
    this.kick();
    const c = screen.getCursorScreenPoint();
    this.follow = { until: Date.now() + ms, lastPlan: 0, lastCursor: c, stillSince: Date.now() };
    this.asleep = false;
  }

  stopFollow() {
    this.follow = null;
  }

  /** Quick-reply effects: start a run, sit, perch or climb right now. */
  doNow(kind: "run" | "sit" | "perch" | "climb"): boolean {
    this.kick();
    const b = this.body;
    if (b.state !== "ground" || this.grab) return false;
    const surface = this.surfaces().find((s) => s.id === b.on);
    if (!surface) return false;
    this.directed = null;
    this.asleep = false;
    if (kind === "run") {
      const act = this.planRoute(this.surfaces(), surface) ?? this.findWall(surface);
      if (act) this.act = act;
      return !!act;
    }
    if (kind === "climb") {
      const wall = this.findWall(surface);
      if (wall) this.act = wall;
      return !!wall;
    }
    if (kind === "perch" && surface.id >= 0) {
      const goRight = Math.abs(surface.x2 - b.x) < Math.abs(b.x - surface.x1);
      this.act = { kind: "perch", until: Date.now() + 12_000, edgeX: goRight ? surface.x2 - 14 : surface.x1 + 14 };
      this.facing = goRight ? -1 : 1;
      return true;
    }
    this.act = { kind: "sit", until: Date.now() + 15_000 };
    this.wander.dir = 0;
    return true;
  }

  /** Where he's been sent, one hop at a time. Returns an x to run to, or null. */
  private directTick(surfaces: Surface[], now: number): number | null {
    const d = this.directed!;
    const b = this.body;
    if (now > d.until) {
      this.directed = null;
      this.host.onEvent("direct-fail");
      return null;
    }
    if (this.act?.kind === "route") return this.routeTick(this.act, now);
    const cur = surfaces.find((s) => s.id === b.on);
    if (!cur) return null;
    // Reached the next surface on the path.
    if (d.hops.length && d.hops[0] === cur.id) d.hops.shift();
    if (!d.hops.length && cur.id !== d.finalSurf) {
      // Missed (a window moved, or he landed somewhere else): find a new way, a few times.
      const again = d.retries < 3 ? this.findPath(surfaces, cur.id, d.finalSurf) : null;
      if (!again) {
        this.directed = null;
        this.host.onEvent("direct-fail");
        return null;
      }
      d.hops = again;
      d.retries += 1;
    }
    if (d.hops.length) {
      const next = surfaces.find((s) => s.id === d.hops[0]);
      const last = d.hops.length === 1;
      const act = next ? this.hopAct(cur, next, { aimX: last ? d.finalX : undefined }) : null;
      if (!act) {
        d.hops = []; // replan next frame
        d.retries += 1;
        return null;
      }
      this.act = act;
      return this.routeTick(act, now);
    }
    // On the right surface: run to the spot.
    if (Math.abs(b.x - d.finalX) > 3) {
      this.running = true;
      return d.finalX;
    }
    this.directed = null;
    if (d.then) this.act = d.then;
    else this.act = { kind: "look", until: now + 1200 };
    if (!d.quiet) this.host.onEvent("arrived");
    return null;
  }

  /** Follow-me: every so often, re-aim at wherever the cursor is now. */
  private followTick(cursor: { x: number; y: number }, now: number) {
    const f = this.follow!;
    if (now > f.until) {
      this.follow = null;
      this.host.onEvent("follow-end");
      return;
    }
    if (Math.hypot(cursor.x - f.lastCursor.x, cursor.y - f.lastCursor.y) > 30) {
      f.lastCursor = cursor;
      f.stillSince = now;
    } else if (now - f.stillSince > 8000 && !this.directed) {
      this.follow = null;
      this.host.onEvent("follow-end");
      return;
    }
    if (now - f.lastPlan < 1200 || this.act?.kind === "route") return;
    f.lastPlan = now;
    const b = this.body;
    const near = Math.abs(cursor.x - b.x) < 120 && Math.abs(cursor.y - b.y) < 160;
    if (!near) this.goTo(cursor.x, cursor.y + 40, true);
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
      const fromApp = this.appOf(b.on);
      b.state = "air";
      b.on = null;
      b.vx = plan.vx;
      b.vy = plan.vy;
      act.phase = "air";
      act.until = now + 6000;
      this.facing = plan.vx >= 0 ? 1 : -1;
      this.host.onEvent("jump", { dist: Math.round(Math.abs(act.aim!.x - b.x)), from: fromApp, app: this.appOf(act.surf) });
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
      this.host.onEvent("mantle", { app: this.appOf(s.id) });
      if (!this.directed) this.restAfterStunt(now);
    }
  }

  /**
   * Bursts of action with rests in between: after a stunt (a run, a climb, a flip) he takes
   * a breather before the next one. Looks more natural, and lets the loop slow right down.
   */
  private restAfterStunt(now: number) {
    const rest = this.host.saver() ? 18_000 + Math.random() * 18_000 : 12_000 + Math.random() * 12_000;
    this.wander.next = Math.max(this.wander.next, now + rest);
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
    const area = usableArea(screen.getDisplayNearestPoint({ x: Math.round(b.x), y: Math.round(b.y) }));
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
    // A window he can stand on: climb to the top corner and pull up. Anything else (a big window
    // up against the menu bar, a screen edge): a short, punchy climb, then a wall-jump with a flip.
    // Short climbs look better and keep moving time (and battery use) down.
    const standable = wl.win !== undefined && this.surfaces().some((s) => s.id === wl.win);
    const startY = b.y - 50 * k;
    const shortTop = Math.max(startY - (250 + Math.random() * 250) * k, area.y + 110);
    const topY = standable ? Math.max(wl.top + this.reach() - 50 * k, area.y + 110) : Math.max(shortTop, wl.top + 60 * k);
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
      act.climbY -= 7.8; // per 50 ms frame (same speed as 1.3 px per 8 ms)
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
      this.restAfterStunt(now);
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
      const a = usableArea(screen.getPrimaryDisplay());
      Object.assign(this.body, newBody(a.x + a.width / 2, a.y + 100), { stick: true });
    }
    const x = Math.round(this.body.x - w / 2);
    const y = Math.round(this.body.y - footFromTop);
    if (!this.moveWindow(pet, x, y, "place")) {
      const a = usableArea(screen.getPrimaryDisplay());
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
    const now = Date.now();
    if (!this.winPos || now - this.winPos.at > 1000) {
      const [cx, cy] = pet.getPosition();
      this.winPos = { x: cx, y: cy, at: now };
    }
    if (this.winPos.x !== x || this.winPos.y !== y) {
      // Windows with display scaling (125%, 150%) can grow a window by a pixel on every move
      // (an Electron bug), which slowly sinks him below the taskbar: pin the size each time.
      if (process.platform === "win32") {
        const { w, h } = this.host.petSize();
        pet.setBounds({ x, y, width: w, height: h });
      } else pet.setPosition(x, y);
      this.winPos.x = x;
      this.winPos.y = y;
    }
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
    this.dizzyPending = false;
    this.wander.dir = 0;
    this.act = null;
    this.directed = null;
    this.follow = null;
    this.host.onEvent("grabbed");
  }

  releasePet() {
    this.kick();
    if (!this.grab) return;
    const v = throwVelocity(this.grab.samples, Date.now());
    if ((this.grab.shakes ?? 0) >= 4 || Math.hypot(v.vx, v.vy) > 30) this.dizzyPending = true;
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

  /** Being held by you right now (the window must keep catching the mouse until you let go). */
  isHeld() {
    return !!this.grab;
  }

  /** The app in front (owner name only), for chatter about what you're up to. */
  frontApp(): string {
    return this.windows[0]?.app ?? "";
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
