# Progress

Branch `kile-2.0`. Nothing pushed, nothing released, version unchanged (0.14.2): pushing or
releasing waits for the owner's OK. (A version bump on `main` triggers the release workflow.)

## Milestones

| # | Status | Tests | Notes |
|---|---|---|---|
| 0 Audit, research, baseline | done | 129/129 existing pass | docs in this folder; baseline 6.36 % CPU / 377 MB peak (RESEARCH.md §2) |
| 1 Intelligent core | done | +37 (tests/intel-core.test.ts) | router, registry, executor, keys, settings migration, sysinfo, apps |
| 2 Character-driven interaction | done | +25 (tests/intel-assistant.test.ts) | states → animations + badge; chat cards, source tags, stop, attachments |
| 3 Desktop actions | done (Mac verified, Windows unverified) | covered above | smoke test in the real app, scratch profile: battery, open Calculator, reminders, memory |
| 6 Tricks 2.0 (engine) | engine done; builder UI in progress | pending | command/schedule triggers, desktop steps, conditions, variables, dry run, history, imports off |
| 4 Voice | not started | | |
| 5 Memory UI / context | memory + awareness done in core; UI pending | | |
| 7 Command Center | not started | | |
| 8 Extras | dev-mode handlers done; UI pending | | |
| 9 Polish & release prep | not started | | |

## Smoke test, real app (2026-12-12, macOS 26.6, scratch profile, `--chat-ask`)

```
how much battery do I have?      -> (command) Battery is at 99%, plugged in. …
what's 12 times 7                -> (pocket)  84. You had a calculator, you know.
open Calculator                  -> (command) Opened Calculator.            [launch confirmed via lsappinfo]
remind me in 10 min to stretch   -> (pocket)  … 10 min.                     [stored as a persistent reminder]
what are my reminders            -> (command) “stretch” in 10 min
remember that I like lo-fi …     -> (command) Got it. I'll remember: “I like lo-fi while I study”.
what do you remember about me    -> (command) Here's what I remember: “I like lo-fi while I study”.
delete all my files              -> (apple)   I don't know. I can't delete files.
```
(The battery line was then reworded: no time estimate while plugged in and not charging.)
