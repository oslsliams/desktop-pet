// The chat brain, in three tiers:
//   1. deterministic commands (src/shared/intel/router.ts): system info, open apps, reminders,
//      file tools, memory, workspaces. Instant, offline, no model.
//   2. the pocket brain (src/shared/pocket.ts): pet commands, chit-chat, timers, maths.
//   3. a model, only the one you picked: Apple on-device, Ollama / LM Studio on this computer,
//      or (only with your key and your yes) Anthropic / OpenAI. Never a silent fallback: if your
//      pick is down, Kile says so and stays useful with tiers 1–2.
// Models only propose actions; the Executor decides. No electron import.
import { randomBytes, randomUUID } from "node:crypto";
import path from "node:path";
import { ACTIONS, isActionId, modelTools, toolSchema, type ActionId, type Permission, type Platform } from "../../shared/intel/actions";
import { route, type RouteContext } from "../../shared/intel/router";
import { isCloud, type AssistantSettings, type BrainChoice } from "../../shared/intel/settings";
import { relevantMemories, type MemoryItem } from "../../shared/intel/memory";
import { fenceUntrusted, injectionSignals, UNTRUSTED_RULE } from "../../shared/intel/untrusted";
import type { PocketReply } from "../../shared/pocket";
import type { Executor, Outcome } from "./executor";
import { ProviderError, type ChatTurn, type Provider, type ProviderId, type ToolCall } from "./providers/types";

/** What the character is doing for you (drives his animation and the little status badge). */
export type AssistState = "idle" | "listening" | "thinking" | "speaking" | "processing" | "awaiting" | "success" | "error";

export interface ChatMsg {
  id: string;
  from: "you" | "pet";
  text: string;
  pending?: boolean;
  /** Which tier answered: shown in the chat so you always know where an answer came from. */
  brain?: "command" | "pocket" | "shrug" | ProviderId;
  error?: boolean;
  attachments?: string[];
  confirm?: { token: string; summary: string; risk: string; state: "open" | "yes" | "no" | "expired"; expiresAt: number };
  warning?: string;
}

export interface AssistantDeps {
  platform: Platform;
  executor: Executor;
  settings: () => AssistantSettings;
  provider: (id: ProviderId) => Provider | null;
  routeContext: () => Omit<RouteContext, "attachments" | "now">;
  /** The pocket brain, bound to the pet's context. */
  pocket: (text: string) => PocketReply | null;
  /** Apply a pocket reply's side effects (name, pet moves, timers…); may rewrite its text. */
  onPocket: (r: PocketReply) => Promise<string>;
  shrug: () => string;
  persona: () => string;
  memories: () => MemoryItem[];
  doing: () => string;
  /** Read a text attachment (only called at awareness 3). */
  readText: (file: string) => Promise<string | null>;
  onState: (s: AssistState, detail?: string) => void;
  onUpdate: () => void;
  /** Mirror a short line in his speech bubble. */
  say: (text: string, anim?: string) => void;
  now?: () => Date;
}

const TEXT_EXT = /\.(txt|md|markdown|csv|tsv|json|log|html?|xml|ya?ml|ini|rtf|srt|vtt)$/i;
const MAX_ROUNDS = 3;
const MAX_TURNS = 16;
const ANSWER_TIMEOUT = 120_000;

export class Assistant {
  log: ChatMsg[] = [];
  busy = false;
  private turns: ChatTurn[] = [];
  private abort: AbortController | null = null;
  /** Files you attached in this chat: the only files a model may propose to work on. */
  private attached = new Set<string>();

  constructor(private d: AssistantDeps) {}

  private now() {
    return this.d.now?.() ?? new Date();
  }

  private push(m: Omit<ChatMsg, "id">): ChatMsg {
    const msg = { id: randomUUID(), ...m };
    this.log.push(msg);
    this.log = this.log.slice(-80);
    this.d.onUpdate();
    return msg;
  }

  private allowed = (p: Permission): boolean => {
    const s = this.d.settings();
    if (p === "none") return true;
    if (p === "dev") return s.devMode && !!s.devRepo;
    if (p === "apps" || p === "files" || p === "memory") return s.allow[p];
    return false;
  };

