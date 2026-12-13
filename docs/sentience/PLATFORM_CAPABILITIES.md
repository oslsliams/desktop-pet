# Platform capabilities: macOS vs Windows

Status key: **verified** = run on real hardware during this work (macOS 26.6, Apple silicon).
**unverified** = written from documentation and unit-tested with fakes; needs a Windows machine.

| Capability | macOS | Windows |
|---|---|---|
| Pet, parkour, outfits, tricks (0.14) | verified (unchanged) | as in 0.14 |
| Commands + pocket brain (tier 1–2) | verified | same code, pure TypeScript (tests pass) |
| Apple on-device model | verified (macOS 26 + Apple Intelligence) | not available on Windows |
| Ollama / LM Studio | code path verified with fakes; live server unverified | same code; unverified |
| Cloud (Anthropic/OpenAI, your key) | unverified live (no paid key used) | unverified live |
| API key encryption | `safeStorage` → Keychain. Works best when the app is code-signed (ad-hoc builds may prompt). Unverified in a packaged build. | `safeStorage` → DPAPI; unverified |
| Battery | `pmset -g batt` (verified) | fixed PowerShell CIM query `Win32_Battery` (unverified) |
| CPU / memory / disk / uptime / OS | Node `os` + `fs.statfs` (verified) | same APIs (unverified) |
| Open an app by name | scans `/Applications`, `/System/Applications`, `~/Applications`; `open -a <bundle path>`; launch confirmed with `lsappinfo` (verified: "Opened Calculator.") | scans Start-menu `.lnk` shortcuts, plus URI apps (Calculator `calculator:`, Settings `ms-settings:`…) and Notepad; launch not confirmed beyond "Windows accepted it" (unverified) |
| Open folder / link | `shell.openPath` / `shell.openExternal` | same |
| Save open apps as a workspace | `lsappinfo list` (verified locally) | **not available yet** (button hidden on Windows) |
| Timers / reminders | in-app, persisted, one timer (verified) | same code |
| Notifications | the character tells you; OS notification when he's hidden or you're away | same |
| Push-to-talk | `native/listen.swift` (SpeechAnalyzer on macOS 26, falls back to on-device `SFSpeechRecognizer`), see VOICE notes in PROGRESS.md | PowerShell + `System.Speech` dictation (offline, lower accuracy); unverified |
| Mic indicator | red 🎙 badge on the character + chat mic button; the OS shows its own orange dot | red badge + chat button; Windows shows its own mic icon |
| What you're doing (awareness 1–2) | front app (window helper) + front browser tab via AppleScript (asks permission per browser) | foreground window title via the existing PowerShell reader |
| Developer mode (git status) | `git` via execFile, fixed args (verified when git is installed) | same; unverified |

## Honest gaps

- Anything marked unverified must be run on Windows before a release claims it.
- Code signing/notarization secrets are not available here, so the Keychain behaviour of a signed
  build and the macOS microphone/speech permission prompts in a packaged app are **unverified**.
- In a development run (`electron .`), the microphone permission belongs to Electron.app, which
  lacks `NSMicrophoneUsageDescription`; macOS terminates processes that use the mic without it. Voice
  can only be checked in a packaged build (the keys are added to `extendInfo`).
