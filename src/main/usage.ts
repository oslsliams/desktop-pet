// Anonymous usage stats, sent to Aptabase (a privacy-first analytics service for apps)
// ONLY if the user said yes when Kile asked on first launch (Settings can change it).
//
// What's sent: an event name (from the fixed list below), a few coarse labels ("taught"
// trick, "pocket" brain, install age "1-4 weeks"), and the app version, OS name/version
// and language. Never: names, file names or contents, websites, chat text, IDs.
// Session ids are random, short-lived and not saved. Aptabase keeps no user identifiers.
//
// "How many people" without tracking anyone: each install sends at most one `active_day`
// per calendar day and one `active_week` per week, so those event counts ARE daily and
// weekly active users. No electron imports here, so it can be tested in plain Node.

export const USAGE_EVENTS = [
  "app_open", "active_day", "active_week", "stats_on",
  "trick_run", "trick_taught", "chat", "outfit_saved", "focus_started", "update_installed", "activity_comment",
] as const;
export type UsageEvent = (typeof USAGE_EVENTS)[number];
export type UsageProps = Record<string, string | number>;

export interface UsageEnv {
  appVersion: string;
  osName: string; // "macOS" / "Windows"
  osVersion: string;
  locale: string;
  engineVersion: string; // Electron version
  isDebug: boolean;
}

/** What we remember on disk between launches (no identifiers). */
export interface UsageState { installedAt: number; lastDay: string; lastWeek: string }

/** App keys look like A-US-1234567890: the middle part picks the server. */
export function hostFor(key: string): string | null {
  const region = key.split("-")[1];
  if (region === "US") return "https://us.aptabase.com";
  if (region === "EU") return "https://eu.aptabase.com";
  if (region === "DEV") return "http://localhost:3000"; // local testing, like the official SDK
  return null;
}

const SESSION_TIMEOUT = 3600_000;
const newSession = (now: number) => `${Math.floor(now / 1000)}${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;

/** Calendar day and ISO-ish week in local time, e.g. "2026-12-11" and "2026-W50". */
export function dayKey(now: number): string {
  const d = new Date(now);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
export function weekKey(now: number): string {
  const d = new Date(now);
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day); // Thursday of this week decides the year
  const year = t.getUTCFullYear();
  const week = Math.ceil(((t.getTime() - Date.UTC(year, 0, 1)) / 86_400_000 + 1) / 7);
  return `${year}-W${String(week).padStart(2, "0")}`;
}

/** Coarse install age, so you can see whether people keep using him (retention). */
export function ageBucket(installedAt: number, now: number): string {
  const days = Math.floor((now - installedAt) / 86_400_000);
  return days < 1 ? "first day" : days < 7 ? "1-6 days" : days < 30 ? "1-4 weeks" : days < 90 ? "1-3 months" : "3+ months";
}

export class Usage {
  private session: string;
  private touched: number;
  private host: string | null;

  constructor(
    private key: string,
    private env: UsageEnv,
    private allowed: () => boolean, // the user's choice, read fresh every time
    private send: typeof fetch = fetch,
    private now: () => number = Date.now,
  ) {
    this.host = key ? hostFor(key) : null;
    this.touched = now();
    this.session = newSession(this.touched);
  }

  get configured() {
    return !!this.host;
  }

  /** Send one event (fire and forget; failures are ignored, nothing is queued or retried). */
  track(name: UsageEvent, props?: UsageProps): boolean {
    if (!this.host || !this.allowed() || !USAGE_EVENTS.includes(name)) return false;
    const now = this.now();
    if (now - this.touched > SESSION_TIMEOUT) this.session = newSession(now);
    this.touched = now;
    const clean: UsageProps = {};
    for (const [k, v] of Object.entries(props ?? {})) if (typeof v === "number" || (typeof v === "string" && v.length <= 40)) clean[k] = v;
    const body = {
      timestamp: new Date(now).toISOString(),
      sessionId: this.session,
      eventName: name,
      systemProps: {
        isDebug: this.env.isDebug,
        locale: this.env.locale,
        osName: this.env.osName,
        osVersion: this.env.osVersion,
        engineName: "Electron",
        engineVersion: this.env.engineVersion,
        appVersion: this.env.appVersion,
        sdkVersion: "kile-usage@1",
      },
      ...(Object.keys(clean).length ? { props: clean } : {}),
    };
    void this.send(`${this.host}/api/v0/event`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "App-Key": this.key },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
    }).catch(() => undefined);
    return true;
  }

  /**
   * Call at launch and now and then (e.g. hourly): sends `active_day` / `active_week` the
   * first time in each day / week. Returns the updated state to save.
   */
  heartbeat(state: UsageState): UsageState {
    const now = this.now();
    const next = { ...state };
    if (!this.host || !this.allowed()) return next;
    const day = dayKey(now);
    const week = weekKey(now);
    if (state.lastDay !== day && this.track("active_day", { installAge: ageBucket(state.installedAt, now) })) next.lastDay = day;
    if (state.lastWeek !== week && this.track("active_week", { installAge: ageBucket(state.installedAt, now) })) next.lastWeek = week;
    return next;
  }
}
