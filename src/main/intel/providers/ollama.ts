// Optional local provider: an Ollama server you installed and run yourself
// (http://127.0.0.1:11434). Kile never downloads or starts models: it only talks to a server
// that's already there, on this computer.
import { ProviderError, bodyOf, fetchWithin, httpError, isLoopbackUrl, ndjson, readStream, type Capabilities, type ChatRequest, type ChatResult, type ChatTurn, type Provider, type ToolCall } from "./types";

/** Our turns → Ollama /api/chat messages. Pure; tested. */
export function toOllamaMessages(system: string, turns: ChatTurn[]) {
  const out: Record<string, unknown>[] = [{ role: "system", content: system }];
  for (const t of turns) {
    if (t.role === "user") out.push({ role: "user", content: t.text });
    else if (t.role === "tool") out.push({ role: "tool", content: t.text, ...(t.toolName ? { tool_name: t.toolName } : {}) });
    else out.push({ role: "assistant", content: t.text, ...(t.toolCalls?.length ? { tool_calls: t.toolCalls.map((c) => ({ function: { name: c.name, arguments: c.args ?? {} } })) } : {}) });
  }
  return out;
}

export class OllamaProvider implements Provider {
  id = "ollama" as const;
  label = "Ollama (on this computer)";
  local = true;
  constructor(private baseUrl: () => string, private model: () => string) {}

  private base(): string {
    const b = this.baseUrl().replace(/\/+$/, "");
    if (!isLoopbackUrl(b)) throw new ProviderError("unavailable", "A local server must be on this computer (localhost).");
    return b;
  }

  async detect(signal?: AbortSignal): Promise<Capabilities> {
    const base: Capabilities = { available: false, streaming: true, tools: true, structuredOutput: true, cancellable: true, local: true };
    try {
      const res = await fetchWithin(`${this.base()}/api/tags`, {}, 2500, signal);
      if (!res.ok) return { ...base, reason: `Ollama answered ${res.status}.` };
      const data = (await res.json()) as { models?: { name?: string }[] };
      const models = (data.models ?? []).map((m) => String(m.name ?? "")).filter(Boolean);
      return { ...base, available: models.length > 0, models, reason: models.length ? undefined : "Ollama is running but has no models. Pull one yourself (e.g. `ollama pull llama3.2`)." };
    } catch (e) {
      return { ...base, reason: e instanceof ProviderError && e.kind !== "network" ? e.message : "Ollama isn't running on this computer." };
    }
  }

  async chat(req: ChatRequest, onText: (t: string) => void): Promise<ChatResult> {
    const model = this.model();
    if (!model) throw new ProviderError("unavailable", "Pick an Ollama model in Settings → Assistant.");
    const res = await fetchWithin(`${this.base()}/api/chat`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        model,
        stream: true,
        messages: toOllamaMessages(req.system, req.turns),
        ...(req.tools.length ? { tools: req.tools.map((t) => ({ type: "function", function: t })) } : {}),
        options: { num_predict: req.maxTokens ?? 1024 },
      }),
    }, 120_000, req.signal); // a local model may need a while to load into memory
    if (!res.ok) throw httpError(res.status, "Ollama");
    let text = "";
    const toolCalls: ToolCall[] = [];
    await readStream(req.signal, async () => {
      for await (const raw of ndjson(bodyOf(res))) {
        const d = raw as { error?: string; message?: { content?: string; tool_calls?: { function?: { name?: string; arguments?: unknown } }[] }; done?: boolean };
        if (d.error) throw new ProviderError("other", "Ollama had a problem mid-answer.");
        if (d.message?.content) {
          text += d.message.content;
          onText(text);
        }
        for (const tc of d.message?.tool_calls ?? []) {
          if (tc.function?.name) toolCalls.push({ id: `ollama_${toolCalls.length}`, name: tc.function.name, args: tc.function.arguments ?? {} });
        }
        if (d.done) break;
      }
    });
    return { text, toolCalls };
  }
}
