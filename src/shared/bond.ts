// The pet's memory of you, the hidden bond score, quick-reply conversations
// and the daily journal. Pure functions (no Electron) so it can be tested.
//
// Design notes (research):
// - Bond works like Animal Crossing friendship: a hidden number that grows with daily
//   contact and talking, never punishes you, and unlocks deeper conversations at levels.
// - Replies follow "accept / reject / deflect": three options, each one doing exactly what
//   it implies (players lose trust when a choice has no visible consequence).
// - Choices are mostly self-expression; only a few trigger actions.
// - Memory is a handful of "flags" and counters (records, your usual hours, favourite app),
//   brought back as callbacks. It forgets the details (only 14 days of hours, 20 moments).

export const BOND_LEVELS = [
  { min: 0, name: "Strangers" },
  { min: 30, name: "Buddies" },
  { min: 80, name: "Crew" },
  { min: 150, name: "Best friends" },
] as const;
export const BOND_MAX = 255;
const DAILY_CHAT_BONUS = 2;
const REPLY_BONUS_CAP = 4; // per day, so talking all day doesn't max it out

export function bondLevel(points: number): number {
  let lvl = 0;
  BOND_LEVELS.forEach((l, i) => points >= l.min && (lvl = i));
  return lvl;
}

// ---------------------------------------------------------------- memory

export interface DayStats {
  day: string; // YYYY-MM-DD
  runs: number; // planned jumps between windows
  jumps: number;
  ledges: number;
  flips: number;
  rolls: number;
  climbs: number;
  thrown: number;
  chats: number;
  minutes: number; // time you were at the computer
  longestJump: number; // px
  longestJumpFrom: string;
  longestJumpTo: string;
  apps: Record<string, number>; // landings per app
  firstHour: number | null;
}

export interface Memory {
  bond: number;
  lastChatDay: string;
  replyBonusToday: number;
  you: string; // what the pet calls you ("" = not told yet)
  firstHours: number[]; // when you showed up, last 14 days
  today: DayStats;
  best: { jump: number; day: string };
  totals: { runs: number; ledges: number; flips: number; days: number };
  favApps: Record<string, number>; // landings per app, slowly forgotten
  moments: { day: string; text: string }[]; // things worth bringing up (last 20)
  journal: { day: string; text: string }[]; // last 60 days
  convLast: Record<string, number>; // conversation id -> last time (ms)
  seen: string[]; // one-off conversations already had
}

export const emptyDay = (day: string): DayStats => ({
  day, runs: 0, jumps: 0, ledges: 0, flips: 0, rolls: 0, climbs: 0, thrown: 0, chats: 0, minutes: 0,
  longestJump: 0, longestJumpFrom: "", longestJumpTo: "", apps: {}, firstHour: null,
});

export const newBond = (day: string): Memory => ({
  bond: 10, lastChatDay: "", replyBonusToday: 0, you: "", firstHours: [], today: emptyDay(day),
  best: { jump: 0, day: "" }, totals: { runs: 0, ledges: 0, flips: 0, days: 0 }, favApps: {},
  moments: [], journal: [], convLast: {}, seen: [],
});

/** Fill in anything missing from an older or damaged save. */
export function sanitizeBond(raw: unknown, day: string): Memory {
  const base = newBond(day);
  if (!raw || typeof raw !== "object") return base;
  const r = raw as Partial<Memory>;
  const num = (v: unknown, d: number) => (typeof v === "number" && Number.isFinite(v) ? v : d);
  return {
    ...base,
    ...r,
    bond: Math.max(0, Math.min(BOND_MAX, num(r.bond, base.bond))),
    today: { ...emptyDay(day), ...(r.today ?? {}) },
    best: { ...base.best, ...(r.best ?? {}) },
    totals: { ...base.totals, ...(r.totals ?? {}) },
    firstHours: Array.isArray(r.firstHours) ? r.firstHours.slice(-14) : [],
    favApps: r.favApps && typeof r.favApps === "object" ? r.favApps : {},
    moments: Array.isArray(r.moments) ? r.moments.slice(0, 20) : [],
    journal: Array.isArray(r.journal) ? r.journal.slice(0, 60) : [],
    convLast: r.convLast && typeof r.convLast === "object" ? r.convLast : {},
    seen: Array.isArray(r.seen) ? r.seen : [],
    you: typeof r.you === "string" ? r.you.slice(0, 30) : "",
  };
}

/**
 * New day: close out yesterday (returned so a journal entry can be written) and
 * start fresh. Favourite apps fade a little each day so old habits are forgotten.
 */
