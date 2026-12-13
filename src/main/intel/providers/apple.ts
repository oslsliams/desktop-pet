// Apple's on-device model (Foundation Models, macOS 26 with Apple Intelligence on), through the
// existing native/brain-helper. Wraps src/main/brain.ts in the provider contract.
// The helper keeps its own conversation and is text-only, so this provider takes the latest user
// turn and reports tools: false. Desktop commands still work with it, because the deterministic
// router (tier 1) handles them before any model is asked.
import type { Brain } from "../../brain";
import { ProviderError, type Capabilities, type ChatRequest, type ChatResult, type Provider } from "./types";

export class AppleProvider implements Provider {
  id = "apple" as const;
  label = "Apple on-device model";
  local = true;
  constructor(private brain: Brain) {}

  async detect(): Promise<Capabilities> {
    const st = this.brain.status;
    const reason = st === "unavailable" ? (this.brain.reason === "no-helper" ? "Needs a Mac with macOS 26 and Apple Intelligence." : "Turn on Apple Intelligence in System Settings.") : undefined;
    // "unknown" means not started yet: it's tried on the first question.
    return { available: st !== "unavailable", reason, streaming: true, tools: false, structuredOutput: false, cancellable: false, local: true };
  }

  chat(req: ChatRequest, onText: (t: string) => void): Promise<ChatResult> {
    const last = [...req.turns].reverse().find((t) => t.role === "user");
    if (!last) return Promise.reject(new ProviderError("other", "Nothing to answer."));
    return new Promise((resolve, reject) => {
      let settled = false;
      const finish = (fn: () => void) => {
        if (!settled) (settled = true), fn();
      };
      req.signal.addEventListener("abort", () => finish(() => reject(new ProviderError("cancelled", "Cancelled."))), { once: true });
      void this.brain.ask(last.text, req.system, (ev) => {
        if (settled) return;
        if (ev.kind === "text") return onText(ev.text);
        if (ev.kind === "done") return finish(() => resolve({ text: ev.text, toolCalls: [] }));
        const kind = ev.error === "guardrail" ? "refused" : ev.error === "unavailable" ? "unavailable" : ev.detail === "timeout" ? "timeout" : "other";
        const msg = kind === "refused" ? "Not touching that one." : kind === "unavailable" ? "Apple's on-device model isn't available (turn on Apple Intelligence)." : "My on-device brain glitched.";
        finish(() => reject(new ProviderError(kind, msg)));
      });
    });
  }

  stop() {
    this.brain.stop();
  }
}
