// The only place an action actually runs. Proposals come from the command router, a button,
// a workflow or a model; all of them go through propose(): validate → check OS + Settings
// permission → risk class → (confirmation) → run with a timeout → record.
// Confirmations are made here, bound to the exact parameters, single-use and short-lived, so
// a model (or text pasted into the chat) can never approve its own proposal or replay an old yes.
// No electron import: handlers are passed in, so all of this is tested in plain Node.
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { ACTIONS, canonical, isActionId, needsConfirmation, type ActionId, type ParamsOf, type Permission, type Platform, type Source } from "../../shared/intel/actions";

export interface ActionResult {
  ok: boolean;
  /** What Kile says about it. Written by trusted code from real results, never by a model. */
  text: string;
  data?: unknown;
  /** The handler checked that the effect really happened (e.g. the app is now running). */
  verified?: boolean;
}

export type Handler<K extends ActionId> = (p: ParamsOf<K>, ctx: { signal: AbortSignal; source: Source }) => Promise<ActionResult>;
export type Handlers = { [K in ActionId]?: Handler<K> };

export type Outcome =
  | { status: "done"; action: ActionId; result: ActionResult; summary: string }
  | { status: "confirm"; action: ActionId; token: string; summary: string; risk: string; expiresAt: number }
  | { status: "refused"; action: string; reason: string }
  | { status: "invalid"; action: string; reason: string }
  | { status: "error"; action: ActionId; reason: string };

export interface AuditEntry {
  at: number;
  action: string;
  source: Source;
  status: Outcome["status"];
  /** The app's own one-line description (no file contents, no chat text). */
  summary: string;
}

export interface ExecutorDeps {
  platform: Platform;
  /** Is this permission switched on in Settings right now? */
  allowed: (p: Permission) => boolean;
  handlers: Handlers;
  now?: () => number;
  onAudit?: (e: AuditEntry) => void;
  /** How long a "yes" stays valid. */
  confirmTtlMs?: number;
  /** Most model-proposed actions per minute (stops runaway tool loops). */
  modelRatePerMin?: number;
}

interface Pending { action: ActionId; params: unknown; mac: string; source: Source; expiresAt: number; summary: string }

export class Executor {
  private pending = new Map<string, Pending>();
  private key = randomBytes(32);
  private modelCalls: number[] = [];
  private log: AuditEntry[] = [];

  constructor(private deps: ExecutorDeps) {}

  private now() {
    return this.deps.now?.() ?? Date.now();
  }

  private mac(action: string, params: unknown) {
    return createHmac("sha256", this.key).update(`${action}\n${canonical(params)}`).digest("hex");
  }

  private audit(action: string, source: Source, status: Outcome["status"], summary: string) {
    const e = { at: this.now(), action, source, status, summary: summary.slice(0, 200) };
    this.log = [e, ...this.log].slice(0, 200);
    this.deps.onAudit?.(e);
  }

  history(): AuditEntry[] {
    return [...this.log];
  }