export function rollDay(m: Memory, day: string): DayStats | null {
  if (m.today.day === day) return null;
  const done = m.today;
  const active = done.minutes > 0 || done.runs > 0 || done.chats > 0;
  if (active) m.totals.days += 1;
  for (const k of Object.keys(m.favApps)) {
    m.favApps[k] *= 0.9;
    if (m.favApps[k] < 0.5) delete m.favApps[k];
  }
  m.today = emptyDay(day);
  m.replyBonusToday = 0;
  return active ? done : null;
}

/** Things the pet did or that happened to it (from the movement loop). */
export function recordEvent(m: Memory, event: string, data: { app?: string; from?: string; dist?: number } = {}): string | null {
  const t = m.today;
  let moment: string | null = null;
  switch (event) {
    case "jump":
      t.jumps += 1;
      if (data.dist && data.dist > t.longestJump) {
        t.longestJump = Math.round(data.dist);
        t.longestJumpFrom = data.from ?? "";
        t.longestJumpTo = data.app ?? "";
      }
      if (data.dist && data.dist > m.best.jump + 20 && m.best.jump > 0) moment = `New longest jump: ${Math.round(data.dist)} pixels.`;
      if (data.dist && data.dist > m.best.jump) m.best = { jump: Math.round(data.dist), day: t.day };
      break;
    case "stick":
      t.runs += 1;
      m.totals.runs += 1;
      if (m.totals.runs === 100) moment = "Hit 100 runs.";
      break;
    case "ledge":
      t.ledges += 1;
      m.totals.ledges += 1;
      if (m.totals.ledges === 1) moment = "First ledge catch.";
      break;
    case "walljump":
      t.flips += 1;
      m.totals.flips += 1;
      break;
    case "landed":
      t.rolls += 1;
      break;
    case "climb":
      t.climbs += 1;
      break;
    case "thrown":
      t.thrown += 1;
      if (t.thrown === 10) moment = "Got thrown ten times in one day.";
      break;
  }
  if (data.app && (event === "stick" || event === "mantle" || event === "landed-window")) {
    t.apps[data.app] = (t.apps[data.app] ?? 0) + 1;
    m.favApps[data.app] = (m.favApps[data.app] ?? 0) + 1;
  }
  if (moment) m.moments = [{ day: t.day, text: moment }, ...m.moments].slice(0, 20);
  return moment;
}

/** You're at the computer (called about once a minute). Returns "late"/"early" on the first call of a day. */
export function recordPresence(m: Memory, hour: number, minutes: number): "late" | "early" | null {
  const t = m.today;
  t.minutes += minutes;
  if (t.firstHour !== null) return null;
  t.firstHour = hour;
  const usual = usualFirstHour(m);
  m.firstHours = [...m.firstHours, hour].slice(-14);
  if (usual === null || m.firstHours.length < 4) return null;
  if (hour >= usual + 2) return "late";
  if (hour <= usual - 2) return "early";
  return null;
}

/** Median of the hours you usually show up, once there's enough history. */
export function usualFirstHour(m: Memory): number | null {
  if (m.firstHours.length < 3) return null;
  const s = [...m.firstHours].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}

export function favouriteApp(m: Memory): string | null {
  let best: string | null = null;
  for (const [k, v] of Object.entries(m.favApps)) if (v >= 5 && (!best || v > m.favApps[best])) best = k;
  return best;
}

// ---------------------------------------------------------------- conversations

export type Effect = "run" | "direct" | "follow" | "sit" | "perch" | "climb" | "nap" | "journal" | "setname" | "you:boss" | "you:friend";

export interface Reply {
  label: string; // the button (short)
  answer: string[]; // what the pet says back
  effect?: Effect;
  bond?: number; // extra bond on top of the usual +1
}

export interface TalkContext {
  hour: number;
  bond: number;
  windows: number;
  runsToday: number;
  favApp: string | null;
  best: number;
  you: string;
  name: string;
  lateToday: boolean;
  awayMinutes?: number;
  journalCount: number;
}

export interface Conversation {
  id: string;
  level: number; // minimum bond level
  once?: boolean;
  cooldownH?: number; // hours before it can come up again (default 12)
  when?: (c: TalkContext) => boolean;
  opener: string[];
  replies: [Reply, Reply, Reply];
}

