// Optional cloud provider: Anthropic's Messages API with YOUR key (Settings → Assistant).
// Only used when you switched cloud on, picked Anthropic and saved a key. Never a silent fallback.
// Raw HTTPS (fetch + server-sent events). The official @anthropic-ai/sdk is the preferred client;
// it wasn't added because this build environment had no package manager to install it (see
// docs/sentience/PROVIDER_COMPARISON.md). The request shape follows the API reference for
// anthropic-version 2026-10-21.
import { ProviderError, bodyOf, fetchWithin, httpError, readStream, sseEvents, type Capabilities, type ChatRequest, type ChatResult, type ChatTurn, type Provider, type ToolCall } from "./types";

export const ANTHROPIC_MODELS = ["claude-opus-5-5", "claude-sonnet-5-5", "claude-haiku-5-5"] as const;
const URL_MESSAGES = "https://api.anthropic.com/v1/messages";
const VERSION = "2026-10-21";

type Block = { type: string; [k: string]: unknown };

/** Our chat turns → Messages API messages. Pure; tested. */
export function toAnthropicMessages(turns: ChatTurn[]): { role: "user" | "assistant"; content: Block[] }[] {
  const out: { role: "user" | "assistant"; content: Block[] }[] = [];
  const push = (role: "user" | "assistant", blocks: Block[]) => {
    const last = out[out.length - 1];
    if (last && last.role === role) last.content.push(...blocks);
    else out.push({ role, content: blocks });
  };
  for (const t of turns) {
    if (t.role === "user") push("user", [{ type: "text", text: t.text || "…" }]);
    else if (t.role === "tool") push("user", [{ type: "tool_result", tool_use_id: t.toolCallId, content: t.text }]);
    else if (Array.isArray(t.raw)) push("assistant", t.raw as Block[]); // thinking/fallback blocks go back unchanged
    else {
      const blocks: Block[] = t.text ? [{ type: "text", text: t.text }] : [];
      for (const c of t.toolCalls ?? []) blocks.push({ type: "tool_use", id: c.id, name: c.name, input: c.args ?? {} });
      if (blocks.length) push("assistant", blocks);
    }
  }
  return out;
}

export class AnthropicProvider implements Provider {
  id = "anthropic" as const;
  label = "Anthropic (your key)";
  local = false;

  constructor(private getKey: () => Promise<string | null>, private model: () => string) {}

  async detect(): Promise<Capabilities> {
    const has = !!(await this.getKey());
    // No network call here: checking would send your key somewhere before you asked anything.
    return { available: has, reason: has ? undefined : "No Anthropic key saved yet.", streaming: true, tools: true, structuredOutput: true, cancellable: true, local: false, models: [...ANTHROPIC_MODELS] };
  }

  async chat(req: ChatRequest, onText: (t: string) => void): Promise<ChatResult> {
    const key = await this.getKey();
    if (!key) throw new ProviderError("auth", "No Anthropic key saved. Add one in Settings → Assistant.");
    const body = {
      model: this.model() || ANTHROPIC_MODELS[0],
      max_tokens: req.maxTokens ?? 4096,
      system: req.system,
      messages: toAnthropicMessages(req.turns),
      tools: req.tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.parameters })),
      output_config: { effort: "low" }, // a desktop companion's chat: quick answers
      fallbacks: "default", // server-side fallback if a policy classifier declines
      stream: true,
    };
    const res = await fetchWithin(URL_MESSAGES, {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": key, "anthropic-version": VERSION, "anthropic-beta": "server-side-fallback-2026-07-01" },
      body: JSON.stringify(body),
    }, 30_000, req.signal);
    if (!res.ok) throw httpError(res.status, "Anthropic");

    const blocks: Block[] = [];
    const partial = new Map<number, string>();
    let text = "";
    let stop = "";
    await readStream(req.signal, async () => {
      for await (const ev of sseEvents(bodyOf(res))) {
        let d: any;
        try {
          d = JSON.parse(ev.data);
        } catch {
          continue;
        }
        if (d.type === "error") throw new ProviderError(d.error?.type === "overloaded_error" ? "unavailable" : "other", "Anthropic had a problem mid-answer.");
        if (d.type === "content_block_start") blocks[d.index] = { ...d.content_block };
        else if (d.type === "content_block_delta") {
          const b = blocks[d.index];
          if (!b) continue;
          const delta = d.delta ?? {};
          if (delta.type === "text_delta") {
            b.text = String(b.text ?? "") + delta.text;
            text += delta.text;
            onText(text);
          } else if (delta.type === "thinking_delta") b.thinking = String(b.thinking ?? "") + delta.thinking;
          else if (delta.type === "signature_delta") b.signature = delta.signature;
          else if (delta.type === "input_json_delta") partial.set(d.index, (partial.get(d.index) ?? "") + delta.partial_json);
        } else if (d.type === "content_block_stop") {
          const b = blocks[d.index];
          if (b?.type === "tool_use" && partial.has(d.index)) {
            try {
              b.input = JSON.parse(partial.get(d.index) || "{}");
            } catch {
              b.input = { __invalid: true }; // fails schema validation in the Executor: never runs
            }
          }
        } else if (d.type === "message_delta") stop = d.delta?.stop_reason ?? stop;
      }
    });
    if (stop === "refusal") throw new ProviderError("refused", "The model declined to answer that.");
    const toolCalls: ToolCall[] = blocks.filter((b) => b?.type === "tool_use").map((b) => ({ id: String(b.id), name: String(b.name), args: b.input }));
    // A tool call cut off by the length limit may be incomplete: don't offer to run it.
    return { text, toolCalls: stop === "max_tokens" ? [] : toolCalls, raw: blocks.filter(Boolean) };
  }
}
