# Research: Kile 2.0 ("Project Sentience")

Researched 2026-12-12. Every claim that shaped a design decision is listed with its source. Web
results were read as search-result summaries; where a page wasn't opened directly that is said.

## 1. Repo audit (Milestone 0)

| Item | Finding |
|---|---|
| Version | 0.14.2 (`package.json`), branch `main` at `2da7e65` |
| Working tree | Clean except an untracked `scripts/thumbnail.ts` (not ours; it fails `tsc` with "Cannot find namespace 'sharp'"; left untouched) |
| Tests | `npm test` → **16 files, 129 tests, all passing** (run with Electron's bundled Node 24 because no system Node/npm exists on this machine) |
| Structure | `src/main` (Electron main: index.ts 2249 lines, actions/, tricks/, play/), `src/shared` (pure logic: pocket.ts, parse.ts, trick.ts, activity.ts, bond.ts…), `src/renderer` (React views per window), `src/preload` (fixed IPC bridge), `native/` (Swift helpers: brain.swift, windows.swift) |
| Storage | electron-store JSON (`desktop-pet.json`) with an in-memory cache; settings merged shallowly over defaults |
| Chat | pocket brain (rule-based) → Apple Foundation Models helper (`native/brain.swift`, JSON lines over stdio, exits after idle) |
| Network | GitHub releases (updater) and opt-in Aptabase only |
| CI | `.github/workflows/release.yml` builds Mac (arm64 + x64) and Windows installers and **publishes a GitHub Release when `package.json` changes on `main`**. Consequence: the version number must not be bumped on `main` without the user's OK. Kile 2.0 work stays on branch `kile-2.0`. |
| Docs | README, PRIVACY.md (lists every network use), CHANGELOG, DESIGN.md; CLAUDE.md, footage/, marketing/ are gitignored |

## 2. Performance baseline

Measured with `scripts/measure-idle.mjs` (added): the built app runs from a throwaway profile, the
script waits 15 s for start-up, then sums CPU time over the app's whole process tree for 60 s.
Update checks, browser-tab reading and the stats prompt are off so they don't add noise.

| Run | Date | Host | Avg CPU (all processes) | Peak RSS | Processes |
|---|---|---|---|---|---|
| 0.14.2 baseline (walking on) | 2026-12-12 | macOS 26.6, Apple silicon | **6.36 %** | **377 MB** | 3 |

One 60-second sample; the pet walks on his own, so runs vary. The script was later extended with
startup time and a parkour mode, and 0.14.2 was re-measured side by side with 2.0: see the
performance report in PROGRESS.md.

## 3. Platform and API facts used

| Topic | Fact (as found) | Source |
|---|---|---|
| Apple Foundation Models | `SystemLanguageModel` (macOS 26+); check `availability` and fall back gracefully; guided generation with `@Generable` uses constrained decoding; tool calling supported. Model updates with the OS (forum reports of behaviour changes in 26.4, anecdotal). | [Apple docs: FoundationModels](https://developer.apple.com/documentation/foundationmodels), [SystemLanguageModel](https://developer.apple.com/documentation/foundationmodels/systemlanguagemodel), [WWDC25 session 286](https://developer.apple.com/videos/play/wwdc2025/286/), [Apple forums](https://developer.apple.com/forums/topics/machine-learning-and-ai/machine-learning-and-ai-foundation-models) |
| On-device speech (Mac) | `SpeechAnalyzer` + `SpeechTranscriber` (macOS 26+) run fully on device with system-managed models; successor to `SFSpeechRecognizer`. No Web Speech API surface. | [Apple docs: SpeechAnalyzer](https://developer.apple.com/documentation/speech/speechanalyzer), [WWDC25 session 277](https://developer.apple.com/videos/play/wwdc2025/277/), [addpipe blog](https://blog.addpipe.com/apple-speechanalyzer-api/) |
| Speech (Windows) | `System.Speech` (desktop, works offline, usable from PowerShell, `DictationGrammar`); `Windows.Media.SpeechRecognition` needs package identity, so not usable from an unpackaged helper. Quality of System.Speech is reported as weaker (one developer's opinion). | [System.Speech.Recognition](https://learn.microsoft.com/dotnet/api/system.speech.recognition), [Windows.Media.SpeechRecognition](https://learn.microsoft.com/uwp/api/windows.media.speechrecognition), [Rick Strahl, 2025](https://weblog.west-wind.com/posts/2025/Mar/24/Using-WindowsMedia-SpeechRecognition-in-WPF) |
| Electron `safeStorage` | In Electron 45 the sync `encryptString`/`decryptString`/`isEncryptionAvailable` are **deprecated**; use `isAsyncEncryptionAvailable`, `encryptStringAsync`, `decryptStringAsync` (returns `{ result, shouldReEncrypt }`). Mac uses Keychain; consistent behaviour needs a signed app. Verified in `node_modules/electron/electron.d.ts` (45.6.1). | [Electron safeStorage](https://www.electronjs.org/docs/latest/api/safe-storage) |
| Ollama | `POST /api/chat` streams NDJSON by default, takes `tools`; `GET /api/tags` lists models; default port 11434. Exact streamed tool-call chunk shape not confirmed from the page (implemented defensively). | [docs.ollama.com/api/chat](https://docs.ollama.com/api/chat.md), [api.md](https://raw.githubusercontent.com/ollama/ollama/v0.33.3/docs/api.md) |
| LM Studio | OpenAI-compatible server at `http://localhost:1234/v1` with `/v1/models`, `/v1/chat/completions` (tools supported). Known quirk: always returns `tool_calls: []`. | [LM Studio OpenAI compat](https://lmstudio.ai/docs/developer/openai-compat), [tools](https://lmstudio.ai/docs/developer/openai-compat/tools), [opencode issue 4255](https://github.com/anomalyco/opencode/issues/4255) |
| Anthropic Messages API | `POST https://api.anthropic.com/v1/messages`, headers `x-api-key`, `anthropic-version: 2026-10-21`; SSE events `message_start`, `content_block_start/delta/stop`, `message_delta`, `message_stop`; deltas `text_delta`, `input_json_delta`, `thinking_delta`, `signature_delta`. Current models `claude-opus-5-5` (default), `claude-sonnet-5-5`, `claude-haiku-5-5`. On Opus 5.5 thinking is always on, effort is the control (default `medium`), sampling parameters are rejected, thinking blocks must be passed back unchanged, `stop_reason: "refusal"` must be handled; server-side `fallbacks: "default"` (beta `server-side-fallback-2026-07-01`) recommended. | Claude API reference (bundled `claude-api` skill, model table cached 2026-11-03) |
| OpenAI | Responses API is the current recommended API with typed streaming events; Chat Completions remains supported and is what LM Studio implements, so one client covers both. Current model names were **not** verified, so Kile doesn't hardcode one: you type or pick it. | [OpenAI function calling](https://developers.openai.com/api/docs/guides/function-calling), [streaming](https://developers.openai.com/api/docs/guides/streaming-responses.md) |
| Prompt injection | OWASP LLM Top 10 2025: LLM01 prompt injection (direct and indirect via documents), LLM06 excessive agency (too much functionality, permission or autonomy; mitigate with least privilege and human approval). 2026 list ranks differ across sources (not relied on). | [HackerOne summary](https://www.hackerone.com/ai/owasp-top-10-llms-2025), [CSO Online](https://www.csoonline.com/article/3698533/owasp-lists-10-most-critical-large-language-model-vulnerabilities.html) |
| macOS running apps | `lsappinfo list` lists apps with `type="Foreground"` and bundle paths without extra permissions (checked on this Mac). Used for "save my open apps as a workspace" and to verify an app launch. | Local check, 2026-12-12 |

## 4. Storage decision (memory, reminders, workspaces)

Benchmarked 2026-12-12 on this Mac with Electron's Node 24.23 (`node:sqlite` is available there):

| 300 memories (the cap) | JSON (electron-store style, atomic write) | node:sqlite |
|---|---|---|
| Write everything | 0.17 ms | 0.52 ms (upsert all in one transaction) |
| Read everything | 0.05 ms | 0.11 ms |
| Size on disk | 80 KB | (not compared) |

**Decision: electron-store**, in a separate file `kile-assistant.json`. At this size JSON is faster,
human-readable (good for "viewable/exportable"), has no schema migrations, and adds no native
module to package for two OSes. Revisit if memory ever needs full-text search over thousands of
items or embeddings.

## 5. Environment limits found (honesty)

- No `npm` on this machine: no new packages could be installed. The Anthropic provider therefore uses
  `fetch` instead of the official `@anthropic-ai/sdk` (see PROVIDER_COMPARISON.md). Tests and builds
  run with `ELECTRON_RUN_AS_NODE=1` and Electron's bundled Node.
- Only macOS hardware is available. Everything Windows-specific is written from Microsoft's docs and
  marked **unverified** until run on Windows.
- No paid API keys were used. The cloud providers are tested against recorded/faked HTTP streams
  only: **unverified against the live services**.