  /** Check a proposal without running it (used for dry runs and previews). */
  check(id: string, raw: unknown, source: Source): Extract<Outcome, { status: "refused" | "invalid" }> | { status: "ok"; action: ActionId; params: unknown; summary: string; needsConfirm: boolean } {
    if (!isActionId(id)) return { status: "invalid", action: String(id).slice(0, 40), reason: "I don't know that action." };
    const spec = ACTIONS[id];
    if (spec.risk === "D") return { status: "refused", action: id, reason: `${spec.title} isn't something I'll ever do. Your files stay yours.` };
    if (source === "model" && !spec.modelCallable) return { status: "refused", action: id, reason: `${spec.title} only runs when you use its button.` };
    if (!spec.os.includes(this.deps.platform)) return { status: "refused", action: id, reason: `${spec.title} doesn't work on this computer yet.` };
    if (spec.permission !== "none" && !this.deps.allowed(spec.permission)) {
      return { status: "refused", action: id, reason: `${spec.title} is switched off in Settings → Assistant → What Kile may do.` };
    }
    const parsed = spec.params.safeParse(raw ?? {});
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      return { status: "invalid", action: id, reason: `${issue.path.join(".") || "parameters"}: ${issue.message}` };
    }
    const summary = (spec.describe as (p: unknown) => string)(parsed.data);
    return { status: "ok", action: id, params: parsed.data, summary, needsConfirm: needsConfirmation(spec.risk, source) };
  }

  async propose(id: string, raw: unknown, source: Source): Promise<Outcome> {
    if (source === "model") {
      const t = this.now();
      this.modelCalls = this.modelCalls.filter((x) => t - x < 60_000);
      if (this.modelCalls.length >= (this.deps.modelRatePerMin ?? 12)) {
        this.audit(String(id), source, "refused", "too many model actions in a minute");
        return { status: "refused", action: String(id), reason: "That's a lot of actions at once. I'm taking a breather." };
      }
      this.modelCalls.push(t);
    }
    const c = this.check(id, raw, source);
    if (c.status !== "ok") {
      this.audit(c.action, source, c.status, c.reason);
      return c;
    }
    if (c.needsConfirm) {
      const token = randomBytes(16).toString("hex");
      const expiresAt = this.now() + (this.deps.confirmTtlMs ?? 120_000);
      this.pending.set(token, { action: c.action, params: c.params, mac: this.mac(c.action, c.params), source, expiresAt, summary: c.summary });
      // Old, unanswered questions don't pile up.
      for (const [k, p] of this.pending) if (p.expiresAt < this.now()) this.pending.delete(k);
      this.audit(c.action, source, "confirm", c.summary);
      return { status: "confirm", action: c.action, token, summary: c.summary, risk: ACTIONS[c.action].risk, expiresAt };
    }
    return this.run(c.action, c.params, source, c.summary);
  }

  /**
   * Your "yes". `params`, when given, must be exactly what was shown (a changed request needs a
   * new confirmation). Each token works once.
   */
  async confirm(token: string, params?: unknown): Promise<Outcome> {
    const p = typeof token === "string" ? this.pending.get(token) : undefined;
    if (!p) return { status: "refused", action: "?", reason: "That question expired or was already answered." };
    this.pending.delete(token);
    if (p.expiresAt < this.now()) {
      this.audit(p.action, p.source, "refused", "confirmation expired");
      return { status: "refused", action: p.action, reason: "That took too long, so I didn't do it. Ask again?" };
    }
    if (params !== undefined) {
      const a = Buffer.from(this.mac(p.action, params));
      const b = Buffer.from(p.mac);
      if (a.length !== b.length || !timingSafeEqual(a, b)) {
        this.audit(p.action, p.source, "refused", "confirmation did not match the request");
        return { status: "refused", action: p.action, reason: "That doesn't match what you said yes to, so I didn't do it." };
      }
    }
    // Settings may have changed while the question was open.
    const again = this.check(p.action, p.params, "button");
    if (again.status !== "ok") {
      this.audit(p.action, p.source, again.status, again.reason);
      return again;
    }
    return this.run(p.action, p.params, p.source, p.summary);
  }

  cancel(token: string): boolean {
    const p = this.pending.get(token);
    if (p) this.audit(p.action, p.source, "refused", "you said no");
    return this.pending.delete(token);
  }

  pendingCount(): number {
    return this.pending.size;
  }

  private async run(action: ActionId, params: unknown, source: Source, summary: string): Promise<Outcome> {
    const handler = this.deps.handlers[action] as Handler<ActionId> | undefined;
    if (!handler) {
      this.audit(action, source, "refused", "not available");
      return { status: "refused", action, reason: `${ACTIONS[action].title} isn't available right now.` };
    }
    const abort = new AbortController();
    const ms = ACTIONS[action].timeoutMs;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const result = await Promise.race([
        handler(params as never, { signal: abort.signal, source }),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => (abort.abort(), reject(new Error("timeout"))), ms);
        }),
      ]);
      this.audit(action, source, "done", `${summary}${result.ok ? "" : " (failed)"}`);
      return { status: "done", action, result, summary };
    } catch (e) {
      const reason = (e as Error).message === "timeout" ? `${ACTIONS[action].title} took too long, so I stopped.` : `${ACTIONS[action].title} failed: ${(e as Error).message}`;
      this.audit(action, source, "error", reason);
      return { status: "error", action, reason };
    } finally {
      clearTimeout(timer);
    }
  }
}