export const CONVERSATIONS: Conversation[] = [
  // ------------------------------------------------ strangers
  {
    id: "intro", level: 0, once: true,
    opener: ["So. You're the one with all these windows."],
    replies: [
      { label: "Yep, that's me", answer: ["Cool. They make a decent course."] },
      { label: "Who are you?", answer: ["{name}. I run. That's the whole bio."] },
      { label: "Sorry about the mess", answer: ["Don't be. Mess is good terrain."], bond: 1 },
    ],
  },
  {
    id: "line", level: 0, cooldownH: 2,
    opener: ["See that window? I could make that.", "There's a good line over there.", "I've got a jump in mind."],
    replies: [
      { label: "Show me", answer: ["Watch.", "Easy."], effect: "run" },
      { label: "Not now", answer: ["Fine. Sitting.", "Your loss."], effect: "sit" },
      { label: "Bet you can't", answer: ["Bet I can.", "Oh, it's on."], effect: "run", bond: 1 },
    ],
  },
  {
    id: "where", level: 0, cooldownH: 3,
    opener: ["Bored. Point me somewhere.", "Where to?", "Give me a destination."],
    replies: [
      { label: "Pick a spot", answer: ["Go on then. Click somewhere."], effect: "direct" },
      { label: "Follow me", answer: ["Lead the way.", "Keep it interesting."], effect: "follow" },
      { label: "Just rest", answer: ["Suit yourself."], effect: "sit" },
    ],
  },
  {
    id: "name", level: 0, once: true, when: (c) => !c.you,
    opener: ["What do I even call you?"],
    replies: [
      { label: "I'll tell you", answer: ["Type it on my journal page. I'll remember."], effect: "setname" },
      { label: "\"Boss\" is fine", answer: ["Boss it is."], effect: "you:boss" },
      { label: "Surprise me", answer: ["Friend, then. Don't make it weird."], effect: "you:friend" },
    ],
  },
  {
    id: "late", level: 0, cooldownH: 20, when: (c) => c.hour >= 23 || c.hour < 4,
    opener: ["It's late. You good?", "Still up?"],
    replies: [
      { label: "Just finishing up", answer: ["Same. One more run."], effect: "run" },
      { label: "Can't sleep", answer: ["Me neither. Watch me climb."], effect: "climb", bond: 1 },
      { label: "Go to sleep", answer: ["...Fine. Night."], effect: "nap" },
    ],
  },
  {
    id: "morning", level: 0, cooldownH: 20, when: (c) => c.hour >= 6 && c.hour < 11,
    opener: ["Morning. Coffee first, or straight to work?"],
    replies: [
      { label: "Coffee", answer: ["Respect."] },
      { label: "Work", answer: ["Bold."] },
      { label: "Neither", answer: ["Chaos. I like it."], bond: 1 },
    ],
  },
  {
    id: "city", level: 0, cooldownH: 24, when: (c) => c.windows >= 8,
    opener: ["{windows} windows open. That's a whole city."],
    replies: [
      { label: "It's fine", answer: ["It's great. For me."] },
      { label: "Too many?", answer: ["For you, maybe. For me, perfect."] },
      { label: "Run it", answer: ["Don't mind if I do."], effect: "run" },
    ],
  },
  {
    id: "stats", level: 0, cooldownH: 20, when: (c) => c.runsToday >= 10,
    opener: ["{runs} runs today. Not bad, right?"],
    replies: [
      { label: "Impressive", answer: ["I know."], bond: 1 },
      { label: "Do more", answer: ["Demanding. Okay."], effect: "run" },
      { label: "Take a break", answer: ["...Yeah. Legs are tired."], effect: "sit" },
    ],
  },
  // ------------------------------------------------ buddies
  {
    id: "favapp", level: 1, cooldownH: 48, when: (c) => !!c.favApp,
    opener: ["I spend a lot of time on {app}. Good floor."],
    replies: [
      { label: "Weird thing to like", answer: ["Flat. Wide. Reliable. What's not to like."] },
      { label: "Take me somewhere new", answer: ["Fine. Point."], effect: "direct" },
      { label: "Same, honestly", answer: ["We have that in common, then."], bond: 1 },
    ],
  },
  {
    id: "dock", level: 1, once: true,
    opener: ["Can I tell you something? The Dock scares me."],
    replies: [
      { label: "Why?", answer: ["Things keep bouncing on it. Unprovoked."] },
      { label: "Me too", answer: ["Finally. Someone gets it."], bond: 2 },
      { label: "It's harmless", answer: ["That's what it wants you to think."] },
    ],
  },
  {
    id: "record", level: 1, cooldownH: 36, when: (c) => c.best > 300,
    opener: ["My longest jump is {best} pixels. I'm beating it today."],
    replies: [
      { label: "Go for it", answer: ["Stand back."], effect: "run" },
      { label: "Be careful", answer: ["Careful is for people who can't roll."] },
      { label: "Show-off", answer: ["Always."], bond: 1 },
    ],
  },
  {
    id: "lateToday", level: 1, cooldownH: 20, when: (c) => c.lateToday,
    opener: ["You're late today. I noticed."],
    replies: [
      { label: "Busy morning", answer: ["Hm. Okay."] },
      { label: "Were you waiting?", answer: ["No. ...A bit."], bond: 2 },
      { label: "Mind your business", answer: ["Rude. Accurate."] },
    ],
  },
  {
    id: "away", level: 1, cooldownH: 6, when: (c) => (c.awayMinutes ?? 0) >= 60,
    opener: ["You were gone {away}. Where'd you go?"],
    replies: [
      { label: "Work stuff", answer: ["Sounds boring. Glad you're back."] },
      { label: "It's a secret", answer: ["Respect."] },
      { label: "Missed me?", answer: ["...No. Maybe."], bond: 2 },
    ],
  },
  // ------------------------------------------------ crew
  {
    id: "scarf", level: 2, once: true,
    opener: ["You never asked about the scarf."],
    replies: [
      { label: "Okay, I'm asking", answer: ["Someone gave it to me. Before the desktop. That's all you get."], bond: 2 },
      { label: "It looks good", answer: ["I know. Thanks."], bond: 1 },
      { label: "Not my business", answer: ["Good answer."] },
    ],
  },
  {
    id: "dream", level: 2, cooldownH: 72,
    opener: ["Had a dream about a screen with no windows. Just floor."],
    replies: [
      { label: "Sounds peaceful", answer: ["Sounds boring."] },
      { label: "Nightmare", answer: ["Exactly."], bond: 1 },
      { label: "I'll open more", answer: ["That's the spirit."], effect: "run" },
    ],
  },
  {
    id: "team", level: 2, cooldownH: 48,
    opener: ["We make a decent team, you and me."],
    replies: [
      { label: "We do", answer: ["Don't get sappy."], bond: 2 },
      { label: "Who carried?", answer: ["Me. Obviously."] },
      { label: "Run with me", answer: ["Keep up."], effect: "follow" },
    ],
  },
  // ------------------------------------------------ best friends
  {
    id: "thanks", level: 3, cooldownH: 96,
    opener: ["Hey. Thanks for not closing me."],
    replies: [
      { label: "Never", answer: ["...Good."], bond: 2 },
      { label: "Don't push it", answer: ["Noted."] },
      { label: "You're welcome", answer: ["Okay, that's enough feelings for today."] },
    ],
  },
  {
    id: "journal", level: 3, cooldownH: 72, when: (c) => c.journalCount >= 3,
    opener: ["I wrote about you in my journal."],
    replies: [
      { label: "Let me read it", answer: ["Don't make it weird."], effect: "journal" },
      { label: "What did you say?", answer: ["That you have too many tabs."] },
      { label: "That's cute", answer: ["It's not cute. It's documentation."], bond: 1 },
    ],
  },
];

