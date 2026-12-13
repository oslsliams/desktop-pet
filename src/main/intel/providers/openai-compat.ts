// Chat Completions-style providers:
//  * LM Studio's local server (http://localhost:1234/v1), on this computer, no key.
//  * OpenAI with YOUR key, only if you opted in to cloud.
// Both speak the same /v1/chat/completions shape (streamed with server-sent events, tools as
// "function" definitions), so one class serves both.
import { ProviderError, bodyOf, fetchWithin, httpError, isLoopbackUrl, readStream, sseEvents, type Capabilities, type ChatRequest, type ChatResult, type ChatTurn, type Provider, type ProviderId, type ToolCall } from "./types";

/** Our turns → chat-completions messages. Pure; tested. */
export function toChatMessages(system: string, turns: ChatTurn[]) {
  const out: Record<string, unknown>[] = [{ role: "system", content: system }];
  for (const t of turns) {
    if (t.role === "user") out.push({ role: "user", content: t.text });
    else if (t.role === "tool") out.push({ role: "tool", tool_call_id: t.toolCallId, content: t.text });
    else
      out.push({
        role: "assistant",
        content: t.text || null,
        ...(t.toolCalls?.length ? { tool_calls: t.toolCalls.map((c) => ({ id: c.id, type: "function", function: { name: c.name, arguments: JSON.stringify(c.args ?? {}) } })) } : {}),
      });
  }
  return out;
}

export class OpenAICompatProvider implements Provider {
  local: boolean;
  constructor(
    public id: Extract<ProviderId, "lmstudio" | "openai">,
    public label: string,
    private baseUrl: () => string,
    private model: () => string,
    private getKey: () => Promise<string | null>,
  ) {
    this.local = id === "lmstudio";
  }

  private base(): string {
    const b = this.baseUrl().replace(/\/+$/, "");
    if (this.local && !isLoopbackUrl(b)) throw new ProviderError("unavailable", "A local server must be on this computer (localhost).");
    return b;
  }

  private async headers(): Promise<Record<string, string>> {
    const h: Record<string, string> = { "content-type": "application/json" };
    if (!this.local) {
      const key = await this.getKey();
      if (!key) throw new ProviderError("auth", "No OpenAI key saved. Add one in Settings → Assistant.");
      h.authorization = `Bearer ${key}`;
    }
    return h;
  }

  async detect(signal?: AbortSignal): Promise<Capabilities> {
    const base: Capabilities = { available: false, streaming: true, tools: true, structuredOutput: true, cancellable: true, local: this.local };
    if (!this.local) {
      const has = !!(await this.getKey());
      // Listing models would send your key before you asked anything: only check it's saved.
      return { ...base, available: has, reason: has ? undefined : "No OpenAI key saved yet." };
    }
    try {
      const res = await fetchWithin(`${this.base()}/models`, { headers: await this.headers() }, 2500, signal);
      if (!res.ok) return { ...base, reason: `LM Studio answered ${res.status}.` };
      const data = (await res.json()) as { data?: { id?: string }[] };
      const models = (data.data ?? []).map((m) => String(m.id ?? "")).filter(Boolean);
      return { ...base, available: models.length > 0, models, reason: models.length ? undefined : "LM Studio is running but no model is loaded." };
    } catch (e) {
      return { ...base, reason: e instanceof ProviderError && e.kind !== "network" ? e.message : "LM Studio's server isn't running (Developer tab → Start server)." };
    }
  }

  async chat(req: ChatRequest, onText: (t: string) => void): Promise<ChatResult> {
    const model = this.model();
    if (!model) throw new ProviderError("unavailable", `Pick a model for ${this.label} in Settings → Assistant.`);
    const res = await fetchWithin(`${this.base()}/chat/completions`, {
      method: "POST",
      headers: await this.headers(),
      body: JSON.stringify({
        model,
        stream: true,
        max_tokens: req.maxTokens ?? 1024,
        messages: toChatMessages(req.system, req.turns),
        ...(req.tools.length ? { tools: req.tools.map((t) => ({ type: "function", function: t })) } : {}),
      }),
    }, this.local ? 120_000 : 30_000, req.signal);
    if (!res.ok) throw httpError(res.status, this.label);
    let text = "";
    let finish = "";
    const calls = new Map<number, { id: string; name: string; args: string }>();
    await readStream(req.signal, async () => {
      for await (const ev of sseEvents(bodyOf(res))) {
        if (ev.data === "[DONE]") break;
        let d: any;
        try {
          d = JSON.parse(ev.data);
        } catch {
          continue;
        }
        if (d.error) throw new ProviderError("other", `${this.label} had a problem mid-answer.`);
        const choice = d.choices?.[0];
        if (!choice) continue;
        const delta = choice.delta ?? {};
        if (typeof delta.content === "string" && delta.content) {
          text += delta.content;
          onText(text);
        }
        for (const tc of delta.tool_calls ?? []) {
          const i = typeof tc.index === "number" ? tc.index : calls.size;
          const cur = calls.get(i) ?? { id: "", name: "", args: "" };
          if (tc.id) cur.id = tc.id;
          if (tc.function?.name) cur.name += tc.function.name;
          if (tc.function?.arguments) cur.args += tc.function.arguments;
          calls.set(i, cur);
        }
        if (choice.finish_reason) finish = choice.finish_reason;
      }
    });
    if (finish === "content_filter") throw new ProviderError("refused", "The model declined to answer that.");
    const toolCalls: ToolCall[] = finish === "length" ? [] : [...calls.values()].filter((c) => c.name).map((c, i) => {
      let args: unknown = { __invalid: true };
      try {
        args = JSON.parse(c.args || "{}");
      } catch {
        /* stays invalid: the Executor refuses it */
      }
      return { id: c.id || `call_${i}`, name: c.name, args };
    });
    return { text, toolCalls };
  }
}
