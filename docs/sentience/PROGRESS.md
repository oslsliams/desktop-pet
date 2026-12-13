# Progress

Branch `kile-2.0`, based on `main` at `2da7e65` (0.14.2). **Nothing pushed, nothing released, version
unchanged**: pushing or releasing waits for the owner's OK. (A version bump on `main` triggers the
release workflow, see RESEARCH.md §1.)

Environment used: macOS 26.6 on Apple silicon, Electron 45.6.1 (its bundled Node 24.23 runs the
tests and scripts because no system Node/npm exists here). No Windows machine, no signing
secrets, no paid API keys.

## Milestones

| # | Scope | Status |
|---|---|---|
| 0 | Audit, research, baseline, docs | **done**. 129/129 existing tests passed before any change |
| 1 | Router, providers, action registry, executor, permissions, secure keys, settings migration | **done** |
| 2 | Character-driven interaction (states → animations + badge, chat cards, source tags, stop) | **done** |
| 3 | Desktop actions: open apps, real system info, persistent timers/reminders, file tools in chat, workspaces | **done** on Mac (verified); Windows paths **unverified** |
| 4 | Voice: push-to-talk, mic indicator, no recordings | **built**; helper compiles and its handshake works here; protocol unit-tested. End-to-end speech **unverified** (needs a person, a mic and a packaged build) |
| 5 | Memory and context (explicit memory, awareness 0–3, untrusted fencing) | **done** |
| 6 | Tricks 2.0 (say-it/scheduled triggers, desktop steps, conditions, variables, dry run, history, NL builder, imports off) | **done** |
| 7 | Command Center (10 sections) | **done**, 41 automated click-through checks pass |
| 8 | Extras: developer mode (read-only git status, notes), action history | **done** |
| 9 | Polish, acceptance, docs, perf | **done** (this file); README, PRIVACY, CHANGELOG updated as drafts for 2.0 |

Commits on `kile-2.0`: `47c07e5` (M0–3), `50a2dc6` (M6), `a6d7461` (M4/5/7/8), `811846a` (M9), `21ebbb8` (performance pass), plus the final docs commit.

## Tests

| Suite | Tests |
|---|---|
| Existing 0.14 suites (16 files) | 129, all still passing, unchanged |
| `tests/intel-core.test.ts`: router, registry, executor (confirm replay, parameter swap, expiry, D refusal, permissions, rate limit, timeout), keys, settings migration, sysinfo parsers, app matching | 37 |
| `tests/intel-assistant.test.ts`: SSE/NDJSON parsing, Anthropic/OpenAI-compat/Ollama providers with recorded streams, cancellation, outages, three tiers, history order, pet commands, prompt injection, file safety | 27 |
| `tests/tricks2.test.ts`: schema regression, malicious imports, NL builder, conditions, variables, dry run, schedule, engine | 17 |
| `tests/intel-extra.test.ts`: push-to-talk protocol, memory rules, persistent reminders, 0.14.2 save migration | 13 |
| **Total** | **223 passing** |

`tsc --noEmit` is clean except the pre-existing untracked `scripts/thumbnail.ts` (not ours).

## Acceptance scenarios (real app, `scripts/acceptance.mjs`, 2026-12-12)

| # | Scenario | Result |
|---|---|---|
| 1 | Offline launch works | **pass**: starts and answers; `lsof` shows no outbound TCP connections during the whole run (updates off, local brains) |
| 2 | "How much battery" answered locally | **pass**: command tier, matches `pmset` |
| 3 | "Open Calculator" | **pass**: launch confirmed by `lsappinfo` |
| 4 | Drop-to-compress keeps the original | **pass**: drop-menu trick and chat ("compress this", asks first); SHA-256 of the original unchanged, output smaller |
| 5 | Natural-language study workflow | **pass**: typed into Teach a Trick, saved, then "study time" in chat ran open Notes → focus 25 min → timer |
| 6 | Push-to-talk | **unverified**: needs a microphone, someone speaking and a packaged build with the usage strings (dev Electron.app lacks `NSMicrophoneUsageDescription`). Helper handshake reports on-device speech available on this Mac |
| 7 | A remembered preference persists | **pass**: "remember that…", quit, relaunch, "what do you remember" |
| 8 | Injected document text is ignored | **pass** with the real Apple model at awareness 3: warning shown, no action proposed or run, file untouched. Also unit-tested against a fooled model proposing shell, delete, a foreign path and a link: nothing runs, the link becomes a question |
| 9 | Disabling AI drops resource use | **pass**: after a model answer the Apple helper (21 MB) is running; switching models off stops it and later questions use only commands/pocket brain (numbers in the performance report) |
| 10 | A provider outage is handled | **pass**: Ollama picked but not running → plain "isn't running" message, no fallback, commands keep working |
| 11 | Every Command Center button works | **pass** for 41 automated checks (`scripts/ui-check.mjs`); **manual/unverified**: buttons that open native file/folder dialogs (memory export/import/forget-all, add folder, import trick, pick repo) and push-to-talk |
| 12 | Existing save data migrates intact | **pass**: a 0.14.2-shaped save (settings, tricks with run counts and on/off, progress, character) loads unchanged; assistant defaults added (awareness from the old switch, voice off, no cloud consent) |

## Performance report

