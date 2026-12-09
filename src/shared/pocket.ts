// The "pocket brain": instant, offline answers with no model at all.
// It handles commands ("follow me", "take a nap"), questions about the pet and you,
// time/date and arithmetic. Anything it doesn't recognise returns null, and the app hands
// the message to the big brain (Apple's on-device model) when the Mac has one, or answers
// with a shrug line otherwise (Windows, older Macs).
// Pure functions: easy to test, costs microseconds.

export type Personality = "chill" | "hype" | "sarcastic";
export type PocketEffect = "run" | "sit" | "perch" | "climb" | "nap" | "follow" | "direct" | "journal" | "teach" | "settings" | "customize";

export interface PocketContext {
  name: string; // the pet's name
  you: string; // what the pet calls you ("" = unknown)
  personality: Personality;
  bondName: string; // "Strangers", "Buddies", ...
  runsToday: number;
  bestJump: number;
  favApp: string;
  now: Date;
  /** What the user seems to be doing ("watching videos on YouTube for about 12 minutes"), or "". */
  doing?: string;
}

export interface PocketReply {
  text: string;
  effect?: PocketEffect;
  /** set when the user told the pet what to call them */
  setYou?: string;
  /** animation to play with the answer */
  anim?: "laugh" | "love" | "dance";
  /** a reminder or timer to set: fire after `ms` and say `what` */
  remind?: { ms: number; what: string };
}

/** "10 min", "1 hour", "90 seconds", "an hour", "half an hour" → milliseconds. */
export function durationMs(text: string): number | null {
  const t = text.trim();
  if (/^(a |one )?half (an )?hour$/.test(t)) return 30 * 60_000;
  const m = /^(\d+(?:\.\d+)?|an?|one)\s*(s|secs?|seconds?|m|mins?|minutes?|h|hrs?|hours?)$/.exec(t);
  if (!m) return null;
  const n = /^(an?|one)$/.test(m[1]) ? 1 : parseFloat(m[1]);
  const unit = m[2][0];
  const ms = n * (unit === "s" ? 1000 : unit === "m" ? 60_000 : 3_600_000);
  return ms >= 1000 && ms <= 24 * 3_600_000 ? ms : null;
}

function remindIntent(text: string, c: PocketContext, r: () => number): PocketReply | null {
  const D = "(\\d+(?:\\.\\d+)?\\s*(?:s|secs?|seconds?|m|mins?|minutes?|h|hrs?|hours?)|an? (?:hour|minute)|half an hour)";
  let what = "", dur = "";
  let m = new RegExp(`^remind me (?:in|after) ${D} (?:to |that |about )?(.+)$`).exec(text);
  if (m) [dur, what] = [m[1], m[2]];
  else if ((m = new RegExp(`^remind me (?:to |that |about )?(.+?) in ${D}$`).exec(text))) [what, dur] = [m[1], m[2]];
  else if ((m = new RegExp(`^(?:set (?:a |an )?)?timer (?:for )?${D}$`).exec(text)) || (m = new RegExp(`^${D} timer$`).exec(text))) [dur, what] = [m[1], ""];
  if (!dur) return null;
  const ms = durationMs(dur);
  if (!ms) return { text: "I can remind you from 1 second up to 24 hours away. Try “remind me in 20 min to stretch”." };
  const nice = ms >= 3_600_000 ? `${+(ms / 3_600_000).toFixed(1)} h` : ms >= 120_000 ? `${+(ms / 60_000).toFixed(1)} min` : `${Math.round(ms / 1000)} s`;
  what = what.replace(/^(to|that|about)$/, "").replace(/[?.!]+$/, "").replace(/\bmy\b/g, "your").replace(/\bi\b/g, "you").trim();
  return {
    remind: { ms, what },
    text: what
      ? say(v(["Okay. In {t} I'll remind you to {w}.", "Noted: {w}, {t} from now.", "I've got it. {w} in {t}."], ["GOT IT! {t} from now: {w}!", "{w} in {t}! I won't forget!", "Reminder LOCKED IN: {w}, {t}!"], ["Fine. {t}. I'll nag you about “{w}”.", "{w} in {t}. Write it on your hand too, maybe.", "Sure. I'm a pet AND a calendar now. {t}."]), c.personality, r, { t: nice, w: what })
      : say(v(["Timer set: {t}.", "{t} on the clock.", "Okay, {t}. Starting now."], ["{t} TIMER! GO GO GO!", "Clock's ticking! {t}!", "{t}! Ready, set, GO!"], ["Timer set. {t}. Tick tock.", "{t}. I'll be counting. Loudly.", "Fine, {t}. Don't make me come get you."]), c.personality, r, { t: nice }),
  };
}

