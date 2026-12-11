# Desktop Pet That Learns Tricks — Project Brief

## What we're building
A small, customizable character that lives on the desktop (Mac + Windows). It does useful file tasks, and the user can teach it new "tricks" in plain English, which it saves and reuses.
Desktop only. No mobile app.

## Core experience
* A pet floats on the desktop: transparent, frameless, always on top, draggable. Clicks pass through everywhere except the pet sprite.
* Drop a file on the pet → a small radial/popup menu of matching tricks appears.
* Right-click the pet → menu: Tricks, Teach a Trick, Skins, Settings, Quit.
* The pet reacts with animations: idle, walk, sleep, happy (trick done), confused (trick failed), eating (file dropped).

## MVP scope (version 0.1)
1. One pet, three skins (sprite sheets in `/assets/pets/<name>/`).
2. Five built-in tricks
   * Convert: PNG/JPG/HEIC/WEBP ↔ each other; images → PDF
   * Compress: images and videos ("make it small enough to email", target size in MB)
   * Merge PDFs (drop several files at once)
   * Audio: video → MP3; MP3 + image → MP4
   * Tidy Downloads: sort files into folders by type
3. Teach a Trick (no AI, no API key): user types a sentence → an offline rule-based reader (`src/shared/parse.ts`) fills a step-by-step trick builder → user edits, previews and confirms before it is saved.
4. Settings: skin, pet name, personality (chill / hype / sarcastic), allowed folders.

## Out of scope for 0.1
Screenshot search, clipboard memory, trick store, accounts, payments, mobile.

## Tech stack
* Electron + React + TypeScript (could move to Tauri later for a smaller download)
* ffmpeg-static for audio/video
* sharp for images (HEIC input via `heic-convert`)
* pdf-lib for merging PDFs and images → PDF
* electron-store for settings and saved tricks
* No network calls: the app is fully offline and free to use. Speech lines are built in (`src/main/speech.ts`).
* Updates (decided 2026-12-09, the one network exception): `src/main/updater.ts` asks GitHub's public releases API for the latest version once a day (Settings toggle), and downloads the installer only when the user says yes, checked against GitHub's SHA-256 digest. Nothing about the user is sent.
* Usage stats (decided 2026-12-11, the second network exception): `src/main/usage.ts` sends anonymous counts to Aptabase ONLY after the user says yes (Kile asks once; Settings toggle). Fixed event list, coarse labels only; never names, file names, websites, chat text or identifiers. Daily/weekly users come from one `active_day`/`active_week` event per install. Key lives in `src/main/usage-key.ts` (empty = off).
* What you're doing (on by default, Settings toggle): `src/shared/activity.ts` turns the front app or browser tab (Mac: AppleScript, only for the browser in front; Windows: foreground window title) into a category. URLs and titles are never saved, logged or sent; private, money, health and login pages are skipped.
* Chat (decided 2026-12-08, an exception to "no AI"): the pocket brain (`src/shared/pocket.ts`) answers commands and simple questions; everything else goes to Apple's on-device model through `native/brain.swift` (Mac only, started on demand, quits after 4 idle minutes). Never bundle a model or call an API.
* Packaging: electron-builder (Mac .dmg, Windows .exe)

## Trick format
Tricks are JSON that fits this schema, built only from the allowed actions. Never run arbitrary code or shell commands from a trick.

```json
{
  "name": "TikTok resize",
  "trigger": { "type": "drop", "fileTypes": ["png", "jpg", "heic"] },
  "steps": [
    { "action": "resize", "width": 1080, "height": 1080, "fit": "cover" },
    { "action": "convert", "to": "jpg" },
    { "action": "move", "folder": "~/Videos/TikTok" }
  ]
}
```

Allowed actions: `convert`, `resize`, `compress`, `merge_pdf`, `extract_audio`, `audio_to_video`, `rename` (pattern with {date}, {name}, {n}), `move`, `copy`, `zip`, `clipboard` (added 0.12). Trigger types: `drop`, `hotkey`, `screenshot` (added 0.12: watches the OS screenshot folder; never captures the screen itself). (`schedule` comes later.)

## Safety rules (important)
* Never delete or overwrite user files. Outputs get new names (e.g. `photo (converted).jpg`).
* `move` and `copy` only into folders the user has allowed in Settings.
* Always show a preview of a newly taught trick before saving it.
* Validate every trick against the schema (in the renderer and again in the main process) before saving or running it.

## Milestones
1. Transparent, draggable pet window with idle animation and right-click menu
2. Drag-and-drop onto the pet + the five built-in tricks working
3. Teach a Trick (sentence → builder → preview → save → run)
4. Skins + personality + settings screen
5. Package for Mac and Windows, test on both

## Coding notes
* Keep file-processing code in the main process; the pet UI is the renderer.
* One file per action in `src/main/actions/` so new actions are easy to add.
* Write small tests for each action using sample files in `/test-files/`.
* Action modules must not import `electron`, so they can be tested in plain Node with vitest.