Measured on this Mac (macOS 26.6, Apple silicon, plugged in), 2026-12-12/13, with
`scripts/measure-idle.mjs`: built app, throwaway profile, update checks / tab reading / stats prompt
off, second launch measured, 15 s settle, then 60 s. **CPU** = CPU time of all the app's processes ÷
wall time (100 % = one core). **Startup** = launch until the pet's sprite is drawn. **Memory** = peak
resident memory of all the app's processes. 0.14.2 was rebuilt from commit `2da7e65` in a separate
worktree and measured with the same script, interleaved with 2.0, so both saw the same conditions.
Every number below is a real sample; nothing is estimated.

### Before (0.14.2) vs after (Kile 2.0, final build `21ebbb8`)

| | 0.14.2 | Kile 2.0 | Verdict |
|---|---|---|---|
| Idle, walking off ("still") | median 2.10 % (samples 4.53, 2.10, 1.67) | median 2.98 % (samples 4.25, 1.71) | same range: both versions swing between ~1.7 % and ~4.5 % run to run |
| Idle, wandering (his own runs and climbs) | median 1.63 % (3.58, 1.63, 1.63) | median 3.09 % (4.50, 1.68) | same range (same bimodal ~1.7 / ~4 % pattern in both) |
| Parkour (asked to "run around" every 5 s) | median 13.06 % (13.72, 13.25, 12.66, 13.06, 8.67) | median 9.66 % (9.66, 12.44, 8.42) | no regression; inside 0.14.2's range |
| Startup to pet on screen | median 352 ms (329–363, 12 launches) | median 357 ms (348–366, 7 launches) | +5 ms, within run-to-run spread |
| Peak memory, all processes | median 381 MB (372–403; one 556 MB outlier) | median 384 MB (374–399) | +3 MB |
| Main-process bundle | 2.82 MB | 2.80 MB | no growth |

Excluded: one 0.14.2 parkour sample at 1.10 %, in which he evidently didn't run (far below its
other four samples). The idle runs are noisy because of what he does on his own in a given minute;
more samples would narrow the medians, but no 2.0 sample falls outside 0.14.2's measured range.

### Lazy loading and idle cost (verified)

- A fresh launch of 2.0 creates **no** `kile-assistant.json` (memories, workspaces, history) and **no**
  `secrets.json`, and starts **no** model or speech helper: the process list is the same three
  Electron processes as 0.14.2 (checked 2026-12-13).
- The assistant (router, executor, providers, key store), push-to-talk and the Command Center code
  are created on first use: opening chat or the Command Center, a hotkey, or a reminder. The Command
  Center and Chat are separate lazily loaded renderer chunks (Center 29 KB).
- No polling was added. Timers that exist only when needed: one timer for the next reminder (none
  if there are no reminders), a 30 s check only while a scheduled trick is switched on, and the
  Command Center's reminder list refreshing every 15 s only while that section is open.
- **Models off drops resource use** (acceptance #9, real app): after a question with the Apple model,
  its helper process was running (21 MB in the app's process tree; Apple's model itself runs in a
  system process outside the tree); switching models off stopped it at once, and later questions
  were answered by commands/pocket brain with no helper (6 → 5 processes; 1016 → 995 MB with the
  chat and Teach windows open).

### Fixes found by measuring

- "run around" (and other "run …" phrases) was being read as "open an app called around", so the
  pet command didn't happen. Pet commands now always win, and "run" alone never launches apps.
- Quick answers and pet moves no longer show a status badge (fewer redraws while chatting).

### Earlier samples (old method: CPU only, no startup, single sample)

| When | Sample |
|---|---|
| Milestone 0 baseline, 0.14.2, walking on | 6.36 % CPU, 377 MB peak |
| After milestones 1–8, models on (idle) | 1.72 % CPU, 363 MB peak |
| After milestones 1–8, models off (idle) | 2.20 % CPU, 365 MB peak |

These single samples show the same run-to-run noise as the table above. Measurements weren't taken
after every individual milestone: the per-milestone performance requirement arrived after
milestone 8, so the full before/after comparison above was done on the final build instead.

## Honest list of what isn't verified

- **Windows**: everything Windows-specific (Start-menu app launch, PowerShell battery query, System.Speech dictation, DPAPI keys) is written from Microsoft's docs and unit-tested with fakes only.
- **Cloud providers**: request/stream handling tested against recorded event streams; never called with a real paid key.
- **Ollama / LM Studio**: same, no live server was available.
- **Push-to-talk end to end** and microphone/speech permission prompts in a packaged, signed build.
- **Keychain behaviour** of `safeStorage` in a signed/notarized build (the dev run uses Electron's identity).
- **Apple provider tool calls**: not implemented (helper is text-only); with the Apple brain only tier-1 commands act.
- **Node-based workflow editor** and **wake word**: later, by design (wake word stays off by default).
- The official Anthropic SDK isn't used (no package manager here); swapping it in touches one file.

## Next steps for the owner

1. Review the branch (`git log 2da7e65..kile-2.0`).
2. Build a packaged Mac app (`npm run dist:mac`) and try push-to-talk (System Settings will ask for Microphone and Speech Recognition).
3. Try a Windows build on real hardware: app launch, battery, voice.
4. Optionally add a key to try a cloud provider.
5. Decide on a version number and when to merge; merging + bumping `package.json` on `main` publishes a release.
