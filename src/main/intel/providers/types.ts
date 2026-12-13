// The contract every model provider implements: Apple's on-device model, a local Ollama or
// LM Studio server, or (only if you opt in with your own key) Anthropic or OpenAI.
// Providers only produce text and *proposed* tool calls. They never run anything: tool calls go
// to the Executor, which validates and asks you first where needed.

export type ProviderId = "apple" | "ollama" | "lmstudio" | "anthropic" | "openai";

export interface ToolCall { id: string; name: string; args: unknown }
export interface ToolDef { name: string; description: string; parameters: Record<string, unknown> }

export interface ChatTurn {
  role: "user" | "assistant" | "tool";
  text: string;
  /** Assistant turns: the tool calls it proposed. */
  toolCalls?: ToolCall[];
  /** Tool turns: which call this answers. */
  toolCallId?: string;
  toolName?: string;
  /** Provider-specific blocks that must be sent back unchanged (e.g. Anthropic thinking blocks). */
  raw?: unknown;
}

export interface ChatRequest {
  system: string;
  turns: ChatTurn[];
  tools: ToolDef[];
  signal: AbortSignal;
  maxTokens?: number;
}

export interface ChatResult { text: string; toolCalls: ToolCall[]; raw?: unknown }

export interface Capabilities {
  available: boolean;
  /** Why not, in plain words ("Ollama isn't running", "no key set"). */
  reason?: string;
  streaming: boolean;
  tools: boolean;
  structuredOutput: boolean;
  cancellable: boolean;
  /** Runs on this computer (nothing leaves it). */
  local: boolean;
  models?: string[];
}

export type ProviderErrorKind = "unavailable" | "auth" | "rate" | "network" | "timeout" | "cancelled" | "refused" | "bad-response" | "other";
export class ProviderError extends Error {
  constructor(public kind: ProviderErrorKind, message: string) {
    super(message);
  }
}

export interface Provider {
  id: ProviderId;
  label: string;
  local: boolean;
  detect(signal?: AbortSignal): Promise<Capabilities>;
  /** Streams text through onText (the whole text so far), resolves with the final answer. */
  chat(req: ChatRequest, onText: (textSoFar: string) => void): Promise<ChatResult>;
  /** Free any resources (helper processes) now. */
  stop?(): void;
}

/** Only loopback addresses for "local" servers: a local model must really be local. */
export function isLoopbackUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    return (u.protocol === "http:" || u.protocol === "https:") && ["localhost", "127.0.0.1", "[::1]", "::1"].includes(u.hostname) && !u.username && !u.password;
  } catch {
    return false;
  }
}

/**
 * fetch with a deadline for the first response and the caller's cancel signal (which keeps
 * working while the body streams). Maps failures to ProviderError.
 */
export async function fetchWithin(url: string, init: RequestInit, ms: number, signal?: AbortSignal): Promise<Response> {
  const ctl = new AbortController();
  if (signal?.aborted) throw new ProviderError("cancelled", "Cancelled.");
  signal?.addEventListener("abort", () => ctl.abort(), { once: true });
  const timer = setTimeout(() => ctl.abort(new Error("timeout")), ms);
  try {
    return await fetch(url, { ...init, signal: ctl.signal });
  } catch {
    if (signal?.aborted) throw new ProviderError("cancelled", "Cancelled.");
    if (ctl.signal.aborted) throw new ProviderError("timeout", "It took too long to answer.");
    throw new ProviderError("network", "Couldn't reach it.");
  } finally {
    clearTimeout(timer);
  }
}

/** Reading a streamed body: a cancel or dropped connection becomes a ProviderError. */
export async function readStream<T>(signal: AbortSignal, read: () => Promise<T>): Promise<T> {
  try {
    return await read();
  } catch (e) {
    if (e instanceof ProviderError) throw e;
    if (signal.aborted) throw new ProviderError("cancelled", "Cancelled.");
    throw new ProviderError("network", "The connection dropped mid-answer.");
  }
}

export function httpError(status: number, who: string): ProviderError {
  if (status === 401 || status === 403) return new ProviderError("auth", `${who} didn't accept the key. Check it in Settings → Assistant.`);
  if (status === 404) return new ProviderError("unavailable", `${who} doesn't have that model.`);
  if (status === 429) return new ProviderError("rate", `${who} says slow down (rate limit or no credit left).`);
  if (status >= 500) return new ProviderError("unavailable", `${who} is having trouble right now.`);
  return new ProviderError("other", `${who} answered with an error (${status}).`);
}

/** Splits a byte stream into server-sent events. Pure over its input; tested. */
export async function* sseEvents(body: AsyncIterable<Uint8Array>): AsyncGenerator<{ event: string; data: string }> {
  const dec = new TextDecoder();
  let buf = "";
  let event = "message";
  let data: string[] = [];
  for await (const chunk of body) {
    buf += dec.decode(chunk, { stream: true });
    let nl: number;
    while ((nl = buf.search(/\r?\n/)) >= 0) {
      const line = buf.slice(0, nl);
      buf = buf.slice(nl + (buf[nl] === "\r" ? 2 : 1));
      if (line === "") {
        if (data.length) yield { event, data: data.join("\n") };
        event = "message";
        data = [];
      } else if (line.startsWith(":")) continue;
      else {
        const i = line.indexOf(":");
        const field = i < 0 ? line : line.slice(0, i);
        const value = i < 0 ? "" : line.slice(i + 1).replace(/^ /, "");
        if (field === "event") event = value;
        else if (field === "data") data.push(value);
      }
    }
  }
  if (data.length) yield { event, data: data.join("\n") };
}

/** Splits a byte stream into JSON lines (Ollama). */
export async function* ndjson(body: AsyncIterable<Uint8Array>): AsyncGenerator<unknown> {
  const dec = new TextDecoder();
  let buf = "";
  for await (const chunk of body) {
    buf += dec.decode(chunk, { stream: true });
    let nl: number;
    while ((nl = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (line) {
        try {
          yield JSON.parse(line);
        } catch {
          /* skip a broken line */
        }
      }
    }
  }
  if (buf.trim()) {
    try {
      yield JSON.parse(buf);
    } catch {
      /* ignore */
    }
  }
}

/** Response body as an async iterable of bytes (works for fetch and for test fakes). */
export function bodyOf(res: Response): AsyncIterable<Uint8Array> {
  if (!res.body) throw new ProviderError("bad-response", "Empty answer.");
  return res.body as unknown as AsyncIterable<Uint8Array>;
}