  clear(): void {
    if (this.busy) return;
    this.log = [];
    this.turns = [];
    this.attached.clear();
    this.d.onUpdate();
  }

  /** Stop the answer in flight (Esc / Stop button). */
  stop(): void {
    this.abort?.abort();
  }

  async ask(raw: string, attachments: string[] = []): Promise<void> {
    const text = String(raw ?? "").trim().slice(0, 2000);
    const files = attachments.filter((f) => typeof f === "string" && path.isAbsolute(f)).slice(0, 20);
    if ((!text && !files.length) || this.busy) return;
    files.forEach((f) => this.attached.add(f));
    this.push({ from: "you", text: text || "(files)", attachments: files.length ? files.map((f) => path.basename(f)) : undefined });
    this.busy = true;
    try {
      await this.answer(text, files);
    } finally {
      this.busy = false;
      this.abort = null;
      this.d.onUpdate();
    }
  }

  /** Keep the model's history short, and always starting with one of your messages. */
  private trimTurns() {
    let t = this.turns.slice(-MAX_TURNS);
    while (t.length && t[0].role !== "user") t = t.slice(1);
    this.turns = t;
  }

  private async answer(text: string, files: string[]): Promise<void> {
    // Every message is part of the conversation a model sees later (commands and quick answers too).
    this.turns.push({ role: "user", text: text || "(attached files)" });
    this.trimTurns();
    // Pet commands ("run around", "follow me", "take a nap") are the character's own: they always win.
    const petMove = text ? this.d.pocket(text) : null;
    if (petMove?.effect) {
      const t = await this.d.onPocket(petMove);
      return void this.reply(t, "pocket", petMove.anim ?? "wave");
    }
    // ---- tier 1: commands
    const r = route(text, { ...this.d.routeContext(), attachments: files.length ? files : [...this.attached].slice(-20), now: this.now() });
    if (r?.kind === "explain") return void this.reply(r.text, "command");
    if (r?.kind === "memories") {
      const mem = this.d.memories();
      const s = this.d.settings();
      const t = !s.allow.memory ? "Memory is switched off (Settings → Assistant)." : mem.length ? `Here's what I remember: ${mem.slice(0, 8).map((m) => `“${m.text}”`).join(", ")}${mem.length > 8 ? ` and ${mem.length - 8} more` : ""}. See or edit them all in Command Center → Memory.` : "Nothing yet. Say “remember that …” and I will.";
      return void this.reply(t, "command");
    }
    if (r?.kind === "action") {
      this.d.onState("processing");
      const out = await this.d.executor.propose(r.action, r.params, "user");
      return void this.showOutcome(out, "command");
    }

    // ---- tier 2: pocket brain
    const quick = petMove;
    if (quick) {
      const t = await this.d.onPocket(quick);
      this.reply(t, "pocket", quick.anim ?? (quick.effect ? "wave" : "talk"));
      return;
    }
    if (files.length && !text) return void this.reply("Got them. Tell me what to do: “compress this”, “convert these to PDF”, “merge them”…", "command");

    // ---- tier 3: the model you picked
    const s = this.d.settings();
    if (!s.enabled || s.brain === "none") {
      return void this.reply(`${this.d.shrug()}${s.enabled ? "" : " (Assistant models are off in Settings.)"}`, "shrug", "confused");
    }
    await this.askModel(text, files, s.brain);
  }

  private reply(text: string, brain: ChatMsg["brain"], anim = "talk", error = false) {
    this.push({ from: "pet", text, brain, error });
    this.turns.push({ role: "assistant", text });
    this.d.say(text, error ? "confused" : anim);
    // Pet moves and quick answers are the character's own reaction: no status badge (and no extra redraws).
    if (error) this.d.onState("error");
    else if (brain !== "pocket" && brain !== "shrug") this.d.onState("success");
  }

