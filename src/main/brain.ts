// Talks to native/brain-helper (Apple's on-device model). Started on the first question,
// gone again a few idle minutes later (the helper exits by itself), so it costs nothing
// while you're not chatting. No electron import: the app passes in the helper's path.
import { spawn, type ChildProcessByStdio } from "node:child_process";
import type { Readable, Writable } from "node:stream";
import fs from "node:fs";

export type BrainEvent =
  | { kind: "text"; text: string }
  | { kind: "done"; text: string }
  | { kind: "error"; error: "guardrail" | "context" | "unavailable" | "other"; detail?: string };

export type BrainStatus = "unknown" | "available" | "unavailable";

export class Brain {
  private proc: ChildProcessByStdio<Writable, Readable, null> | null = null;
  private ready: Promise<boolean> | null = null;
  private buf = "";
  private seq = 0;
  private waiting = new Map<string, (e: BrainEvent) => void>();
  private lastInstructions = "";
  status: BrainStatus = "unknown";
  reason = "";

  constructor(private bin: string | null) {
    if (!bin || process.platform !== "darwin" || !fs.existsSync(bin)) {
      this.status = "unavailable";
      this.reason = "no-helper";
    }
  }

  /** Start the helper if needed. Resolves to whether the model can be used. */
  private start(): Promise<boolean> {
    if (this.status === "unavailable") return Promise.resolve(false);
    if (this.proc && this.ready) return this.ready;
    this.buf = "";
    this.lastInstructions = "";
    const proc = spawn(this.bin!, [String(process.pid)], { stdio: ["pipe", "pipe", "ignore"] });
    this.proc = proc;
    proc.stdin.on("error", () => proc.kill()); // helper went away mid-write (EPIPE): never crash the app
    this.ready = new Promise<boolean>((resolve) => {
      const fail = () => resolve(false);
      proc.once("error", fail);
      proc.once("exit", () => {
        resolve(false);
        if (this.proc === proc) {
          this.proc = null;
          this.ready = null;
        }
        for (const [, cb] of this.waiting) cb({ kind: "error", error: "other", detail: "brain stopped" });
        this.waiting.clear();
      });
      proc.stdout.setEncoding("utf8");
      proc.stdout.on("data", (chunk: string) => {
        this.buf += chunk;
        let nl: number;
        while ((nl = this.buf.indexOf("\n")) >= 0) {
          const line = this.buf.slice(0, nl);
          this.buf = this.buf.slice(nl + 1);
          let msg: any;
          try {
            msg = JSON.parse(line);
          } catch {
            continue;
          }
          if (msg.ready) {
            this.status = msg.available ? "available" : "unavailable";
            this.reason = msg.reason ?? "";
            resolve(!!msg.available);
            continue;
          }
          const cb = this.waiting.get(String(msg.id));
          if (!cb) continue;
          if (msg.error) {
            this.waiting.delete(String(msg.id));
            cb({ kind: "error", error: msg.error, detail: msg.detail });
          } else if (msg.done) {
            this.waiting.delete(String(msg.id));
            cb({ kind: "done", text: String(msg.text ?? "") });
          } else cb({ kind: "text", text: String(msg.text ?? "") });
        }
      });
    });
    return this.ready;
  }

  /** Warm the helper up (e.g. when the chat window opens) so the first answer is quicker. */
  warm(): void {
    void this.start();
  }

  /** Ask a question. `onEvent` gets streamed text, then exactly one done/error. */
  async ask(prompt: string, instructions: string, onEvent: (e: BrainEvent) => void): Promise<void> {
    const ok = await this.start();
    if (!ok || !this.proc) {
      // Apple Intelligence may be switched on later: check again next time instead of giving up for the session.
      if (this.reason !== "no-helper") this.status = "unknown";
      return onEvent({ kind: "error", error: "unavailable", detail: this.reason });
    }
    const id = String(++this.seq);
    // A stuck answer gives up after 45 s instead of leaving the chat busy.
    const timeout = setTimeout(() => {
      if (this.waiting.delete(id)) onEvent({ kind: "error", error: "other", detail: "timeout" });
    }, 45_000);
    this.waiting.set(id, (e) => {
      if (e.kind !== "text") clearTimeout(timeout);
      onEvent(e);
    });
    const msg: Record<string, string> = { id, prompt: prompt.slice(0, 2000) };
    // Only send the persona when it changed (the helper keeps the chat going otherwise).
    if (instructions !== this.lastInstructions) {
      msg.instructions = instructions;
      this.lastInstructions = instructions;
    }
    this.proc.stdin.write(JSON.stringify(msg) + "\n");
  }

  /** Forget the conversation (new chat). */
  reset(instructions: string): void {
    this.lastInstructions = instructions;
    if (this.proc) this.proc.stdin.write(JSON.stringify({ reset: true, instructions }) + "\n");
  }

  stop(): void {
    this.proc?.kill();
    this.proc = null;
    this.ready = null;
  }
}
