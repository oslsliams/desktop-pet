# Kile: the desktop pet you design

<p align="center"><img src="docs/logo/logo-512.png" width="140" alt="Kile logo"></p>

<p align="center">
  <a href="https://github.com/oslsliams/desktop-pet/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/oslsliams/desktop-pet?label=download&color=7c5cff"></a>
  <img alt="Mac and Windows" src="https://img.shields.io/badge/platform-macOS%20%7C%20Windows-lightgrey">
  <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/license-MIT-green"></a>
  <img alt="Free" src="https://img.shields.io/badge/price-free-ff9fb8">
</p>

<p align="center"><img src="docs/media/kile-parkour-run.gif" width="720" alt="Kile running and jumping between windows"></p>

A little character you design yourself, living on your desktop and running it like a parkour course. He sprints across your windows, makes precise jumps, catches ledges, climbs window sides and rolls out of big drops. Drop a file on him and he converts or shrinks it.

**Free · open source (MIT) · no account · works offline · Mac and Windows.**

## Download

**[unseeninteractive.org/projects/kile](https://unseeninteractive.org/projects/kile)**, or the **[latest GitHub release](https://github.com/oslsliams/desktop-pet/releases/latest)**:

| System | File |
|---|---|
| Mac (Apple silicon: M1 and newer) | `Desktop-Pet-x.y.z-arm64.dmg` |
| Mac (Intel) | `Desktop-Pet-x.y.z-x64.dmg` |
| Windows 10/11 | `Desktop-Pet-Setup-x.y.z.exe` |

Already have it? Right-click Kile → **Check for updates…** and he updates himself.

Not sure which Mac you have? Apple menu → **About This Mac**: "Chip: Apple M…" means Apple silicon; "Processor: Intel…" means Intel. macOS 13 Ventura or newer is required.

### First launch

The app isn't notarized by Apple yet, so your system asks once:

- **Mac:**
  1. Open the `.dmg` and **drag Desktop Pet into Applications** (don't run it from the disk image).
  2. Open it from Applications. macOS says it can't verify the app: click **Done**.
  3. Go to **System Settings → Privacy & Security**, scroll down and click **Open Anyway**, then click **Open** again in the next box and enter your password. (This button only appears for about an hour after step 2.)
  4. Still won't start? Run this once in Terminal, then open it normally:
     ```bash
     xattr -dr com.apple.quarantine "/Applications/Desktop Pet.app"
     ```
- **Windows:** if SmartScreen shows "Windows protected your PC", click **More info → Run anyway**.

<p align="center"><img src="docs/media/kile-outfit-lineup.png" width="760" alt="Kile in a dozen different outfits"></p>

## What it does

**Make your runner.** The Character Creator has hundreds of parts across 12 styles (streetwear, Y2K, kawaii, goth, coquette, preppy and more). Your character is the pet. Give them a scarf and it trails behind them when they move.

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
- **Chat** (double-click, or ⌘⌥K): ask anything. Commands and quick questions are answered instantly; on a Mac with Apple Intelligence, everything else uses Apple's on-device model. Nothing leaves your computer unless you choose a cloud model yourself (below).
- **Desktop commands, no model needed**: "how much battery?", "open Calculator", "remind me at 5pm to stretch", "focus for 25 minutes", "open my downloads folder". Drop files on the chat and say "compress this" or "convert these to PDF". Reminders survive a restart.
- **Your choice of brain** (Command Center → Settings): Apple's on-device model, a local Ollama or LM Studio you installed, or Anthropic / OpenAI with your own API key. Cloud is off until you add a key and say yes; keys are encrypted with your system keychain. If your pick is down, Kile says so and never switches to another one by himself.
- **Asks before he acts**: anything that changes files or saved data shows a "Yes, do it" card worded by the app. A model can only suggest; deleting files or running commands isn't something Kile can do at all.
- **Push-to-talk** (optional, ⌘⌥L): speech becomes text on your Mac and is never recorded; a red mic badge shows exactly when he's listening. No wake word.
- **Memory you control**: "remember that I like lo-fi while I study". See, edit, export or wipe everything he remembers in Command Center → Memory.
- **Command Center** (⌘⌥J): home, chat, every command, your tricks, workspaces (open a set of apps, folders and links at once), reminders, memory, system info, characters and settings.
- **Knows what you're up to**: comments on the site or app in front (YouTube, GitHub, Docs, shopping…). It reads only the site name, keeps nothing, and skips private, banking and health pages. You can turn it off in Settings.
- **Updates from the app**: right-click → Check for updates.
- **Anonymous usage stats, only if you say yes**: Kile asks once whether he can send counts like how often he's opened and which features get used. No names, files, websites or IDs. Change it any time in Settings.
- **Screenshot skills**: "When I take a screenshot, copy it to my clipboard" (or resize, convert, file it away).
- **Teach a Trick** in plain English: it fills in the steps, you check the preview and save. No AI, no API key. Tricks can also start when you say them ("study time") or at a time of day, open apps, links and folders, start timers and focus sessions, work only on some files (bigger than…, name contains…), use your own {variables}, and do a dry run that changes nothing. Imported tricks stay off until you've looked at them.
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

### Signing and notarizing the Mac app

With an Apple Developer account, add these repository secrets (**Settings → Secrets and variables → Actions**) and the next release is signed with your Developer ID and notarized automatically, with no "can't verify" prompt for users:

| Secret | What it is |
|---|---|
| `MAC_CERT_P12_BASE64` | Your **Developer ID Application** certificate exported as `.p12`, then `base64 -i cert.p12` |
| `MAC_CERT_PASSWORD` | The password you set when exporting the `.p12` |
| `APPLE_ID` | Your Apple Account email |
| `APPLE_APP_SPECIFIC_PASSWORD` | An app-specific password from [account.apple.com](https://account.apple.com) |
| `APPLE_TEAM_ID` | Your 10-character Team ID (developer.apple.com → Membership) |

Without them the Mac build is ad-hoc signed, as before ([scripts/dist-mac.mjs](scripts/dist-mac.mjs)).

## Tech

Electron, React and TypeScript. Images with sharp, PDFs with pdf-lib, audio/video with ffmpeg. Everything runs locally; chat uses Apple's on-device model on Macs that have it, or the model you choose. How the assistant is put together and kept safe: [docs/sentience](docs/sentience/).

## Privacy

Kile works offline. He only goes online to check for updates, **only if you say yes** to send anonymous usage counts (no names, files, websites or IDs), and **only if you choose a cloud model and add your own key** to send your chat questions to that provider. The full details are in the **[privacy policy](PRIVACY.md)**.

## Who made this

Kile is made by [Unseen Interactive](https://unseeninteractive.org) · [GitHub](https://github.com/oslsliams) · [LinkedIn](https://www.linkedin.com/in/liam-espedido-67a36239b/)

## License

[MIT](LICENSE): free to use, change and share.
