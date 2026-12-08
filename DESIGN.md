# the pet 0.5 — "Play" design

the pet stops being a productivity tool and becomes a playful desktop creature with four systems that feed each other:

```
 play with him  →  feed him  →  send him exploring  →  hatch & collect friends
   (physics,        (eats junk      (timed trips,         (eggs → critters that
   fetch, games)     files safely)   loot, stories)        follow him around)
         ↑___________________ XP, items, hats, outfits ___________________|
```

Design rules taken from the research:

- **No fail state, no guilt.** Cozy games are defined by the absence of a way to lose; Neko Atsume's pets "don't die if you forget them". Hunger never hurts the pet, streaks freeze, nothing decays into punishment. ([Wikipedia: Cozy game](https://www.Wikipedia.org/wiki/Cozy_game), [Kitfox: Designing for coziness](https://medium.com/kitfox-games/designing-for-coziness-d33d2519a59e), [Neko Atsume](https://en.wikipedia.org/wiki/Neko_Atsume))
- **Presence over prompting.** A pet that visibly lives on the desktop creates the urge to check in; most companion users never open chat. ([Deconstructor of Fun](https://www.deconstructoroffun.com/blog/retention-in-an-ai-companion-game-deconstructed))
- **Use the real desktop.** What people remember about classic desktop pets is that they live *on your stuff*: walk on windows, chase the mouse, hide under windows. ([Nathalie Lawhead on desktop pets](https://www.nathalielawhead.com/candybox/about-desktop-pets-virtual-companions-discussing-the-inhabitants-that-fill-the-void-of-our-digital-spaces), [Shimeji actions](https://comments.deviantart.com/1/187115885/4208186499), [oneko man page](https://manpages.ubuntu.com/manpages/jammy/man6/oneko.6.html))
- **Appointments, not chores.** Timed things that finish while you're away (expeditions, eggs, a full tummy) give a reason to come back without demanding it. ([Finch widget analysis](https://www.deconstructoroffun.com/blog/x0hd2ssr80y5n7gv0w967pg7hwd7tl), [Neko Atsume gifts loop](https://medium.com/ideo-stories/neko-atsume-a-short-story-on-games-cats-addiction-206b74ca032a))
- **Juice.** Squash on landing, stretch while falling, dust puffs, little particles. Mediocre mechanics with great juice beat great mechanics without it. ([itch.io: juicy effects](https://itch.io/blog/1059831/making-a-game-feel-juicy-with-simple-effects), [Godot game-feel checklist](https://forum.godotengine.org/t/game-feel-checklist-for-godot-4-hit-stop-trauma-shake-coyote-time-and-more/145340), [GameMaker: juicing movement](https://developer.amazon.com/docs/gamemaker/juicing-your-movements.html))

---

## 1. Desktop play

### Physics
- One simulation in the main process at 60 Hz moves the pet window. the pet's **feet** are the physics point.
- **Surfaces** = the bottom of each screen's work area + the **top edge of every visible app window**.
  - macOS: a tiny bundled Swift helper (`native/windows.swift`) streams `CGWindowListCopyWindowInfo` results (layer-0 windows' bounds) as JSON lines. Bounds/layer don't need Screen Recording permission; titles are never read. ([car-desktop source](https://docs.rs/crate/car-desktop/0.6.0/source/src/macos/windows.rs), [Apple docs](https://developer.apple.com/tutorials/data/documentation/coregraphics/cgwindowlistcopywindowinfo(_:_:).md), [Apple forum](https://developer.apple.com/forums/thread/839069))
  - If the helper isn't available (Windows, or no Swift), the pet just uses screen floors.
- **States:** `ground` (standing/walking on a surface), `air` (falling or thrown), `held` (being dragged), `riding` (standing on a window that moves — he moves with it).
- **Gravity** 0.9 px/frame², terminal velocity 28, extra gravity when falling (falling faster than rising feels better). **Coyote time** 6 frames before a walk-off becomes a fall. ([platformer feel](https://forum.godotengine.org/t/game-feel-checklist-for-godot-4-hit-stop-trauma-shake-coyote-time-and-more/145340))
- **Throwing:** while dragging, the last ~80 ms of cursor positions give the release velocity (clamped). Bounces off screen sides (×0.5), lands with squash; a hard landing makes him dizzy.
- **Walk off the edge** of a window → he falls to the next surface. **Close or move** the window he's on → he falls or rides along.
- **Juice:** stretch (0.9×1.1) while falling, squash (1.3×0.7) on landing tweening back elastically, dust puff, dizzy stars after big falls.

### Toys & games on the desktop
- **Chase me** (oneko-style states: run → catch → sit/scratch → sleep if the cursor stays still; wakes if the cursor runs off). He **jumps** to reach a cursor above him. ([oneko](https://manpages.ubuntu.com/manpages/jammy/man6/oneko.6.html), [Neko software](https://Www.wikipedia.org/wiki/Neko_(software)))
- **Fetch:** a ball appears; drag and fling it. The ball has the same physics (bounces on windows). the pet runs (and jumps) to it, carries it back to your cursor and drops it. Each fetch: hearts + XP.

## 2. Feed the pet

- Drop files → **"Feed to the pet"**. Food depends on the file: images = berries, screenshots = cookies, video = pizza, audio = candy, documents = sandwiches, installers/archives = watermelon, everything else = rice balls. Big files = big meals.
- **Nothing is ever deleted.** Eaten files go to **the pet's tummy** (a folder in the app's data). Spit any of them back out to its original place, or Undo. After a set time (default 14 days) the tummy digests: files go to the **system Trash**, which is still recoverable.
- **Fullness** fills as he eats and slowly goes down (about 1 point a minute). When he's stuffed he politely refuses ("come back later") — a soft appointment, never a penalty. Hungry the pet just sniffs around and hints; he is never sad or sick.
- **Favourite food of the day** (random each day) gives bonus XP and hearts.
- **Snack finder (the helper part):** the pet sniffs your Desktop and Downloads for likely junk and offers it as snacks — you pick what he eats:
  - screenshots older than 7 days,
  - duplicate downloads ("photo (1).jpg" next to an identical "photo.jpg"),
  - installers (.dmg/.pkg/.exe/.msi) older than 3 days,
  - leftover partial downloads older than a day, and empty files.
  Only inside allowed folders.

## 3. Expeditions, eggs & friends

- **Six zones**, unlocked by level: Sunny Meadow, Whisper Woods, Crystal Caves, Cloud Isles, Ember Peaks, Starfall Shore.
- **Trip lengths** 15 min / 1 h / 4 h / 8 h. Longer and later zones = more loot rolls, better rarity and higher egg chance. The **possible loot is shown before you send him**. ([expedition design patterns](https://roonby.com/2025/07/29/arise-crossover-expedition-system-guide-how-it-works-and-best-tips/), [Idle Wizard](https://idlewizard.wiki.gg/wiki/Expeditions), [Champion Strike](https://twohands.helpshift.com/hc/en/4-champion-strike/faq/625-expedition))
- He **walks off the edge of the screen** to leave and walks back in when done. A countdown shows in the menu bar. "Call back early" returns with partial loot (no egg).
- Each trip returns a **postcard**: a short generated story ("In Whisper Woods, the pet traded a cookie with a sleepy turtle and got a feather.").
- **Eggs** go in the **nest** and hatch on a timer (30 min – 4 h by rarity). **Patting an egg** (clicking it) warms it and takes time off, up to a few times a day. ([egg design patterns](https://allthings.how/aniimo-hatching-guide-best-eggs-to-hatch/), [Palworld eggs](https://www.videogamer.com/guides/palworld-hatch-eggs))
- Eggs hatch into **friends**: 12 original critter species, each from particular zones, in colour variants. Name them and pick up to **3 to follow the pet** around the desktop.

## 4. Quick play

- **Snack Catch** (30 s): a see-through overlay over the screen; the pet follows your mouse along the bottom; snacks fall. Socks are bad (break the combo). Golden stars are bonus points that never break the combo. Speed and spawn rate **ramp gently** in three 10-second phases, and items never spawn impossibly close together. ([falling-object difficulty](https://www.npmjs.com/package/cascadingwaterfall-aditya), [osu!catch scoring](https://osu.ppy.sh/wiki/CtB), [Fruit Fall](https://www.mariowiki.com/Fruit_Fall))
- **Hide & Seek**: the pet hides peeking from a screen edge or from behind a window. Find and click him. Hints after 20 s (giggles) and 40 s (a wiggle). The **first game each day** gives a bonus.
- Both reward XP and occasionally a treat item.

## Technical notes
- Overlay/click-through: `setIgnoreMouseEvents(true, { forward: true })` with hit-rect polling (already used by the pet). ([Electron window customization](https://www.electronjs.org/docs/latest/tutorial/window-customization), [Electron issue #1335](https://www.github.com/electron/electron/issues/1335))
- Pure, testable modules: `src/main/play/physics.ts`, `src/shared/feed.ts`, `src/shared/world.ts` (zones, loot, stories, eggs), `src/shared/critters.ts`, `src/shared/catch.ts` (spawn schedule).
- New animations for every skin: `fall` and `held`.
