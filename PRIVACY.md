# Privacy Policy

_Last updated: 12 December 2026 (draft for Kile 2.0, not yet released)_

Kile (Desktop Pet) is built to work offline and keep what's on your computer on your computer. This page lists everything the app reads, stores and sends.

## The short version

- No account, no ads, no tracking of you.
- Everything you make (your character, tricks, settings) stays on your computer.
- The app connects to the internet for only these things: **checking for updates**, **only if you say yes** sending **anonymous usage counts**, and **only if you pick a cloud model and add your own API key**, sending your chat questions to that provider.

## What stays on your computer

- **Your character, outfits, taught tricks, settings and Kile's memory** (his journal, bond and stats) are saved in the app's data folder on your computer. Settings → Backup → Open data folder shows where.
- **Files you drop on Kile** are processed on your computer. The originals are never changed or deleted; results are saved as new files next to them or in folders you've allowed in Settings.
- **Chat.** Desktop commands ("how much battery?", "open Calculator") and quick answers come from built-in rules on your computer. Other questions go to the model you picked in Command Center → Settings: Apple's on-device model (default on Macs that have it), or an Ollama or LM Studio server running on your own computer. Chat messages aren't saved and are cleared when you start a new chat. Cloud models are covered below.
- **Memory.** Only things you ask Kile to remember ("remember that …"), saved on your computer in `kile-assistant.json`. You can see, edit, export or delete them in Command Center → Memory. Passwords, card numbers and keys are refused.
- **Workspaces, trick history and the list of what Kile did** (action names and his own one-line summaries, never file contents or chat text) are also kept in `kile-assistant.json`; reminders are kept with your other settings.
- **API keys** for cloud models are encrypted with your system's keychain (macOS Keychain / Windows DPAPI) in a separate `secrets.json`. They are never shown again, never included in backups or exports, and never logged.
- **Voice (push-to-talk, off by default).** When you press the push-to-talk shortcut, the microphone turns on until you pause, press it again or 15 seconds pass, and a red 🎙 shows on Kile for exactly that time. On a Mac your speech is turned into text by Apple's recognizer **on the Mac only**; on Windows by Windows' offline dictation. No audio is recorded or saved. There is no wake word.

## What Kile looks at (and forgets)

You choose how much he notices (Command Center → Settings → What Kile notices): **0** nothing; **1** the name of the app in front; **2** also the kind of website in your front browser tab (the default, same as before); **3** also the contents of files you attach in chat when you ask him about them.

- **The app or website in front** (on by default; Settings → "Comment on what I'm doing"). Kile reads the name of the app in front, and for supported browsers the address and title of the current tab, so he can comment ("Ooh, what are we watching?"). This is turned into a category such as "video" or "coding" straight away. **Addresses and titles are never saved, logged or sent.** Private/incognito windows and banking, health, login and dating sites are skipped entirely. On a Mac, macOS asks your permission once per browser.
- **Whether you're at the computer**, using the system idle timer (so he can nap when you're away). **No keystrokes or mouse movements are recorded.**
- **Your screenshot folder**, only if you've taught a trick that runs on screenshots. Kile never captures your screen himself.

## What is sent over the internet

### 1. Update checks
Once a day (Settings → "Check for updates"), the app asks GitHub's public releases API whether a newer version exists. The request contains nothing about you. If you choose to update, the installer is downloaded from GitHub and checked against GitHub's published SHA-256 checksum. GitHub's own [privacy statement](https://docs.github.com/site-policy/privacy-policies/github-general-privacy-statement) applies to those requests.

### 2. Anonymous usage stats (only if you say yes)
A little after you first open the app, Kile asks whether he can send anonymous usage counts. **Nothing is sent unless you pick "Sure"**, and you can change your mind any time in Settings → "Share anonymous usage stats".

If you agree, the app sends small events to [Aptabase](https://aptabase.com), a privacy-focused analytics service for apps:

- **Events:** app opened; active today; active this week; a trick was run (built-in or taught, dropped or screenshot, number of files); a trick was taught (trigger type, number of steps); a chat message (quick answer or on-device model); an outfit was saved; a focus session started (minutes); an update was installed (version); Kile commented on what you're doing (category only, e.g. "video").
- **With each event:** the app version, operating system and version, Electron version, and your language setting.
- **Never sent:** your name, file names or contents, website addresses or titles, chat text, your character, or any identifier for you or your device. Session ids are random, short-lived and not stored.

Daily and weekly user counts come from one "active today" / "active this week" event per copy of the app, not from identifying anyone. Aptabase does not use cookies or device identifiers; see [Aptabase's privacy policy](https://aptabase.com/legal/privacy).

### 3. Cloud models (only if you choose one and add your own key)
If you pick Anthropic or OpenAI in Command Center → Settings, add your API key and confirm, questions that the built-in commands and pocket brain can't answer are sent to that provider over HTTPS with your key. With each question Kile sends: the chat so far, up to a few of your memories that match the question, the kind of app or site you're on (if awareness is level 1 or more), and the contents of files you attached (only at awareness level 3). Your provider account is billed. Kile never switches to a cloud model by himself; switching to one asks you every time. The provider's own privacy policy applies to what you send.

### 4. Local model servers (only if you choose one)
If you pick Ollama or LM Studio, chat questions go to that server **on your own computer** (localhost only). Kile never downloads models.

## Children
Kile doesn't knowingly collect personal information from anyone, including children.

## Changes
If this policy changes, the new version will be published here and noted in the [changelog](CHANGELOG.md).

## Contact
Questions? Open an issue on [GitHub](https://github.com/oslsliams/desktop-pet/issues).
