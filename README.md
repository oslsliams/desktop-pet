# Desktop Pet

<p align="center"><img src="docs/logo/logo-512.png" width="160" alt="Desktop Pet logo"></p>

A little character you design yourself, living on your desktop and running it like a parkour course. It sprints across your windows, makes precise jumps, catches ledges, climbs window sides, wall-jumps with a flip and rolls out of big drops, scarf trailing behind. It also does handy file chores.

Free, offline, no account. Mac and Windows.

## Download

Grab the latest version from the **[Releases page](../../releases/latest)**:

| System | File |
|---|---|
| Mac (Apple silicon: M1 and newer) | `Desktop-Pet-x.y.z-arm64.dmg` |
| Windows 10/11 | `Desktop-Pet-Setup-x.y.z.exe` |

### First launch

The app isn't code-signed yet, so your system will warn you the first time:

- **Mac:** open the `.dmg` and drag Desktop Pet into Applications. The first time, **right-click the app → Open → Open**. If macOS says the app is "damaged", run this once in Terminal, then open it normally:
  ```bash
  xattr -dr com.apple.quarantine "/Applications/Desktop Pet.app"
  ```
- **Windows:** if SmartScreen shows "Windows protected your PC", click **More info → Run anyway**.

## What it does

**Make your runner.** The Character Creator has 236 parts across 10 styles (streetwear, Y2K, kawaii, goth, techwear and more). Your character is the pet. Give them a scarf and it trails behind them when they move.

**Your desktop is the course.**
- Runs routes between windows: sprint, crouch, jump, land exactly where they aimed.
- Comes up short on purpose sometimes, catches the ledge and pulls up.
- Climbs the sides of windows and the screen; pulls up on top or wall-jumps off with a flip.
- Sticks every landing and rolls out of big drops. Rides windows you drag around.
- Perches on the highest window, watching.
- Pick them up and throw them: they'll catch ledges on the way.

**Personality.** Short, deadpan lines that fit the moment (time of day, holidays, being thrown, coming back after a break). Chill, hype or sarcastic. Falls asleep when you're away (using the system idle timer only; no keystrokes are recorded).

**Expeditions.** Send them on trips (15 minutes to overnight) across 6 places; they come back with loot and a postcard.

**File helper.** Drop files on the pet:
- Convert images (PNG / JPG / WEBP / HEIC → PNG / JPG / WEBP / PDF)
- Compress images and videos ("small enough to email", or a size you pick)
- Merge PDFs, video → MP3, MP3 + image → MP4
- Tidy Downloads into folders by type
- **Chat** (double-click, or ⌘⌥K): ask anything. Commands and quick questions are answered instantly; on a Mac with Apple Intelligence, everything else uses Apple's on-device model. Nothing leaves your computer.
- **Knows what you're up to**: comments on the site or app in front (YouTube, GitHub, Docs, shopping…). It reads only the site name, keeps nothing, and skips private, banking and health pages. You can turn it off in Settings.
- **Updates from the app**: right-click → Check for updates.
- **Anonymous usage stats, only if you say yes**: Kile asks once whether he can send counts like how often he's opened and which features get used. No names, files, websites or IDs. Change it any time in Settings.
- **Screenshot skills**: "When I take a screenshot, copy it to my clipboard" (or resize, convert, file it away).
- **Teach a Trick** in plain English: it fills in the steps, you check the preview and save. No AI, no API key.
- **Feed** it junk files (old screenshots, duplicates, installers): they go to its tummy, not the bin, and you can spit them back out.

Your files are never deleted or overwritten: results get new names, and files only move into folders you allow.

**Light on your laptop.** About 2% CPU when it's wandering, it pauses completely when the screen is locked, and there's a battery saver that turns on when you unplug.

## Build it yourself

Needs [Node.js](https://nodejs.org) 22 or newer.

```bash
npm install
npm start            # build and run
npm test             # tests
npm run dist:mac     # make a .dmg   (on a Mac)
npm run dist:win     # make an .exe  (on Windows)
```

Handy flags: `npm run build && npx electron . --profile=/tmp/test-save` runs with a separate save folder; `--debug-life` logs what the pet does and says.

## Making a release

Releases are built by GitHub Actions ([.github/workflows/release.yml](.github/workflows/release.yml)):

1. Bump `version` in `package.json` and add a line to [CHANGELOG.md](CHANGELOG.md).
2. Commit and push to `main`.

That's it: a changed `package.json` on `main` builds the Mac and Windows installers and publishes them as release `v<version>` (about 10 minutes). You can also start it by hand from **Actions → Release → Run workflow**.

## Tech

Electron, React and TypeScript. Images with sharp, PDFs with pdf-lib, audio/video with ffmpeg. Everything runs locally.
