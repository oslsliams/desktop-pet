// Timers and reminders that survive a restart. One setTimeout for the soonest one (no polling,
// so nothing ticks while you wait); reminders that came due while the app was closed are
// delivered once at the next launch, marked "missed". Saved through the callbacks given
// (the app keeps them in its assistant store). No electron import: tested with fake timers.

export interface Reminder {
  id: string;
  /** Epoch ms. */
  at: number;
  text: string;
  kind: "timer" | "reminder";
  createdAt: number;
}

export const MAX_REMINDERS = 50;
// setTimeout can't wait longer than ~24.8 days: longer waits are re-armed.
const MAX_WAIT = 2 ** 31 - 1;

export class Reminders {
  private list: Reminder[];
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private load: () => Reminder[],
    private save: (r: Reminder[]) => void,
    private fire: (r: Reminder, missed: boolean) => void,
    private now: () => number = Date.now,
  ) {
    this.list = sanitize(load());
  }

  /** Deliver anything that came due while closed, then wait for the next one. */
  start(): void {
    const t = this.now();
    const due = this.list.filter((r) => r.at <= t);
    if (due.length) {
      this.list = this.list.filter((r) => r.at > t);
      this.save(this.list);
      // Missed ones by more than a minute say so.
      due.forEach((r) => this.fire(r, t - r.at > 60_000));
    }
    this.arm();
  }

  stop(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  all(): Reminder[] {
    return [...this.list].sort((a, b) => a.at - b.at);
  }

  add(r: Omit<Reminder, "createdAt">): { ok: true; reminder: Reminder } | { ok: false; reason: string } {
    if (this.list.length >= MAX_REMINDERS) return { ok: false, reason: `I'm already holding ${MAX_REMINDERS} reminders. Let some go off first.` };
    if (!Number.isFinite(r.at) || r.at <= this.now()) return { ok: false, reason: "That time has already passed." };
    if (r.at - this.now() > 31 * 86_400_000) return { ok: false, reason: "I can remind you up to a month ahead." };
    const reminder = { ...r, text: String(r.text ?? "").slice(0, 200), createdAt: this.now() };
    this.list.push(reminder);
    this.save(this.list);
    this.arm();
    return { ok: true, reminder };
  }

  cancel(id?: string): number {
    const before = this.list.length;
    this.list = id ? this.list.filter((r) => r.id !== id) : [];
    this.save(this.list);
    this.arm();
    return before - this.list.length;
  }

  private arm(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (!this.list.length) return;
    const next = Math.min(...this.list.map((r) => r.at));
    const wait = Math.max(0, Math.min(MAX_WAIT, next - this.now()));
    this.timer = setTimeout(() => this.tick(), wait);
    // Don't keep a test runner (or a quitting app) alive just for a reminder.
    (this.timer as { unref?: () => void }).unref?.();
  }

  private tick(): void {
    const t = this.now();
    const due = this.list.filter((r) => r.at <= t + 250);
    this.list = this.list.filter((r) => r.at > t + 250);
    if (due.length) this.save(this.list);
    due.forEach((r) => this.fire(r, false));
    this.arm();
  }
}

function sanitize(raw: unknown): Reminder[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((r): r is Reminder => !!r && typeof r === "object" && typeof (r as Reminder).id === "string" && Number.isFinite((r as Reminder).at))
    .map((r): Reminder => ({ id: r.id, at: r.at, text: typeof r.text === "string" ? r.text.slice(0, 200) : "", kind: r.kind === "timer" ? "timer" : "reminder", createdAt: Number.isFinite(r.createdAt) ? r.createdAt : r.at }))
    .slice(0, MAX_REMINDERS);
}

export function describeReminders(list: Reminder[], now = Date.now()): string {
  if (!list.length) return "No reminders or timers right now.";
  const fmt = (r: Reminder) => {
    const left = r.at - now;
    const when = left < 3_600_000 ? `in ${Math.max(1, Math.round(left / 60_000))} min` : new Date(r.at).toLocaleString([], { weekday: "short", hour: "numeric", minute: "2-digit" });
    return `${r.kind === "timer" ? "Timer" : "“" + (r.text || "this") + "”"} ${when}`;
  };
  return list.slice(0, 6).map(fmt).join(" · ") + (list.length > 6 ? ` · and ${list.length - 6} more` : "");
}