const pick = <T,>(a: T[], r: () => number) => a[Math.floor(r() * a.length) % a.length];

/** Lower-case, strip punctuation that doesn't matter, squash spaces. */
export function normalise(s: string): string {
  return s
    .toLowerCase()
    .replace(/[’']/g, "'")
    .replace(/[^\p{L}0-9'+\-*/×÷.,?%^() ]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

type Voice = Record<Personality, string[]>;
const say = (v: Voice, p: Personality, r: () => number, fill: Record<string, string>) =>
  pick(v[p], r).replace(/\{(\w+)\}/g, (_, k) => fill[k] ?? "");

interface Intent {
  id: string;
  /** whole-message patterns (tested against the normalised text) */
  match: RegExp[];
  reply: (ctx: PocketContext, m: RegExpMatchArray, r: () => number) => PocketReply | null;
}

const v = (chill: string[], hype: string[], sarcastic: string[]): Voice => ({ chill, hype, sarcastic });

// ---- commands: always handled here, never sent to the model (reliable + instant)

const COMMANDS: Intent[] = [
  {
    id: "follow",
    match: [/^(follow|come with) me\b/, /^(come here|here boy|heel)$/],
    reply: (c, _m, r) => ({ effect: "follow", text: say(v(["Right behind you."], ["ON YOUR TAIL!"], ["Fine. Lead the way, I guess."]), c.personality, r, {}) }),
  },
  {
    id: "nap",
    match: [/^(go to sleep|take a nap|nap time|have a nap|go nap|go take a nap|sleep now|bedtime|sleep|nap)\b/],
    reply: (c, _m, r) => ({ effect: "nap", text: say(v(["Nap time. Wake me if you need me."], ["POWER NAP! Back soon!"], ["Finally, someone gets it. Goodnight."]), c.personality, r, {}) }),
  },
  {
    id: "climb",
    match: [/^(climb|scale|wall ?run|do (some )?parkour)\b/],
    reply: (c, _m, r) => ({ effect: "climb", text: say(v(["On it."], ["WATCH THIS!"], ["Sure, I'll just defy gravity for you."]), c.personality, r, {}) }),
  },
  {
    id: "run",
    match: [/^(do a (trick|stunt|flip|jump)|show off|go for a run|run around|jump around|do something cool|run|jump|flip)\b/],
    reply: (c, _m, r) => ({ effect: "run", text: say(v(["Okay, one lap."], ["LET'S GOOO!"], ["Performing on command. Very dignified."]), c.personality, r, {}) }),
  },
  {
    id: "sit",
    match: [/^(sit down|sit still|stay put|chill out|calm down|sit|stay)$/],
    reply: (c, _m, r) => ({ effect: "sit", text: say(v(["Sitting. Comfy."], ["Sitting! Look how still I am!"], ["Sitting. Like a good little program."]), c.personality, r, {}) }),
  },
  {
    id: "perch",
    match: [/^(perch|get on (a|the|this) window|sit on (a|the) window)\b/],
    reply: (c, _m, r) => ({ effect: "perch", text: say(v(["Heading up."], ["TO THE TOP!"], ["Up I go. Again."]), c.personality, r, {}) }),
  },
  {
    id: "direct",
    match: [/^(go somewhere|go over there|move over|go to (a|the) (spot|window))\b/],
    reply: (c, _m, r) => ({ effect: "direct", text: say(v(["Show me where."], ["Point and I'm THERE!"], ["Point. I'll pretend I chose it."]), c.personality, r, {}) }),
  },
  {
    id: "journal",
    match: [/^(open |show me )?(your |the )?(journal|diary)$/, /^what did we do (today|yesterday)\b/],
    reply: (c, _m, r) => ({ effect: "journal", text: say(v(["Here's my journal."], ["MY JOURNAL! Read it!"], ["Reading my diary. Bold."]), c.personality, r, {}) }),
  },
  {
    id: "teach",
    match: [/^(i want to |let me )?(teach you|learn a (new )?trick|new trick)\b/],
    reply: (c, _m, r) => ({ effect: "teach", text: say(v(["Sure, show me."], ["A NEW TRICK?!"], ["Teach me, oh wise one."]), c.personality, r, {}) }),
  },
  {
    id: "teach-how",
    match: [/^(how (do|can) i |can i |can you |could you )?(teach|learn|make|add|create|set up)( you| me)? (?:(?:a|an|new|some|another) )*(skills?|tricks?|automations?)\b/, /^(what|which) (skills|tricks) (do you|can you)\b/],
    reply: () => ({ effect: "teach", text: "Easy: describe it in one sentence, like “when I take a screenshot, copy it to my clipboard”. I'll build it, you check it and save. Opening Teach a Trick." }),
  },
  {
    id: "customize",
    match: [/^(change (your|how you) look|new outfit|customi[sz]e you|character creator)\b/],
    reply: (c, _m, r) => ({ effect: "customize", text: say(v(["Makeover time."], ["MAKEOVER!"], ["Was something wrong with this look?"]), c.personality, r, {}) }),
  },
];

// ---- facts about the pet and you (the model can't know these reliably)

const FACTS: Intent[] = [
  {
    id: "call-me",
    match: [/^(?:please )?(?:call me|my name is|my name's|i'm called|you can call me) (\p{L}[\p{L}' -]{0,28})$/u],
    reply: (c, m, r) => {
      // "call me later", "call me back": not a name.
      if (/^(later|back|tomorrow|tonight|maybe|soon|anytime|whenever|again|now|crazy|when)\b/.test(m[1])) return null;
      const raw = m[1].trim().replace(/(^|[\s'-])(\p{L})/gu, (_x, a, b) => a + b.toUpperCase());
      return { setYou: raw, text: say(v(["Got it, {you}."], ["{you}! LOVE IT!"], ["{you}. Fine. Noted."]), c.personality, r, { you: raw }) };
    },
  },
  {
    id: "my-name",
    match: [/\b(what'?s|what is|do you know|say) my name\b/, /\bwho am i\b/],
    reply: (c, _m, r) =>
      c.you
        ? { text: say(v(["You're {you}."], ["{you}! Obviously!"], ["{you}. I do listen, sometimes."]), c.personality, r, { you: c.you }) }
        : { text: say(v(["You haven't told me. Say “call me …”."], ["I don't know yet! Say “call me …”!"], ["No idea. Try “call me …”, I'll try to care."]), c.personality, r, {}) },
  },
  {
    id: "your-name",
    match: [/\b(what'?s|what is) your name\b/, /\bwho are you\b/, /\bwhat are you\b/],
    reply: (c, _m, r) => ({ text: say(v(["I'm {name}. I live on your desktop."], ["I'm {name}! Desktop parkour champion!"], ["{name}. The tiny thing running across your windows."]), c.personality, r, { name: c.name }) }),
  },
  {
    id: "how-are-you",
    match: [/^(how are you|how're you|how are u|how you doing|how's it going|you good|you okay|you ok|sup|what'?s up)\b/],
    reply: (c, _m, r) => ({
      text: say(
        v(
          ["Pretty good. {runs} runs today.", "Chill. Just hanging out on your windows."],
          ["AMAZING! {runs} runs today!", "Feeling unstoppable!"],
          ["Living the dream. On your desktop.", "{runs} runs today and zero thanks. Great."],
        ),
        c.personality, r, { runs: String(c.runsToday) },
      ),
    }),
  },
  {
    id: "bond",
    match: [/\b(are we friends|do you like me|our (bond|friendship)|how close are we|what are we)\b/],
    reply: (c, _m, r) => ({ text: say(v(["We're {bond}. I like it."], ["We're {bond}! Best duo!"], ["Officially: {bond}. Don't push it."]), c.personality, r, { bond: c.bondName }) }),
  },
  {
    id: "stats",
    match: [/\b(best jump|longest jump|how many (runs|jumps)|your stats|personal best)\b/],
    reply: (c, _m, r) => ({
      text: say(v(["{runs} runs today. Best jump ever: {best}px."], ["{runs} RUNS TODAY! Record jump: {best}px!"], ["{runs} runs today. Best jump {best}px. You're welcome."]), c.personality, r, {
        runs: String(c.runsToday),
        best: String(Math.round(c.bestJump)),
      }),
    }),
  },
  {
    id: "fav-app",
    match: [/\b(favou?rite (app|window)|where do you like to (sit|hang))\b/],
    reply: (c, _m, r) =>
      c.favApp
        ? { text: say(v(["{app}. Good ledge."], ["{app}! Best window EVER!"], ["{app}. Don't tell the others."]), c.personality, r, { app: c.favApp }) }
        : { text: "Haven't picked one yet." },
  },
  {
    id: "what-am-i-doing",
    match: [/\b(what am i doing|what (do|does) it look like i'?m doing|guess what i'?m doing|what am i up to)\b/],
    reply: (c, _m, r) =>
      c.doing
        ? { text: say(v(["Looks like you're {doing}."], ["You're {doing}! I see everything! (Well, the site name.)"], ["You're {doing}. Not judging. Much."]), c.personality, r, { doing: c.doing }) }
        : { text: "Not sure! I only peek at the app or site name, and I can't tell right now." },
  },
  {
    id: "what-can-you-do",
    match: [/^(what can you do|what do you do|help|commands)$/],
    reply: (c) => ({
      text: "Drop files on me to convert, shrink, merge PDFs or rip audio. I can follow you, nap, climb, show off, go where you point, or remind you (“remind me in 20 min to stretch”). Or just ask me stuff.",
    }),
  },
];

// ---- maths, time, date

function timeIntent(text: string, c: PocketContext): PocketReply | null {
  if (/\b(what time|the time|time is it)\b/.test(text)) return { text: `It's ${c.now.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}.` };
  if (/\b(what day|what'?s the date|today'?s date|what date)\b/.test(text)) return { text: `It's ${c.now.toLocaleDateString([], { weekday: "long", month: "long", day: "numeric" })}.` };
  return null;
}

/** Tiny safe arithmetic: numbers, + - * / ^ % and brackets. No eval. */
export function calc(expr: string): number | null {
  const src = expr.replace(/×|x/g, "*").replace(/÷/g, "/").replace(/,/g, "").replace(/\s+/g, "");
  if (!/^[0-9+\-*/^%().]+$/.test(src) || !/[0-9]/.test(src) || !/[+\-*/^%]/.test(src.replace(/^-/, ""))) return null;
  let i = 0;
  const peek = () => src[i];
  const num = (): number => {
    if (peek() === "(") {
      i++;
      const v = add();
      if (peek() !== ")") throw 0;
      i++;
      return v;
    }
    if (peek() === "-") return i++, -num();
    const m = /^\d*\.?\d+/.exec(src.slice(i));
    if (!m) throw 0;
    i += m[0].length;
    return parseFloat(m[0]);
  };
  const pow = (): number => {
    const b = num();
    if (peek() === "^") return i++, Math.pow(b, pow());
    return b;
  };
  const mul = (): number => {
    let v = pow();
    while (peek() === "*" || peek() === "/" || peek() === "%") {
      const op = src[i++];
      const r = pow();
      v = op === "*" ? v * r : op === "/" ? v / r : v % r;
    }
    return v;
  };
  const add = (): number => {
    let v = mul();
    while (peek() === "+" || peek() === "-") {
      const op = src[i++];
      const r = mul();
      v = op === "+" ? v + r : v - r;
    }
    return v;
  };
  try {
    const v = add();
    return i === src.length && Number.isFinite(v) ? v : null;
  } catch {
    return null;
  }
}

function mathIntent(raw: string, c: PocketContext, r: () => number): PocketReply | null {
  // "2 plus 2 times 3", "15 percent of 80", "10 divided by 4"
  let text = raw
    .replace(/\b(\d+(?:\.\d+)?)\s*(?:%|percent) of\b/g, "$1/100*")
    .replace(/\bplus\b/g, "+").replace(/\bminus\b/g, "-")
    .replace(/\b(times|multiplied by)\b/g, "*").replace(/\b(divided by|over)\b/g, "/")
    .replace(/\bto the power of\b/g, "^").replace(/\bsquared\b/g, "^2");
  const m = /^(?:what'?s|what is|calculate|compute|how much is)?\s*([0-9+\-*/x×÷^%()., ]+?)\s*(?:=|\?)*$/.exec(text);
  if (!m) return null;
  // "2024-01-05", "555-1234": dates and phone numbers, not sums.
  if (/^\d+(-\d+)+$/.test(m[1].trim()) && !/^(what'?s|what is|calculate|compute|how much is)\b/.test(raw)) return null;
  const val = calc(m[1]);
  if (val === null) return null;
  const n = Math.abs(val) >= 1e15 ? val.toPrecision(4) : Number.isInteger(val) ? String(val) : String(Math.round(val * 1e6) / 1e6);
  return { text: say(v(["{n}."], ["{n}! Math WIZARD!"], ["{n}. You had a calculator, you know."]), c.personality, r, { n }) };
}

// ---- greetings / thanks / goodbyes

const JOKES = [
  "Why did the computer go to the doctor? It had a virus. I had to jump over it.",
  "I tried to catch some fog earlier. I mist.",
  "Why don't skeletons fight each other? They don't have the guts.",
  "What do you call a pet that lives on a desktop? A screen saver. Wait, that's me.",
  "I told my wallpaper a joke. It cracked up.",
  "Why was the JPEG sad? It felt compressed.",
  "Parallel lines have so much in common. Shame they'll never meet.",
  "I'd tell you a UDP joke, but you might not get it.",
];

const SMALLTALK: Intent[] = [
  {
    id: "joke",
    // Only plain "tell me a joke": "a joke about cats" goes to the big brain for a custom one.
    match: [/^(tell me a |say a |got a |know any |another |one more )?jokes?( please)?$/, /^make me laugh$/],
    reply: (_c, _m, r) => ({ text: pick(JOKES, r), anim: "laugh" }),
  },
  {
    id: "love",
    match: [/^(i love you|love you|you'?re (cute|the best|awesome|adorable)|good (boy|girl|buddy))\b/],
    reply: (c, _m, r) => ({ anim: "love", text: say(v(["Aw. You too.", "That's nice to hear."], ["I LOVE YOU TOO!!", "BEST HUMAN!"], ["Ew. ...Thanks, though.", "I know. But thanks.", "Gross. Say it again.", "Stop. ...Okay, don't stop."]), c.personality, r, {}) }),
  },
  {
    id: "dance",
    match: [/^(dance|do a dance|bust a move|let'?s dance)\b/],
    reply: (c, _m, r) => ({ anim: "dance", text: say(v(["Okay, a little one."], ["DANCE PARTY!"], ["Nobody films this."]), c.personality, r, {}) }),
  },
  {
    id: "hello",
    match: [/^(hi|hey|hello|yo|hiya|howdy|good (morning|afternoon|evening))( there| \w+)?[ !.]*$/],
    reply: (c, _m, r) => ({ text: say(v(["Hey{comma}{you}."], ["HEY{comma}{you}!!"], ["Oh. Hi{comma}{you}."]), c.personality, r, { you: c.you, comma: c.you ? " " : "" }) }),
  },
  {
    id: "thanks",
    match: [/^(thanks|thank you|thx|ty|cheers|nice|good (boy|job)|well done|cool)\b[ !.]*$/],
    reply: (c, _m, r) => ({ text: say(v(["Anytime."], ["YESSS! Anytime!"], ["I know. I'm great."]), c.personality, r, {}) }),
  },
  {
    id: "bye",
    match: [/^(bye|goodbye|see ya|see you|later|gn|good ?night)\b[ !.]*$/],
    reply: (c, _m, r) => ({ text: say(v(["Later."], ["BYE! Come back soon!"], ["Finally, some peace."]), c.personality, r, {}) }),
  },
];

const ALL = [...COMMANDS, ...FACTS, ...SMALLTALK];

/** Try to answer instantly. Returns null when the message needs a real brain. */
export function pocketReply(message: string, c: PocketContext, r: () => number = Math.random): PocketReply | null {
  const text = normalise(message);
  if (!text) return null;
  // Long messages are real questions; only commands/facts inside short messages count.
  const short = text.split(" ").length <= 9;
  const reminder = remindIntent(text, c, r);
  if (reminder) return reminder;
  const math = mathIntent(text, c, r);
  if (math) return math;
  const t = timeIntent(text, c);
  if (t && short) return t;
  if (!short) return null;
  // "hey kile, can you please follow me" -> "follow me"
  const name = normalise(c.name);
  let core = text.replace(/[?!.,]+$/g, "").trim();
  for (let k = 0; k < 4; k++) {
    const next = core
      .replace(new RegExp(`^(hey|ok|okay|yo|oi)\\b,? ?`), "")
      .replace(name ? new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b,? ?`) : /^$^/, "")
      .replace(/^(please|pls|can you|could you|would you|will you|go ahead and|just)\b,? ?/, "")
      .trim();
    if (next === core) break;
    core = next;
  }
  core = core.replace(/ (please|pls|for me|now|buddy|mate)$/, "").trim();
  // Keyboard mash ("asdfgh", "jjjjj"): no vowels, one repeated letter, or a key row. Don't waste the big brain on it.
  if (/^[a-z]{4,}$/.test(core) && (!/[aeiouy]/.test(core) || /^(.)\1+$/.test(core) || /^(asdf|qwer|zxcv|hjkl)/.test(core)))
    return { text: say(v(["Did your cat walk on the keyboard?", "Bless you?"], ["KEYBOARD SMASH! Same!", "AAAA! Me too!"], ["Gesundheit.", "Cool. Very articulate."]), c.personality, r, {}) };
  for (const intent of ALL) {
    for (const re of intent.match) {
      const m = core.match(re) ?? (intent.id === "hello" || intent.id === "thanks" || intent.id === "bye" ? text.match(re) : null);
      if (m) {
        const out = intent.reply(c, m, r);
        if (out) return out;
      }
    }
  }
  return null;
}

/** What to say when nothing understood the message and there's no big brain. */
export function shrug(c: PocketContext, r: () => number = Math.random): string {
  return say(
    v(
      ["Hmm, that's beyond my tiny brain. Try “what can you do”.", "No idea, honestly. Ask me something simpler?"],
      ["Whoa, that's too big for my brain! Try “what can you do”!", "I don't know that one! But I can do a FLIP!"],
      ["I'm a desktop pet, not a search engine.", "No clue. Try “what can you do”, genius."],
    ),
    c.personality, r, {},
  );
}

function partOfDay(h: number) {
  return h < 5 ? "night" : h < 12 ? "morning" : h < 17 ? "afternoon" : h < 22 ? "evening" : "night";
}

/** Persona for the big brain. Kept short: the on-device model has a small context window. */
export function brainInstructions(c: PocketContext): string {
  const tone = {
    chill: 'relaxed, warm and easygoing. Example: "Canberra. Everyone guesses Sydney, no stress."',
    hype: 'excited and energetic, with the odd caps-lock word. Example: "CANBERRA! Bet you thought Sydney, huh?!"',
    sarcastic: 'dry and teasing but kind underneath. Example: "Canberra. Not Sydney, shockingly."',
  }[c.personality];
  return [
    `You are ${c.name}, a tiny character who lives on the user's computer desktop, runs and climbs across their windows, and does file chores (converting images, shrinking files, merging PDFs, pulling audio from videos) when files are dropped on you.`,
    `Your personality is ${tone}.`,
    c.you ? `You call the user "${c.you}".` : "",
    `You and the user are at bond level "${c.bondName}".`,
    // Coarse on purpose: the persona only changes (and the chat restarts) a few times a day.
    `It is ${c.now.toLocaleDateString("en", { weekday: "long" })} ${partOfDay(c.now.getHours())}.`,
    "Always answer the question directly and correctly in your first sentence, then add a short touch of personality. Never dodge a question or tell the user to look it up.",
    "Keep answers short: one or two sentences, under 40 words, unless the user asks for more detail. Plain text only, no markdown or lists.",
    "If you're not sure a fact is right, say so plainly instead of guessing. Never make up facts, numbers or quotes.",
    "You cannot browse the internet or see the user's screen or files. Sometimes you're told which kind of app or website they have open; trust that and use it naturally.",
  ]
    .filter(Boolean)
    .join(" ");
}
