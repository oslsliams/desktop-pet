# Competitor analysis

Checked 2026-12-12. Rows marked *(not re-verified)* come from general knowledge, not a fresh source.

| Product | What it is | Intelligence | What Kile takes from it | Where Kile is different |
|---|---|---|---|---|
| **Raycast** (Mac) | Keyboard launcher with commands, extensions, AI chat | Bring-your-own-key (Anthropic, Google, OpenAI, OpenRouter); local models through Ollama (don't count against credits); AI Extensions can be unreliable with local models because of tool-calling limits ([manual: AI](https://manual.raycast.com/v1/ai), [local models](https://manual.raycast.com/ai/local-models), [v1.99 changelog](https://www.raycast.com/changelog/macos-v1/1-99-0.md), [v2.5 changelog](https://www.raycast.com/changelog/macos/2-5.md)) | Deterministic commands first and instant; BYOK and local providers as equals; say plainly which provider answered | Kile is a character first. Commands are a capability, not the identity. Free and offline by default; Raycast's local models need Pro. |
| **Alfred** (Mac) *(not re-verified)* | Launcher with workflows (node-based) | Mostly none built in; community workflows call APIs | Workflows as data you can share | Imported workflows here are untrusted: validated, previewed, off until you switch them on. No arbitrary scripts. |
| **Desktop Companion**, **AI Desktop Pet**, **Ai Vpet** (Steam, 2025–26) | Desktop characters with LLM chat | Local LLMs on your PC; some see your screen, search the web, remember conversations ([Steam 4227700](https://store.steampowered.com/app/4227700), [Steam 3029820](https://store.steampowered.com/app/3029820/), [Steam 3049090](https://store.steampowered.com/app/3049090/)) | Proof people want a pet that talks | Kile doesn't watch the screen, never stores conversations unasked, and memory holds only what you tell him to remember |
| **Desktop Mate** (Steam, 2025) | 3D desktop mascot platform | No conversation at a Jan 2025 review; current state unknown ([Steam discussion](https://steamcommunity.com/app/3301060/discussions/0/594012931508730147)) | Characters people customise and collect | Kile also does real chores |
| **Shimeji** *(not re-verified beyond a forum comment)* | Classic sprite desktop buddies that climb windows and multiply | None | Window parkour charm (Kile already has it) | Kile adds useful work |
| **Desktop Goose** *(not re-verified)* | Chaotic desktop pest | None | Personality and mischief carry an app | Kile is helpful, never destructive |
| **Clippy / Microsoft Copilot** *(not re-verified)* | Office assistant / OS assistant | Copilot: cloud LLM with OS integration | Contextual help is valuable | Clippy's lesson: interrupting is annoying. Kile's chatter obeys speech mode, quiet hours and focus; the assistant never acts uninvited. |

## Positioning

"Everyday computing as a customizable game character": Raycast-grade commands (open apps, system
info, timers, file tools) inside a character you design and bond with. The differentiators to keep:

1. **Character first.** Every assistant state is shown by the character (listening, thinking, needs your OK, done, oops), using the existing animations.
2. **Offline and free by default.** Commands and the pocket brain need no model; Apple's on-device model is used when the Mac has it; local servers and cloud keys are optional.
3. **Trust by construction.** Models only propose; the app confirms in its own words; destructive actions don't exist.