const pickOne = <T,>(a: T[], rand: () => number) => a[Math.floor(rand() * a.length) % a.length];

export function fillTalk(text: string, c: TalkContext): string {
  const away = (c.awayMinutes ?? 0) >= 120 ? `${Math.round((c.awayMinutes ?? 0) / 60)} hours` : `${Math.round(c.awayMinutes ?? 0)} minutes`;
  return text
    .replaceAll("{name}", c.name)
    .replaceAll("{you}", c.you || "you")
    .replaceAll("{windows}", String(c.windows))
    .replaceAll("{runs}", String(c.runsToday))
    .replaceAll("{app}", c.favApp ?? "that window")
    .replaceAll("{best}", String(Math.round(c.best)))
    .replaceAll("{away}", away);
}

/** Choose a conversation that fits right now: most specific (has a condition) first, never repeats too soon. */
export function pickConversation(c: TalkContext, m: Memory, now: number, rand: () => number = Math.random, onlyId?: string): Conversation | null {
  const lvl = bondLevel(c.bond);
  const ok = CONVERSATIONS.filter((v) =>
    (!onlyId || v.id === onlyId) &&
    v.level <= lvl &&
    !(v.once && m.seen.includes(v.id)) &&
    now - (m.convLast[v.id] ?? 0) > (v.cooldownH ?? 12) * 3_600_000 &&
    (!v.when || v.when(c)));
  if (!ok.length) return null;
  // The very first chat is always the introduction.
  const intro = ok.find((v) => v.id === "intro");
  if (intro) return intro;
  // One-offs and situational ones win over generic ones, so callbacks actually land.
  const special = ok.filter((v) => v.once || v.when);
  return pickOne(special.length ? special : ok, rand);
}

