# Provider comparison (tier 3 brains)

As of 2026-12-12. Tier 1 (commands) and tier 2 (pocket brain) need no provider and always work.

| | Apple on-device | Ollama | LM Studio | Anthropic (your key) | OpenAI (your key) |
|---|---|---|---|---|---|
| Where it runs | This Mac | This computer | This computer | Cloud | Cloud |
| Needs | macOS 26 + Apple Intelligence on | Ollama installed and running, a model pulled **by you** | LM Studio server started, a model loaded **by you** | Your API key + your yes in Settings | Your API key + your yes in Settings |
| Cost | Free | Free | Free | Paid per token (your account) | Paid per token (your account) |
| Kile's client | `native/brain-helper` (existing, JSON lines) | `fetch` → `POST /api/chat` (NDJSON) | `fetch` → `POST /v1/chat/completions` (SSE) | `fetch` → `POST /v1/messages` (SSE), `anthropic-version: 2026-10-21` | same client as LM Studio, base `https://api.openai.com/v1` |
| Streaming | Yes | Yes | Yes | Yes | Yes |
| Tool calls (Kile actions) | **No** in Kile 2.0 (helper is text-only; commands still work through tier 1) | Yes (model-dependent) | Yes (model-dependent) | Yes | Yes |
| Cancellation | Answer is dropped (helper can't stop mid-generation) | Yes (HTTP abort) | Yes | Yes | Yes |
| Capability detection | Helper reports availability on start | `GET /api/tags` (models) | `GET /v1/models` | Key saved? (no network call until you ask something) | Key saved? (same) |
| Model choice | System model | Picked from detected list | Picked from detected list | `claude-opus-5-5` default; `claude-sonnet-5-5`, `claude-haiku-5-5` offered | Typed by you (current model names weren't verified, so none is hardcoded) |
| Verified here | **Yes**: answered in the smoke test on this Mac | Faked HTTP streams in tests; **live server not tested** | Faked streams; **live server not tested** | Faked streams; **live API not tested (no paid key used)** | Faked streams; **live API not tested** |

## Rules every provider follows

- **Only the brain you picked answers.** If it's down (server not running, no key, rate-limited), Kile
  says so in plain words and keeps doing commands and pocket answers. There is **no silent fallback**,
  least of all to the cloud.
- **Cloud needs a fresh yes.** Choosing Anthropic or OpenAI requires ticking a consent box that says
  what is sent (your messages, the relevant memories, the activity category if awareness is on, and
  file contents only at awareness 3 when you attach them). Switching away and back asks again.
- **Local means local.** Ollama/LM Studio URLs must be `localhost`, `127.0.0.1` or `[::1]`; anything else
  is refused both when saving Settings and when sending.
- **Keys** live only in the main process, encrypted with `safeStorage` (async API), in `secrets.json`.
  The renderer can set or remove a key and learn whether one is set, nothing more. Keys are never
  logged, exported, backed up or put in a prompt.
- **Nothing is downloaded or started for you.** Kile never pulls a model or launches a model server.
- **Tool calls are proposals.** Arguments arrive as JSON, get validated against the action's Zod
  schema by the Executor, and anything beyond read-only needs your yes. A tool call truncated by the
  length limit is dropped, never run.

## Why `fetch` and not the official SDKs

The Anthropic TypeScript SDK (`@anthropic-ai/sdk`) is the preferred client for the Anthropic
provider: typed events, retries, typed errors. This build environment had **no package manager**
(no npm), so no dependency could be added. The provider is a small `fetch` + SSE client
(`src/main/intel/providers/anthropic.ts`) that follows the documented request and event shapes and
is covered by tests with recorded event streams. Swapping in the SDK later touches that one file.

## Anthropic specifics implemented

- Model default `claude-opus-5-5`; `output_config.effort: "low"` (a desktop companion's chat).
- No `temperature`/`top_p`/`top_k` (rejected by current models), no `thinking` parameter (Opus 5.5 is always adaptive).
- Thinking and fallback blocks from earlier turns are sent back unchanged (`raw` on assistant turns).
- `stop_reason: "refusal"` → friendly "declined" message; `max_tokens` with a tool call → the call is dropped.
- Server-side fallback opted in (`fallbacks: "default"`, beta header `server-side-fallback-2026-07-01`).
