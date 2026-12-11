# Privacy Policy

_Last updated: 11 December 2026_

Kile (Desktop Pet) is built to work offline and keep what's on your computer on your computer. This page lists everything the app reads, stores and sends.

## The short version

- No account, no ads, no tracking of you.
- Everything you make (your character, tricks, settings) stays on your computer.
- The app connects to the internet for only two things: **checking for updates** and, **only if you say yes**, sending **anonymous usage counts**.

## What stays on your computer

- **Your character, outfits, taught tricks, settings and Kile's memory** (his journal, bond and stats) are saved in the app's data folder on your computer. Settings → Backup → Open data folder shows where.
- **Files you drop on Kile** are processed on your computer. The originals are never changed or deleted; results are saved as new files next to them or in folders you've allowed in Settings.
- **Chat.** Quick answers come from a built-in rule-based "pocket brain". On a Mac with Apple Intelligence, other questions go to Apple's on-device model, which runs on your Mac. Chat messages are not sent anywhere and are cleared when you start a new chat.

## What Kile looks at (and forgets)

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

## Children
Kile doesn't knowingly collect personal information from anyone, including children.

## Changes
If this policy changes, the new version will be published here and noted in the [changelog](CHANGELOG.md).

## Contact
Questions? Open an issue on [GitHub](https://github.com/oslsliams/desktop-pet/issues).
