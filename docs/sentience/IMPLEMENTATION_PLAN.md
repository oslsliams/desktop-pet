# Implementation plan

Branch `kile-2.0`. No rebuild, no framework change: Electron + React + TypeScript, electron-store,
the existing trick engine, the existing Swift helpers. Pure logic in `src/shared/intel/` (tested
in plain Node), main-process wiring in `src/main/intel/`.

## Architecture as built

```
renderer (Chat, Center, Pet badge)  ──fixed preload API──►  main process
                                                            │
  chat text ─► Assistant (src/main/intel/assistant.ts)       │
                 1. route()      src/shared/intel/router.ts  ── deterministic commands
                 2. pocketReply  src/shared/pocket.ts        ── pet commands, chit-chat, timers
                 3. Provider     src/main/intel/providers/*  ── only the brain you picked
                        │ proposed tool calls
                        ▼
               Executor (src/main/intel/executor.ts) ◄── registry src/shared/intel/actions.ts
                 validate ► OS ► permission ► risk ► confirm ► run (timeout) ► verify ► audit
                        │
                 handlers (src/main/intel/host.ts): sysinfo, apps, reminders, memory,
                 workspaces, git status, trick queue, focus
Tricks 2.0: src/shared/trick.ts (schema) + src/main/tricks/runner.ts (same engine) +
            src/shared/intel/workflow.ts (conditions, variables, dry run, schedule)
```

## Decisions (with reasons)

| Decision | Why |
|---|---|
| Deterministic router before any model | "how much battery" must be instant, offline and correct; models can't know it |
| Executor is the only place actions run | One choke point for validation, permissions, confirmation, timeout, audit |
| Confirmation tokens HMAC-bound, single-use, 2-min TTL | Stops parameter swapping and replay, including from a compromised renderer |
| electron-store, separate `kile-assistant.json`, opened on first use | Benchmarked (RESEARCH.md §4); exportable/wipeable on its own; no native deps; launching never reads memories. Reminders sit in the main save because launch must know whether a timer is needed |
| Assistant, providers, voice and Command Center created on first use | Performance: launch does nothing new unless reminders are waiting (see PROGRESS.md performance report) |
| Keys in `secrets.json` via async `safeStorage` | Sync API deprecated in Electron 45; never in the main save or backups |
| `fetch` providers instead of SDKs | No package manager available; one file per provider, easy to swap |
| Tricks 2.0 extends `TrickSchema`, not a second engine | Directive; existing tricks stay valid byte-for-byte |
| Desktop trick steps go through the Executor (source "workflow") | A trick can never do more than you could by typing the command |
| Apple provider is text-only | brain.swift has no tool-calling bridge; tier 1 covers commands. Adding FoundationModels tools is a later step |
| Awareness 0–3 maps onto the old "Comment on what I'm doing" switch | Old saves migrate exactly: on → 2, off → 0 |
| Voice = push-to-talk via native helper, no wake word | Directive; privacy; Web Speech API doesn't work offline in Electron |

## Milestones

| # | Scope | Priority | Key files |
|---|---|---|---|
| 0 | Audit, research, baseline, these docs | P0 | docs/sentience/*, scripts/measure-idle.mjs |
| 1 | Router, providers, registry, executor, permissions, secure keys, settings migration | P0 | src/shared/intel/{actions,router,settings}.ts, src/main/intel/{executor,keys,providers/*}.ts |
| 2 | Character-driven interaction: states, badge, chat cards, source tags | P0 | Pet.tsx, Chat.tsx, styles.css |
| 3 | Desktop actions: open apps, real system info, persistent timers/reminders, file tools in chat, workspaces | P0/P1 | intel/{sysinfo,apps,reminders,host}.ts |
| 4 | Voice: push-to-talk, mic indicator, no recordings | P1 | native/listen.swift, intel/voice.ts |
| 5 | Memory and context: explicit memory, awareness levels, untrusted fencing | P1 | shared/intel/{memory,untrusted}.ts |
| 6 | Tricks 2.0: command/schedule triggers, desktop steps, conditions, variables, dry run, history, NL builder, imports off by default | P1 | shared/trick.ts, shared/parse.ts, tricks/runner.ts, shared/intel/workflow.ts, Teach.tsx |
| 7 | Command Center (10 sections, no dead buttons) | P1 | renderer/src/Center.tsx |
| 8 | Extras: developer mode (read-only git status, notes), action history | P2 | host.ts, Center.tsx |
| 9 | Polish, acceptance scenarios, PRIVACY/README/CHANGELOG drafts, perf comparison | P0 | docs |

Later (not in this branch): node-based workflow editor, wake word (off by default), FoundationModels
tool calling in brain.swift, Windows verification pass, official SDKs once a package manager is available.