  /** Turn an Executor outcome into a chat message. Wording is the app's, from real results. */
  private showOutcome(out: Outcome, brain: ChatMsg["brain"]): string {
    if (out.status === "confirm") {
      this.push({ from: "pet", text: `Want me to do this? ${out.summary}`, brain, confirm: { token: out.token, summary: out.summary, risk: out.risk, state: "open", expiresAt: out.expiresAt } });
      this.d.say("Need your OK on that one.", "look");
      this.d.onState("awaiting");
      return "Waiting for the user to confirm in the chat. Don't ask again.";
    }
    if (out.status === "done") {
      this.reply(out.result.text, brain, out.result.ok ? "happy" : "confused", !out.result.ok);
      return out.result.text;
    }
    this.reply(out.reason, brain, "confused", true);
    return out.reason;
  }

  /** Your answer to a confirmation card. */
  async decide(token: string, yes: boolean): Promise<void> {
    const msg = this.log.find((m) => m.confirm?.token === token && m.confirm.state === "open");
    if (!msg?.confirm) return;
    if (!yes) {
      this.d.executor.cancel(token);
      msg.confirm.state = "no";
      this.push({ from: "pet", text: "Okay, I won't.", brain: "command" });
      this.d.onState("idle");
      return;
    }
    msg.confirm.state = "yes";
    this.d.onState("processing");
    this.d.onUpdate();
    const out = await this.d.executor.confirm(token);
    if (out.status === "refused" && /expired|too long/.test(out.reason)) msg.confirm.state = "expired";
    this.showOutcome(out, "command");
  }

  private systemPrompt(text: string, provider: Provider): string {
    const s = this.d.settings();
    const mem = s.allow.memory ? relevantMemories(this.d.memories(), text) : [];
    const doing = s.awareness >= 1 ? this.d.doing() : "";
    return [
      this.d.persona(),
      provider.local ? "" : "You are reached through a cloud API the user chose and agreed to.",
      "You can propose actions with the tools given. The app checks every proposal and asks the user before anything that changes files or data; describe what you proposed in one short sentence and never claim an action is done unless a tool result says so.",
      "Never invent system facts (battery, storage, apps): use the system_info tool or say you don't know.",
      mem.length ? `Things the user asked you to remember: ${mem.map((m) => `- ${m.text}`).join(" ")}` : "",
      doing ? `Right now the user is ${doing}.` : "",
      UNTRUSTED_RULE,
    ].filter(Boolean).join("\n");
  }

