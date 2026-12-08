// Situational dialogue ("barks"). Modelled on the rule-database approach Valve
// described for Left 4 Dead (Elan Ruskin, GDC 2012): every line is tagged with
// the event it answers plus optional conditions about the world. When something
// happens we collect every rule for that event whose conditions all hold, keep
// the MOST SPECIFIC ones (most conditions), and pick a line that hasn't been
// said recently. Generic rules are the fall-back. Pure + testable.

export type Personality = "chill" | "hype" | "sarcastic";

export interface BarkContext {
  personality: Personality;
  name: string;
  hour: number; // 0–23
  weekday: number; // 0 = Sunday
  month: number; // 1–12
  day: number; // 1–31
  awayMinutes?: number; // how long the user was gone
  windows?: number; // visible app windows
  fullness?: number; // 0–100
  impact?: number; // landing speed
  streak?: number;
  level?: number;
  onBattery?: boolean;
  minutesIgnored?: number; // since the user last interacted with the pet
}

type Cond = (c: BarkContext) => boolean;
/** Lines can be shared, or split by personality. {name} {minutes} are filled in. */
type Lines = string[] | Partial<Record<Personality, string[]>>;
export interface Rule { id: string; event: string; when?: Cond[]; lines: Lines; cooldownMin?: number }

// ---------------------------------------------------------------- conditions
const lateNight: Cond = (c) => c.hour >= 23 || c.hour < 4;
const earlyMorning: Cond = (c) => c.hour >= 5 && c.hour < 9;
const morning: Cond = (c) => c.hour >= 5 && c.hour < 12;
const lunch: Cond = (c) => c.hour >= 12 && c.hour < 14;
const evening: Cond = (c) => c.hour >= 18 && c.hour < 23;
const friday: Cond = (c) => c.weekday === 5;
const monday: Cond = (c) => c.weekday === 1;
const weekend: Cond = (c) => c.weekday === 0 || c.weekday === 6;
const date = (m: number, d: number): Cond => (c) => c.month === m && c.day === d;
const halloweenWeek: Cond = (c) => c.month === 10 && c.day >= 25;
const decemberHolidays: Cond = (c) => c.month === 12 && c.day >= 20 && c.day <= 26;
const awayLong: Cond = (c) => (c.awayMinutes ?? 0) >= 120;
const awayMedium: Cond = (c) => (c.awayMinutes ?? 0) >= 20;
const manyWindows: Cond = (c) => (c.windows ?? 0) >= 12;
const tidyDesktop: Cond = (c) => (c.windows ?? 99) <= 1;
const hungry: Cond = (c) => (c.fullness ?? 50) < 15;
const stuffed: Cond = (c) => (c.fullness ?? 0) > 90;
const bigImpact: Cond = (c) => (c.impact ?? 0) > 22;
const longStreak: Cond = (c) => (c.streak ?? 0) >= 7;
const ignoredLong: Cond = (c) => (c.minutesIgnored ?? 0) >= 45;

