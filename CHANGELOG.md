# Changelog

## 0.10.0: Your own runner

The pet is now whoever you make: no built-in character, no extra skins, no side games. Just your runner and the desktop.

- **Your Character Creator character is the pet.** The bundled Kile, Mochi, Pip and Boo skins are gone, along with the skin picker and the custom-skins folder. Settings → Pet → *Edit character…* opens the Creator.
- **First run:** new users get a starter runner (plain base, dark hoodie, purple scarf so the scarf trail shows) named Buddy, and the Creator opens so they can make their own. Every on-screen "Kile" now uses your character's name.
- **Removed eggs, critters and friends:** the Nest and Friends tabs, hatching, egg chances on trips, the critters that followed him, and their achievements. Expeditions stay, with loot and postcards.
- **Removed the games:** Snack Catch, fetch (and the ball window), chase the cursor, and hide and seek, plus their achievements and the Play menu. Picking him up and throwing him stays: he catches ledges and rolls out of landings.
- All animations stay, including the runner moves.
- No more confused face after a hard landing: he rolls out of it.
- **Downloads:** the first public release, on GitHub Releases: a `.dmg` for Macs with Apple silicon and an `.exe` installer for Windows, built automatically by GitHub Actions.

## 0.9.0: The window runner

Kile now has one thing he does, and does well: he runs your desktop like a parkour course. Research basis: every desktop pet that broke through does one clear thing (Bongo Cat, Desktop Goose, Neko, Rusty's Retirement), while "roams around and sits on windows" reviews as boring after minutes (Desktop Mate). The scarf as a signature follows *Journey*; the jump feel (anticipation, tuck, squash, roll) follows *Celeste* and "Juice it or lose it".

- **9 new moves on every skin:** sprint (with speed lines), crouch before jumps, tuck in the air, landing squash with dust, roll, ledge hang (both hands on the edge), pull-up, perch, wall slide.
- **Routes across your windows.** He picks a window he can reach, sprints to a take-off spot, crouches and makes an exact jump (a solver uses the same physics as the game loop, so he lands within a few pixels of where he aimed). Some jumps up deliberately come up short so he catches the ledge and pulls himself up.
- **Climbs the side of any window**, not just the screen edges. At the top he pulls up onto the window if he can stand there; otherwise he wall-jumps off with a flip. Works even when your windows are big and pushed up against the menu bar.
- **Sticks every landing.** No more bouncing; big drops become a roll that carries his speed. Throw him past a window corner and he'll catch the ledge.
- **Perches** on the highest window, crouched on the edge, watching the screen.
- **A trailing scarf** (Kile, and any creator character wearing a scarf): a small rope simulation that streams behind him when he moves and hangs still when he stops. It only runs while he's moving.
- **Deadpan voice.** His lines are now short and dry, about the run ("Clean.", "Found a line.", "Didn't even feel it."). When the cursor comes close he gives it a look and a "Sup." instead of a big wave.
- Idle behaviour is mostly runs and climbs now; dancing and random hops are gone from his routine.
- Fixed: on a wall he rotated around his feet after his first landing, which cut half of him off. He now turns around his middle.
- Developer flags: `--debug-route` (always pick a run) and `--profile=<folder>` (use a separate save, so test runs never touch your trips, eggs or settings).

## 0.8.0: Light on your laptop

Measured on a MacBook with `top` (30-second average, pet idling and wandering):

| | Before | After |
|---|---|---|
| CPU | 10.6% | ~2% |
| Energy impact | 19.4 | ~5 |
| Memory (all processes) | 507 MB | ~340 MB |
| Processes | 5 | 3 |

- **His movement loop slows down when he's still.** 60 fps only while he's held, flying or climbing; 30 fps while walking (two physics steps per frame, so the same speed); 4 checks a second while sitting or idling; 1 a second while asleep; nothing at all while the screen is locked or the Mac sleeps.
- **The click-through check** runs fast only while your cursor is near him; otherwise a few times a second.
- **The window-list helper** only reports when a window actually moves, slows down when nothing changes, is frozen while he sleeps, and quits on its own if the app is gone.
- **No more redrawing the whole pet for each animation frame:** frames are drawn straight onto the sprite, and his mouse areas are only sent when they change.
- **Software rendering** instead of the graphics card. A 300×360 sprite doesn't need the GPU: this roughly halved energy use. The network service and compositor run inside the main process (Kile is offline), so there are 2 fewer helper processes, about 100 MB less.
- **Each window loads only its own code.** The pet window no longer parses the Creator, World and trick builder (468 KB down to about 250 KB, mostly React). The image and PDF libraries load the first time a trick needs them.
- **Battery saver** (Settings → Battery saver: When unplugged / Always / Never). He wanders less, naps more, plays his animations a bit slower and checks less often. Previously he simply stopped walking on battery.
- Expedition and egg checks run every 20 seconds instead of every 5.
- Developer flag: `--gpu` turns hardware acceleration and the normal process layout back on; `--debug-life` also prints a memory report after 20 seconds.

## 0.7.0: Kile comes alive

Research basis: the classic desktop-pet action set (stand, walk, sit, dangle legs, climb walls, hang, fall, sleep), idle-animation craft (fidgets and varied idles so a character doesn't look like a statue), and Valve's rule-database approach to situational dialogue (Elan Ruskin, GDC 2012: pick the most specific line that fits, fall back to generic ones).

- **8 new animations for every skin:** sit, dangle (legs swinging off a window edge), climb, wave (a real raised arm on creator characters, a paw on the others), yawn, dance (with music notes), look around, and surprised.
- **A behaviour brain.** When idle he chooses between walking, hopping, sitting, looking around, yawning (more often late at night), dancing, walking to a window's edge to sit and dangle his legs, and climbing the side of the screen (he hangs at the top, then lets go and drops). He turns to face your cursor and waves when it comes close.
- **Situational dialogue:** about 45 rules and 150+ lines, most in all three personalities. Greetings know the time of day, the weekday and holidays. He reacts to being grabbed, thrown, landing hard, riding a window you're dragging, and his window disappearing under him. He comments on what he's doing, and makes rare ambient remarks about the hour, how many windows are open, being hungry or stuffed, or your streak.
- **Away and back:** when you haven't touched the computer for 5 minutes he dozes off, and when you return he wakes and greets you. He knows roughly how long you were gone, so a quick coffee and a long lunch get different lines. This uses only the system idle timer; no keystrokes are recorded.
- He never repeats a line back to back, each kind of remark has a cooldown, and unprompted chatter is limited to one every 45 seconds. Direct reactions (like being thrown) always get a line, and the Talking setting and quiet hours still apply.
- A download landing in your Downloads folder makes him jump with a little "!".
- Fixed: walking to the far-left screen edge could crash a frame (the confused "something went wrong" face), because Electron rejects a window position of -0. Every window move now goes through one checked helper.
- A hard landing that bounces gets one comment, not two.
- Developer flags: `--debug-life` logs his animations and lines; `--debug-climb` makes him climb every time he picks something to do.

## 0.6.0: Soft clay look

- **New look across every screen:** puffy "clay" panels (big rounded corners, top highlight, soft bottom edge, warm shadow), squishy pill buttons that press down and spring back, soft input wells, rounded toggles, and a faint polka-dot background.
- **Fonts:** Fredoka for headings, Nunito for text, bundled with the app so they work offline.
- **79 custom icons** in one hand-drawn style (thick rounded cocoa outline + one pastel fill) replace every emoji: tabs, headings, buttons, the drop menu, foods, all 28 collectibles, achievements, and the Snack Catch drops. Each zone in Kile's World has its own illustration.
- **Warm pastel palette** (cream, peach, butter, mint, lilac, rose, cocoa) plus a cosy **night theme** that follows your Mac's dark mode.
- Kile's speech bubbles and drop menu are softer, with a curved tail and a springy pop-in.
- Menus and messages no longer use emoji.
- **Fix:** after the display sleeps, macOS could drop Kile's window off screen; it's now restored on wake, unlock and display changes.

## 0.5.0: Play

Kile is now a playful desktop creature. The full design and research notes are in [DESIGN.md](DESIGN.md).

- **Desktop physics.** Kile walks along the tops of your windows, falls when he walks off or you close the window, and rides along when you drag it. Pick him up and **throw** him: he bounces off screen edges, squashes on landing (with dust puffs), and gets dizzy after big drops. New *fall* and *held* animations for every skin.
- **Play menu:** 🎾 **Fetch** (fling the ball, he chases, jumps for it and brings it back), 🐾 **Chase my cursor** (runs and jumps after your mouse), 🙈 **Hide & seek** (peeks from a screen edge; hints at 20/40/60 s; daily bonus), 🍓 **Snack Catch** (30-second overlay game with combos, socks and stars).
- **Feed Kile.** Drop files and pick *Feed*: each file is a food (screenshots = cookies, videos = pizza…). Files go to his **tummy**, not the bin: spit them back out any time, and only after a set time (default 14 days) do they move to the system Trash. Fullness, a daily favourite food, and a **snack finder** that spots old screenshots, duplicate downloads, used installers and leftover downloads for you to feed him.
- **Kile's World.** Send him on expeditions to 6 zones (unlocked by level) for 15 min to 8 h. He walks off-screen and comes back with loot, a postcard story and maybe an **egg**. Pat eggs to warm them; they hatch into 12 original **friends**, up to 3 of which follow him around your desktop. Includes a field guide.
- 7 new achievements; expeditions survive restarts; works without the window helper (screen floors only).

## 0.4.0: Way more customization

Based on 2026 trend research: the Y2K and 2010s revival, oversized and slouchy fits, streetwear, techwear and cottagecore, chunky earrings, oversized sunglasses, bucket hats and layered jewellery; avatar-game favourites like headphones, pets, boots, auras and makeup; and classic chibi touches like blush marks, sweat drops and anger marks.

- **Template characters removed.** You start from a blank base, or roll a random look.
- **10 styles:** Streetwear, Y2K, Kawaii, Goth & emo, Cottagecore, Fantasy, Techwear, Sporty, Dark academia, Cozy. Pick one to filter every part list, or hit **🎲 Roll a … look**.
- **Search** every part by name ("wings", "boba", "bow" …).
- **236 parts** (up from about 40), in 20 slots plus colour pickers for everything:
  - Hair: 19 styles (wolf cut, curtain bangs, space buns, hime cut, braids, mohawk, big curls …), dye jobs (tips, streak, split, ombre) with a second colour, ahoge
  - Face: 12 eye styles (star or heart pupils, cat eyes, wink, lashes, tired …), two-colour eyes, 6 eyebrow styles, 9 mouths (cat mouth, fang, smirk, tongue …)
  - Makeup and marks: winged eyeliner, 4 blush styles, freckles, beauty mark, star and heart stickers, glitter, bandages, sweat drop, anger mark
  - Tops: 31 (varsity, puffer, denim, studded leather, flannel, cardigan, sweater vest, school blazer, jersey, track jacket, tactical vest, overalls, lab coat, raincoat, café apron, idol outfit, sundress, kigurumi onesie …) with 8 prints (stripes, plaid, polka dots, stars, hearts, camo, checkerboard)
  - Bottoms: 9 (flared jeans, cargo, wide-leg, pleated skirt …) and shoes: 9 (high-tops, chunky sneakers, platform boots, bunny slippers, rain boots …)
  - Headwear: 23 (bucket hat, backwards cap, beret, bandana, bear beanie, frog hat, cat-ear headphones, devil horns, halo, antennae, elf ears, flower crown, tiara, hood …) plus 11 clips and extras (claw clip, butterfly clips, X pins, sakura, shades on head …)
  - Accessories: 12 face pieces (heart, star and pixel shades, tech visor, monocle, masks …), 6 earring styles, 14 neck pieces (chain, choker, pearls, tie, lanyard, camera, medal …), 17 back items (dragon and fairy wings, guitar, skateboard, jetpack, many tails, bear backpack …)
  - Fun: 16 things to hold (boba, iced coffee, phone, controller, plushie, wand, umbrella, mic …), 9 floating buddies (chick, slime, ghost, drone …), 8 animated auras (sparkles, hearts, bubbles, notes, flames, snow, petals, glitch)
- Undo **and** redo (⌘Z / ⇧⌘Z), "Start over", and characters saved by the old version upgrade automatically.

## 0.3.0: Character Creator

- **Build your own pet** on Kile's chibi body: right-click → *Character Creator…* (or Settings → *Make your own character*).
- Start from a **blank base** (plain tee and shorts) or a preset: Kile, Wandering swordsman, Magical student, Cat kid, Tiny knight. Or hit 🎲 Random.
- **Body & hair:** 9 skin tones (plus any custom colour), 7 hairstyles (messy, spiky, bob, long, twin tails, ponytail, buzz cut), any hair colour, optional ahoge.
- **Face:** 5 eye styles (sparkly, round, sharp, grumpy, sleepy) in any colour, blush, freckles, cheek bandage, glasses, round glasses, shades, eyepatch, cloth mask.
- **Outfits:** T-shirt, hoodie, jacket, sweater, sailor uniform, kimono, martial arts gi, armor, mage robe, with outfit, pants and accent colours.
- **Accessories:** beanie, cap, headband, cat/fox/bunny ears, little horns, big bow, witch hat · goggles, side fox mask, flower or star clip · scarf, bow tie, bell collar, neck headphones · katana, cape, angel or bat wings, backpack, cat or fox tail.
- Live animated preview of all six animations, thumbnails for every part, undo (⌘Z), and level-up hats still sit on top.
- All parts are original, generic anime-style designs, so characters you make are your own.

## 0.2.0: "Kile actually helps"

Ideas came from what works in successful apps: Bongo Cat and Desktop Mate (cosmetics, collecting), Finch and Forest (daily loop, timed adventures, forgiving streaks), Dropover and Yoink (a drag-out file shelf), CleanShot, Raycast and Rectangle (recent items, low CPU, stay out of the way), and common complaints about Desktop Goose and Shimeji (users want size, speed, opacity and "calm" toggles, plus multi-monitor support).

### Big features

1. **Kile notices things.** He watches Downloads (optionally Desktop too). When a new file finishes downloading, he offers a fitting trick: HEIC → JPG, huge videos → email or Discord size, chunky images → 2 MB, WEBP → PNG/JPG, several PDFs → merge. Nothing runs until you click.
2. **Levels and hats.** Every trick, tidy, focus session and taught trick earns XP. There are 12 original hats (sprout → space helmet) that unlock by level and sit on the pet's head in every animation frame.
3. **Focus mode and adventures.** 15, 25 or 50 minute sessions (or your own length). When one ends, Kile goes on an adventure during your break and brings back a collectible (28 items in 4 rarities; longer focus means better odds). Daily streaks are forgiving: every 7 days earns a freeze, and missing a day never "punishes" you.
4. **File shelf.** Drop files and choose "Hold on shelf" (or hold ⌥ while dropping), then drag them back out into any app later. Kile becomes a parking spot between windows.

### 100 quality-of-life updates

**Look and feel**
1. Pet size: Small, Medium, Large, Huge
2. See-through slider (opacity)
3. Turn walking on or off
4. Walking speed: Stroll, Normal, Zoom
5. Choose how long before he falls asleep
6. Talking level: Chatty, Only results, Only problems
7. Quiet hours (no chatter or suggestions overnight)
8. Reduce motion setting
9. Follows the system "reduce motion" preference automatically
10. Snaps to the bottom of the screen when dropped near it
11. Stays on a real screen when monitors are unplugged or rearranged
12. "Reset position" in the menu
13. "Pause for 1 hour" (no walking, talking or suggestions; the pet dims)
14. Time-of-day greetings (morning and evening lines)
15. "Last time we handled N files" summary on the first hello of the day
16. Petting: stroke the mouse over him for a reaction (and a little XP)
17. New speech lines for level ups, focus, adventures and petting, in all 3 personalities
18. Dark-mode windows open with a dark background (no white flash)
19. Clicking a plain speech bubble dismisses it
20. Error bubbles are tinted red and stay up longer

**Speed and system**
21. Menu bar / system tray icon with the full menu
22. Focus countdown shown in the macOS menu bar
23. Start at login
24. Hide the Dock icon (macOS)
25. ⌘⌥P / Ctrl+Alt+P shows or hides the pet
26. ⌘⌥T / Ctrl+Alt+T opens Teach a Trick
27. ⌘⌥F / Ctrl+Alt+F starts or stops focus
28. Animation stops while the screen is locked or the computer sleeps (saves CPU)
29. No wandering on battery power
30. Launching the app twice just says "I'm already here!"
31. Unexpected errors show up in a bubble instead of crashing silently
32. "Start at login" is only touched when you change it

**Running tricks**
33. Job queue: files dropped while he's busy wait their turn
34. Progress bubble ("Step 2 of 3…") with a queue count
35. Cancel button (and a menu item) for the current job
36. Undo: new files go to the Trash, moved files go back
37. Undo for Tidy as well
38. "Recent" menu with the last 8 results
39. Result buttons: Show in folder
40. Result buttons: Open
41. Result buttons: Copy path
42. System notification when a long job finishes (click it to reveal the file)
43. "Saved 12.3 MB" after compressing
44. Drop a folder to use the files inside it
45. Hidden files like .DS_Store are skipped
46. Drop menu shows the file count and total size
47. Arrow keys and Enter work in the drop menu
48. Number keys 1–9 pick a trick instantly
49. Escape closes menus, bubbles and the shelf
50. Remembers your last custom compress size
51. Quick size presets (2, 8, 10, 20, 25 MB)
52. Your most-used tricks come first in the drop menu
53. Taught tricks in the menu are sorted by how often you use them
54. "No tricks for these yet. Teach me one!" instead of an empty menu

**Tidying**
55. Tidy Desktop (as well as Downloads)
56. Tidy leaves files from the last minute alone (still downloading)
57. Tidy confirmation mentions that it can be undone
58. Tidy earns XP and counts toward your streak

**Managing tricks**
59. Turn individual tricks on or off
60. Edit a saved trick in the builder
61. Duplicate a trick
62. Share a trick as a `.pettrick` file
63. Import `.pettrick` files (checked against the trick format first)
64. Shows how often each trick was used and when it was last used
65. "Try it on files…" runs a trick once before you save it
66. ⌘S / Ctrl+S saves in the builder
67. Escape closes the Settings, Teach and Backpack windows
68. Warns when a shortcut clashes with the app's own shortcuts
69. Warns when another trick already uses that shortcut
70. Tells you if a shortcut couldn't be registered (another app owns it)
71. Warns when a merge trick is set up for file types that can't be merged
72. "Forget" asks first and reminds you that your files aren't touched

**Settings and data**
73. Export a backup (settings, tricks, progress)
74. Restore a backup (tricks are re-checked)
75. Reset settings (keeps tricks and progress)
76. Open the data folder
77. Version number shown
78. Shortcut cheat-sheet in Settings
79. Little confirmation toasts ("Backup saved.")
80. Older save files upgrade automatically with new defaults

**Suggestions (Kile notices things)**
81. Also watch the Desktop (optional)
82. "Don't ask again" per kind of suggestion
83. Turn ignored suggestions back on in Settings
84. Never more than one suggestion of a kind every 20 seconds
85. No suggestions during focus, quiet hours or a pause
86. Ignores files the app itself just made (no loops)
87. Waits until a download has finished before suggesting
88. Bonus XP for accepting a suggestion

**Progress and fun**
89. Level-up bubble with a "Wear it" button for the new hat
90. 16 achievements, announced when you earn them
91. Stats: files handled, tricks run, space saved, hours focused, adventures, tricks taught
92. "NEW" badges on freshly found items
93. Duplicate finds are counted (×3)
94. Rarity colours on collectibles
95. A gentle "Fresh streak starts today" instead of a lost streak
96. Level, XP and streak shown at the top of the menu

**Shelf**
97. Double-click the pet to open the shelf
98. Badge on the pet shows how many files are held
99. Thumbnails for shelved images
100. "Use a trick" on everything on the shelf, plus remove/clear (the shelf survives restarts and drops files that were deleted)