/** You picked a reply. Updates bond and memory; returns what to say and do. */
export function answer(conv: Conversation, index: number, c: TalkContext, m: Memory, now: number, rand: () => number = Math.random): { text: string; effect?: Effect } {
  const r = conv.replies[Math.max(0, Math.min(2, index))];
  let gain = 0;
  if (m.lastChatDay !== m.today.day) {
    gain += DAILY_CHAT_BONUS;
    m.lastChatDay = m.today.day;
  }
  const extra = Math.min(1 + (r.bond ?? 0), Math.max(0, REPLY_BONUS_CAP - m.replyBonusToday));
  m.replyBonusToday += extra;
  gain += extra;
  m.bond = Math.min(BOND_MAX, m.bond + gain);
  m.convLast[conv.id] = now;
  if (conv.once && !m.seen.includes(conv.id)) m.seen.push(conv.id);
  m.today.chats += 1;
  if (r.effect === "you:boss") m.you = "Boss";
  if (r.effect === "you:friend") m.you = "friend";
  return { text: fillTalk(pickOne(r.answer, rand), c), effect: r.effect };
}

// ---------------------------------------------------------------- journal

const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** A short deadpan diary entry for a finished day. */
export function writeJournal(d: DayStats, m: Memory, name: string, rand: () => number = Math.random): string {
  const [y, mo, da] = d.day.split("-").map(Number);
  const weekday = DAY_NAMES[new Date(y, mo - 1, da).getDay()];
  const parts: string[] = [];
  if (d.runs || d.jumps) {
    let s = `Ran ${d.runs} line${d.runs === 1 ? "" : "s"}`;
    const extras = [d.ledges && `caught ${d.ledges} ledge${d.ledges === 1 ? "" : "s"}`, d.flips && `${d.flips} flip${d.flips === 1 ? "" : "s"}`, d.climbs && `${d.climbs} climb${d.climbs === 1 ? "" : "s"}`].filter(Boolean);
    if (extras.length) s += `, ${extras.join(", ")}`;
    parts.push(s + ".");
  } else {
    parts.push(pickOne(["Rest day. Didn't run much.", "Quiet day. Legs got a break."], rand));
  }
  if (d.longestJump > 0) {
    const route = d.longestJumpFrom && d.longestJumpTo && d.longestJumpFrom !== d.longestJumpTo ? `, ${d.longestJumpFrom} to ${d.longestJumpTo}` : "";
    parts.push(`Longest jump: ${d.longestJump} px${route}.`);
  }
  const top = Object.entries(d.apps).sort((a, b) => b[1] - a[1])[0];
  if (top && top[1] >= 3) parts.push(pickOne([`Spent most of the day on ${top[0]}.`, `${top[0]} was the main floor today.`], rand));
  if (d.thrown >= 3) parts.push(`Got thrown ${d.thrown} times. ${d.thrown >= 8 ? "We need to talk about that." : "Stuck most of them."}`);
  if (d.minutes >= 30) {
    const hours = Math.round(d.minutes / 60);
    parts.push(hours >= 1 ? `You were around for about ${hours} hour${hours === 1 ? "" : "s"}${d.firstHour !== null ? `, from around ${fmtHour(d.firstHour)}` : ""}.` : "You stopped by for a bit.");
  }
  if (d.chats > 0) parts.push(d.chats === 1 ? "We talked once." : `We talked ${d.chats} times.`);
  const lvl = bondLevel(m.bond);
  parts.push(pickOne(
    lvl >= 3 ? ["Good day. Don't tell them I said that.", "Wouldn't change much.", "Best crew on any desktop."]
      : lvl >= 2 ? ["Solid day.", "Not bad. Not bad at all.", "Decent run."]
        : ["Fine.", "It was a day.", "Okay."],
    rand,
  ));
  return `${weekday}. ${parts.join(" ")} – ${name}`;
}

function fmtHour(h: number): string {
  const suffix = h < 12 ? "am" : "pm";
  const hh = h % 12 === 0 ? 12 : h % 12;
  return `${hh}${suffix}`;
}