export const RULES: Rule[] = [
  // ------------------------------------------------ greetings
  { id: "hello", event: "hello", lines: { chill: ["Hey {name}... I mean, hey you.", "Oh hi. Nice to see you."], hype: ["HELLO HELLO HELLO!", "You're here! Best day ever!"], sarcastic: ["Oh. It's you.", "Ah, my favourite human. Probably."] } },
  { id: "hello-morning", event: "hello", when: [morning], lines: { chill: ["Morning. Slow start is fine.", "Morning! Got your coffee?"], hype: ["GOOD MORNING! Let's GO!", "Rise and shine!!"], sarcastic: ["Morning. Allegedly.", "You're up early. Suspicious."] } },
  { id: "hello-early", event: "hello", when: [earlyMorning], lines: ["The birds aren't even up yet.", "So early. I'm still in pyjamas, mentally."] },
  { id: "hello-late", event: "hello", when: [lateNight], lines: { chill: ["Late night, huh? I'll keep you company.", "Night owl mode. Respect."], hype: ["Midnight crew!! Let's go!", "LATE NIGHT PARTY!"], sarcastic: ["Shouldn't you be asleep?", "Ah yes, the responsible hour."] } },
  { id: "hello-monday", event: "hello", when: [monday, morning], lines: ["Monday again. We can do this.", "New week, who dis."] },
  { id: "hello-friday", event: "hello", when: [friday], lines: { chill: ["Friday. The weekend is close.", "It's Friday. Nice."], hype: ["IT'S FRIDAY!!!", "Friday energy!!"], sarcastic: ["Friday. Try not to look too happy."] } },
  { id: "hello-weekend", event: "hello", when: [weekend], lines: ["Weekend! No rush today.", "A computer on the weekend? Bold."] },
  { id: "hello-newyear", event: "hello", when: [date(1, 1)], lines: ["Happy new year!", "New year, same pet. Lucky you."] },
  { id: "hello-valentine", event: "hello", when: [date(2, 14)], lines: ["Happy Valentine's! You're my favourite human.", "Roses are red, I'm on your desktop."] },
  { id: "hello-halloween", event: "hello", when: [halloweenWeek], lines: ["Spooky season! Boo!", "I'd dress up but I'm already adorable."] },
  { id: "hello-december", event: "hello", when: [decemberHolidays], lines: ["Cosy season! Warm drinks for everyone.", "Happy holidays! I want snacks as a present."] },

  // ------------------------------------------------ away and back
  { id: "back", event: "back", when: [awayMedium], lines: { chill: ["Welcome back. I saved your spot.", "Oh, you're back. Nice."], hype: ["YOU'RE BACK!!", "I missed you SO much!"], sarcastic: ["Oh, you remembered me.", "Back already? Took you {minutes} minutes."] } },
  { id: "back-long", event: "back", when: [awayMedium, awayLong], lines: { chill: ["You were gone ages. Everything okay?", "Long break! I napped the whole time."], hype: ["FINALLY! I waited FOREVER!", "You're back!! I counted every minute!"], sarcastic: ["{minutes} minutes. Not that I counted.", "Oh look who decided to come back."] } },
  { id: "away", event: "away", lines: ["Guess I'll nap then...", "Taking five. Or fifty.", "Wake me if anything happens."] },

  // ------------------------------------------------ being handled
  { id: "poke", event: "poke", lines: { chill: ["Hm?", "Hey there.", "Yes?"], hype: ["Hehe! Again!", "Boop!", "That tickles!"], sarcastic: ["Can I help you?", "Personal space?", "I'm busy. Doing nothing."] } },
  { id: "grabbed", event: "grabbed", lines: { chill: ["Easy.", "Okay, we're going somewhere."], hype: ["Launch me!", "Ooh, where to?"], sarcastic: ["Hands.", "I have a route, you know."] }, cooldownMin: 0.3 },
  { id: "thrown", event: "thrown", lines: { chill: ["Alright then.", "Here we go."], hype: ["YES.", "Send it!"], sarcastic: ["Bold.", "Fine. I'll stick it."] }, cooldownMin: 0.2 },
  // Big drops: he rolls out of them. Cool, not hurt.
  { id: "landed-hard", event: "landed", lines: { chill: ["Rolled it.", "Clean enough."], hype: ["Did you SEE that roll?", "Ten out of ten."], sarcastic: ["You're welcome.", "Didn't even feel it."] }, cooldownMin: 0.5 },
  { id: "landed-huge", event: "landed", when: [bigImpact], lines: { chill: ["That was a long way down.", "Okay. Big one."], hype: ["FROM THE TOP!", "Highest drop yet!"], sarcastic: ["Try harder.", "Was that supposed to be scary?"] }, cooldownMin: 0.5 },
  { id: "landed-window", event: "landed-window", lines: ["Stuck it.", "Good surface.", "Mine now."], cooldownMin: 3 },
  { id: "ride", event: "ride", lines: { chill: ["Moving platform. Nice.", "Taking me somewhere?"], hype: ["Moving level!", "Faster!"], sarcastic: ["Smooth driving.", "I didn't ask for a lift."] }, cooldownMin: 2 },
  { id: "floor-gone", event: "floor-gone", lines: ["Hey. I was on that.", "Who closed my window?", "Rude."], cooldownMin: 1 },
  { id: "walked-off", event: "walked-off", lines: ["Meant that.", "Shortcut.", "Yep."], cooldownMin: 3 },

  // ------------------------------------------------ the run
  { id: "route", event: "route", lines: { chill: ["Found a line.", "That one."], hype: ["Line spotted!", "Watch this."], sarcastic: ["Your windows make a decent course.", "Don't move anything."] }, cooldownMin: 4 },
  { id: "route-many", event: "route", when: [manyWindows], lines: ["So many windows. Good course.", "Your desktop's a playground."], cooldownMin: 10 },
  { id: "jump", event: "jump", lines: ["Hup.", "Go.", "Easy."], cooldownMin: 3 },
  { id: "stick", event: "stick", lines: { chill: ["Clean.", "Stuck it."], hype: ["NAILED IT.", "Perfect landing!"], sarcastic: ["Obviously.", "Too easy."] }, cooldownMin: 2 },
  { id: "ledge", event: "ledge", lines: ["Got it.", "Close one.", "Meant to do that."], cooldownMin: 3 },
  { id: "walljump", event: "walljump", lines: { chill: ["And off.", "Kick."], hype: ["FLIP!", "Wall jump!"], sarcastic: ["Show-off? Me? Yes.", "Gravity's optional."] }, cooldownMin: 3 },
  { id: "mantle", event: "mantle", lines: ["And up.", "Easy.", "Hup."], cooldownMin: 5 },
  { id: "perch", event: "perch", lines: { chill: ["Best view on the screen.", "Up here's quiet."], hype: ["King of the desktop!", "Top of the world!"], sarcastic: ["Look at you all the way down there.", "Highest window. Naturally."] }, cooldownMin: 8 },
  { id: "perch-late", event: "perch", when: [lateNight], lines: ["Screen's so bright at night from up here.", "City lights. Well. Window lights."], cooldownMin: 15 },

  // ------------------------------------------------ downtime
  { id: "sit", event: "sit", lines: ["Catching my breath.", "Rest stop."], cooldownMin: 10 },
  { id: "dangle", event: "dangle", lines: ["Good edge.", "Feet hanging. Very important work."], cooldownMin: 10 },
  { id: "climb", event: "climb", lines: ["Wall's a route too.", "Going up."], cooldownMin: 8 },
  { id: "climb-top", event: "climb-top", lines: ["Top.", "Nice and high.", "Okay, dropping."], cooldownMin: 8 },
  { id: "dance", event: "dance", lines: ["Don't look.", "Nobody saw that."], cooldownMin: 10 },
  { id: "yawn", event: "yawn", lines: ["*yawn*", "Long day of running."], cooldownMin: 10 },
  { id: "yawn-late", event: "yawn", when: [lateNight], lines: ["Even runners sleep, you know.", "It's really late."], cooldownMin: 10 },
  { id: "look", event: "look", lines: ["Scouting.", "Planning the next line.", "Hm."], cooldownMin: 12 },
  { id: "wave", event: "wave", lines: { chill: ["Sup.", "Hey."], hype: ["Yo!", "Hey hey."], sarcastic: ["Oh. The cursor.", "Sup, mouse."] }, cooldownMin: 4 },

  // ------------------------------------------------ ambient (unprompted, rare)
  { id: "amb", event: "ambient", lines: { chill: ["Nice day for desktop sitting.", "I like it here.", "Just vibing."], hype: ["Let's do something!", "I'm SO full of energy!"], sarcastic: ["Thrilling as always.", "Living my best desktop life."] } },
  { id: "amb-late", event: "ambient", when: [lateNight], lines: ["It's past midnight. Just saying.", "The screen is very bright at night.", "Bedtime soon? No pressure."] },
  { id: "amb-lunch", event: "ambient", when: [lunch], lines: ["Lunch time? I could eat.", "Is it snack o'clock? It feels like snack o'clock."] },
  { id: "amb-evening", event: "ambient", when: [evening], lines: ["Evening already. Where did the day go?", "Cosy evening vibes."] },
  { id: "amb-windows", event: "ambient", when: [manyWindows], lines: ["So many windows! I could go hiking.", "That's a lot of windows. Like, a LOT."] },
  { id: "amb-tidy", event: "ambient", when: [tidyDesktop], lines: ["Clean desktop. I can see for miles.", "So much room to run around!"] },
  { id: "amb-hungry", event: "ambient", when: [hungry], lines: ["My tummy is rumbling...", "Got any old screenshots? Asking for a friend.", "I'd eat a whole PDF right now."] },
  { id: "amb-stuffed", event: "ambient", when: [stuffed], lines: ["So full. Can't move.", "Food coma..."] },
  { id: "amb-streak", event: "ambient", when: [longStreak], lines: ["We've hung out {streak} days in a row!", "{streak}-day streak. We're basically best friends."] },
  { id: "amb-battery", event: "ambient", when: [(c) => !!c.onBattery], lines: ["We're on battery. I'll walk slowly."] },
  { id: "amb-ignored", event: "ambient", when: [ignoredLong], lines: { chill: ["I'm still here, by the way.", "Just checking you're okay."], hype: ["Play with me! Pleeease!", "I'm SO bored!"], sarcastic: ["Don't mind me. Just existing.", "I'll entertain myself, then."] } },
  { id: "amb-friday-eve", event: "ambient", when: [friday, evening], lines: ["Weekend's basically here!"] },
];

