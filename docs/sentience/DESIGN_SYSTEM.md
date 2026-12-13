# Design system: Kile 2.0

Builds on the existing "soft clay" look (DESIGN.md, `src/renderer/src/styles.css` tokens:
`--peach`, `--butter`, `--mint`, `--lilac`, `--rose`, `--clay`, Fredoka/Nunito). Nothing new
replaces the character. Intelligence shows up *through* him.

## The character shows the work

| Assistant state | Animation (existing rows) | Badge by his head | Meaning |
|---|---|---|---|
| listening | `look` (held) | red 🎙, pulsing (still with reduced motion) | microphone is on, push-to-talk |
| thinking | `think` (held) | 💭 bobbing | a model is working |
| speaking | `talk` (via speech bubble) | 💬 | streaming an answer |
| processing | `think` | ⚙︎ | an action or trick is running |
| awaiting confirmation | `look` | yellow **?** | he needs your yes (card in chat) |
| success | `happy` (2.2 s) | mint ✓ | done |
| error | `confused` (2.2 s) | rose ! | something failed (message says what) |

Rules: no new sprite rows (every existing skin and saved character keeps working); the badge is
`pointer-events: none` so click-through is unchanged; success/error fall back to idle after 2.5 s;
parkour animations (`PHYS_FIRST`) still win over mood animations so running/climbing isn't interrupted.

## Speech bubble first, then a panel

1. **Bubble:** short answers and results (≤ 90 characters mirrored from chat), reminders with a
   "Got it" button, results with Show/Open/Undo (0.14).
2. **Chat panel** (`#chat`, 360×480): full answers, confirmation cards, attachments, mic. Every pet
   message carries a small source tag ("command · this computer", "Apple on-device model",
   "Anthropic · cloud, your key").
3. **Command Center** (`#center`): the full surface, below.

## Confirmation card

Yellow outline (`--butter-d`), the app's sentence ("Run “compress-email” on big.mov. Originals are kept;
results get new names."), **Yes, do it** (mint, autofocused) and **No**. After answering it shows
"You said yes/no" or "Expired"; it can't be clicked twice.

## Command Center

Left rail (keyboard: 1–9 and 0 switch sections, Tab moves through everything; every item is a real `button`), content on the right:
Home · Chat · Commands · Workflows · Workspaces · Reminders · Memory · System · Characters · Settings.

- **Home:** what Kile can do now (brain, awareness level, voice), next reminder, recent actions.
- **Commands:** every registered action with its risk class and whether it's allowed; examples you can click to send to chat.
- **Workflows:** taught tricks with trigger, steps, run now, edit, on/off and run history (the dry run lives in Teach a Trick).
- **Workspaces:** named sets of apps/folders/links; open, edit, delete; "use my open apps" (Mac).
- **Reminders:** upcoming list with cancel.
- **Memory:** every memory, editable inline, delete, export, import, forget all.
- **System:** live system info (refresh), action history (clear), developer mode (pick repo, git status, notes).
- **Characters:** opens the Character Creator and Wardrobe (existing windows).
- **Settings:** the assistant settings (brain, keys, permissions, awareness, voice) + a button to the classic Settings window.

No dead buttons: anything unavailable on this OS or not set up is hidden or explains what's needed.

## Accessibility

- Reduced motion: the OS setting or Settings → reduce motion stills the pet's badge; the chat mic pulse follows the OS setting.
- Keyboard: chat input autofocus, Enter to send, Esc stops an answer (or closes), confirmation
  "Yes" autofocused, Command Center tab-navigable with visible `:focus-visible` rings, number keys switch sections.
- Screen readers: chat log is `role="log" aria-live="polite"`, mic button has `aria-pressed`, badge has
  `role="status"` with a text label.
- Colour is never the only signal (badges have icons and labels).