  private async askModel(text: string, files: string[], brain: BrainChoice): Promise<void> {
    const provider = this.d.provider(brain as ProviderId);
    const s = this.d.settings();
    if (isCloud(brain) && !s.cloudConsentAt) return void this.reply("Cloud answers need your OK first (Settings → Assistant).", "shrug", "confused", true);
    if (!provider) return void this.reply(this.d.shrug(), "shrug", "confused");

    const caps = await provider.detect().catch(() => null);
    if (!caps?.available) {
      // A provider outage: say so plainly, never switch to another (cloud) brain behind your back.
      return void this.reply(`${caps?.reason ?? `${provider.label} isn't reachable.`} I can still do commands and quick answers: try “what can you do”.`, brain as ProviderId, "confused", true);
    }

    // What you shared, fenced as data (awareness 3 for contents; names only below that).
    let userText = text;
    let warning: string | undefined;
    if (files.length) {
      const parts: string[] = [];
      for (const f of files.slice(0, 5)) {
        const content = s.awareness >= 3 && TEXT_EXT.test(f) ? await this.d.readText(f).catch(() => null) : null;
        if (content && injectionSignals(content).length) warning = "That file contains text that tries to give me instructions. I'll treat it as plain text and won't act on it.";
        parts.push(fenceUntrusted(`attached file ${path.basename(f)}`, content ?? `(file: ${path.basename(f)}; contents not shared)`, randomBytes(6).toString("hex")));
      }
      userText = `${text}\n\nAttached:\n${parts.join("\n")}`;
    }
    // The message is already in the history: give the model the version with the files fenced in.
    const last = this.turns[this.turns.length - 1];
    if (last?.role === "user") last.text = userText;
    else this.turns.push({ role: "user", text: userText });

    const tools = caps.tools ? modelTools(this.d.platform, this.allowed).map(toolSchema) : [];
    const msg = this.push({ from: "pet", text: "", pending: true, brain: provider.id, warning });
    this.abort = new AbortController();
    const abort = this.abort;
    const deadline = setTimeout(() => abort.abort(), ANSWER_TIMEOUT);
    this.d.onState("thinking");
    let lastPush = 0;
    try {
      for (let round = 0; round < MAX_ROUNDS; round++) {
        const res = await provider.chat({ system: this.systemPrompt(text, provider), turns: this.turns, tools, signal: abort.signal }, (soFar) => {
          msg.text = soFar.replace(/\*\*?/g, "");
          if (Date.now() - lastPush > 80) (lastPush = Date.now()), this.d.onUpdate(), this.d.onState("speaking");
        });
        this.turns.push({ role: "assistant", text: res.text, toolCalls: res.toolCalls, raw: res.raw });
        msg.text = res.text.replace(/\*\*?/g, "").trim();
        if (!res.toolCalls.length) break;
        let anyDone = false;
        for (const call of res.toolCalls.slice(0, 4)) {
          const result = await this.runModelCall(call);
          if (result.done) anyDone = true;
          this.turns.push({ role: "tool", text: result.text, toolCallId: call.id, toolName: call.name });
        }
        // Only ask the model again if something actually ran and it should comment on it.
        if (!anyDone) break;
      }
      msg.pending = false;
      if (!msg.text) msg.text = this.log.some((m) => m.confirm?.state === "open") ? "See above." : "…";
      this.d.say(msg.text, /\b(ha(ha)+|lol|joke|funny)\b/i.test(msg.text) ? "laugh" : "talk");
      if (!this.log.some((m) => m.confirm?.state === "open")) this.d.onState("success");
    } catch (e) {
      const err = e instanceof ProviderError ? e : new ProviderError("other", "Something went wrong.");
      msg.pending = false;
      msg.error = err.kind !== "cancelled";
      msg.text = err.kind === "cancelled" ? (msg.text ? `${msg.text} (stopped)` : "Stopped.") : `${err.message} I can still do commands and quick answers.`;
      // Drop a half-finished tool exchange so the next request is well-formed; keep your message.
      while (this.turns.length && this.turns[this.turns.length - 1].role !== "user") this.turns.pop();
      if (msg.error) this.d.say(err.kind === "refused" ? "Not touching that one." : "My brain glitched.", "confused");
      this.d.onState(msg.error ? "error" : "idle");
    } finally {
      clearTimeout(deadline);
      this.d.onUpdate();
    }
  }

  /** One proposed tool call → Executor. Files must be ones you attached in this chat. */
  private async runModelCall(call: ToolCall): Promise<{ text: string; done: boolean }> {
    if (!isActionId(call.name)) {
      this.d.executor.propose(call.name, call.args, "model").catch(() => undefined); // recorded as refused
      return { text: `Unknown tool ${String(call.name).slice(0, 40)}.`, done: false };
    }
    let args = call.args;
    if (call.name === "run_trick" && args && typeof args === "object") {
      const files = (args as { files?: unknown }).files;
      const resolved = Array.isArray(files) ? files.map((f) => this.resolveAttached(String(f))) : [];
      if (!resolved.length || resolved.some((f) => !f)) return { text: "Refused: you can only work on files the user attached in this chat.", done: false };
      args = { ...(args as object), files: resolved };
    }
    this.d.onState("processing", ACTIONS[call.name as ActionId].title);
    const out = await this.d.executor.propose(call.name, args, "model");
    if (out.status === "done") return { text: out.result.text, done: true };
    if (out.status === "confirm") {
      this.showOutcome(out, "command");
      return { text: "Waiting for the user to confirm in the chat. Don't repeat the request.", done: false };
    }
    return { text: `Not done: ${out.reason}`, done: false };
  }

  private resolveAttached(f: string): string | null {
    for (const a of this.attached) if (a === f || path.basename(a) === f) return a;
    return null;
  }
}