// ---------------------------------------------------------------- the picker

export interface BarkMemory { recent: string[]; ruleLastUsed: Record<string, number> }
export const newMemory = (): BarkMemory => ({ recent: [], ruleLastUsed: {} });

function linesFor(rule: Rule, p: Personality): string[] {
  if (Array.isArray(rule.lines)) return rule.lines;
  return rule.lines[p] ?? rule.lines.chill ?? Object.values(rule.lines)[0] ?? [];
}

function fill(text: string, c: BarkContext): string {
  return text
    .replaceAll("{name}", c.name)
    .replaceAll("{minutes}", String(Math.round(c.awayMinutes ?? 0)))
    .replaceAll("{streak}", String(c.streak ?? 0));
}

/**
 * Most specific matching rules win; within them, avoid lines said recently and
 * rules still cooling down. Returns null when there's nothing fresh to say.
 */
export function pickBark(event: string, c: BarkContext, mem: BarkMemory, now = Date.now(), rand: () => number = Math.random): string | null {
  const ready = RULES.filter(
    (r) => r.event === event && (r.when ?? []).every((f) => f(c)) && now - (mem.ruleLastUsed[r.id] ?? 0) >= (r.cooldownMin ?? 0) * 60_000,
  );
  if (!ready.length) return null;
  const best = Math.max(...ready.map((r) => r.when?.length ?? 0));
  // Try the most specific tier first, then fall back to less specific ones.
  for (let tier = best; tier >= 0; tier--) {
    const rules = ready.filter((r) => (r.when?.length ?? 0) === tier);
    const options = rules.flatMap((r) => linesFor(r, c.personality).map((l) => ({ rule: r, line: l })));
    const fresh = options.filter((o) => !mem.recent.includes(o.line));
    const pool = fresh.length ? fresh : [];
    if (!pool.length) continue;
    const choice = pool[Math.floor(rand() * pool.length) % pool.length];
    mem.ruleLastUsed[choice.rule.id] = now;
    mem.recent = [choice.line, ...mem.recent].slice(0, 24);
    return fill(choice.line, c);
  }
  return null;
}
