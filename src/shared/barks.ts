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
  app?: string; // the app in front (owner name only: never window titles or contents)
  activity?: string; // what you're doing, as a category ("video", "coding"…) from src/shared/activity.ts
  site?: string; // friendly site name ("YouTube"), never a page title
  tags?: string[]; // hints like "tutorial", "cart", "error"
  onMinutes?: number; // minutes on the same activity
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
// What you're doing, judged only from the front app's name.
const appIs = (re: RegExp): Cond => (c) => !!c.app && re.test(c.app);
const coding = appIs(/^(Xcode|Code|Visual Studio Code|Cursor|Terminal|iTerm2?|Warp|Ghostty|WebStorm|IntelliJ IDEA|PyCharm|Android Studio|Sublime Text|Zed|Nova)$/i);
const music = appIs(/^(Spotify|Music|Apple Music|SoundCloud|TIDAL|Deezer)$/i);
const browsing = appIs(/^(Safari|Google Chrome|Chrome|Firefox|Arc|Microsoft Edge|Brave Browser|Opera|Orion)$/i);
/** Calls and screen shares: he keeps unprompted chatter to himself. */
export const isMeetingApp = (app?: string) => !!app && /^(zoom|facetime|microsoft teams|teams|ms-teams|webex|cisco webex|discord|google meet|skype|slack huddle)/i.test(app);
const design = appIs(/^(Figma|Sketch|Adobe Photoshop.*|Adobe Illustrator.*|Procreate|Affinity.*|Blender|Pixelmator Pro)$/i);
const writing = appIs(/^(Pages|Microsoft Word|Notes|Notion|Obsidian|Google Docs|Bear|Ulysses|TextEdit)$/i);
const gaming = appIs(/^(Steam|Minecraft|Epic Games Launcher|Battle\.net|League of Legends|Roblox)$/i);
const mail = appIs(/^(Mail|Outlook|Microsoft Outlook|Spark|Gmail)$/i);
// What you're doing (from the front tab or app; see src/shared/activity.ts).
const doing = (k: string): Cond => (c) => c.activity === k;
const on = (site: string): Cond => (c) => c.site === site;
const tag = (t: string): Cond => (c) => !!c.tags?.includes(t);
const onFor = (min: number): Cond => (c) => (c.onMinutes ?? 0) >= min;
const notLate: Cond = (c) => !lateNight(c);
/** Added to rules about a title hint so they beat the plain per-site lines. */
const hinted: Cond = (c) => !!c.tags?.length;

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

  // ------------------------------------------------ you directing them
  { id: "direct", event: "direct", lines: { chill: ["On it.", "Got it."], hype: ["On my way!", "Watch this route!"], sarcastic: ["Fine. Going.", "Bossy. Okay."] }, cooldownMin: 0.1 },
  { id: "direct-fail", event: "direct-fail", lines: ["Can't get there from here.", "No line to that one.", "Nope. Too far."], cooldownMin: 0.1 },
  { id: "arrived", event: "arrived", lines: { chill: ["Here.", "Made it."], hype: ["Nailed the route!", "Done!"], sarcastic: ["You're welcome.", "Was that so hard? (No.)"] }, cooldownMin: 0.1 },
  { id: "follow", event: "follow", lines: ["Lead the way.", "Move it. I'm right behind you.", "Okay. Go."], cooldownMin: 0.1 },
  { id: "follow-end", event: "follow-end", lines: ["Lost interest? Me too.", "Good run.", "Okay, I'm done chasing you."], cooldownMin: 0.1 },
  // ------------------------------------------------ remembering your routine
  { id: "late-today", event: "late-today", lines: ["You're late today.", "Later than usual. Noted."], cooldownMin: 600 },
  { id: "early-today", event: "early-today", lines: ["You're early. Suspicious.", "Early today. Big plans?"], cooldownMin: 600 },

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
  // More everyday chatter, so it takes a long time to hear a repeat.
  { id: "amb-2", event: "ambient", lines: {
    chill: ["Your cursor moves so gracefully.", "Just thinking about routes.", "I counted your windows. Twice.", "This is a nice desktop. Good energy.", "I could nap. I could also not nap.", "Breathe in. Breathe out. Okay, back to running."],
    hype: ["I bet I could jump across ALL your windows.", "Did you know I'm the fastest desktop runner? Probably.", "Every window is a new LEVEL!", "Give me a file! Any file! I'm ready!", "I've been training. Ask me to do a flip."],
    sarcastic: ["I'm not saying I'm bored, but I alphabetised your windows in my head.", "Nice wallpaper. Did you pick that?", "Another thrilling day in pixel paradise.", "I'm technically working right now.", "You know you can talk to me, right? Double-click. It's not hard."],
  } },
  { id: "amb-hint-chat", event: "ambient", lines: ["Double-click me if you want to chat.", "Got a question? Double-click me."], cooldownMin: 240 },
  { id: "amb-hint-skill", event: "ambient", lines: ["You can teach me skills. Like “when I take a screenshot, copy it”.", "I can learn tricks. Right-click me and pick Teach a Trick."], cooldownMin: 360 },
  { id: "amb-morning", event: "ambient", when: [morning], lines: { chill: ["Morning light hits different on a screen.", "Slow morning? Same."], hype: ["Morning energy! Let's crush it!", "New day, new jumps!"], sarcastic: ["Mornings. Who invented these.", "Coffee first, conversation later."] } },
  { id: "amb-monday", event: "ambient", when: [monday], lines: ["Mondays are just Fridays in disguise. A very good disguise.", "Surviving Monday. Barely."] },
  { id: "amb-weekend", event: "ambient", when: [weekend], lines: ["Working on a weekend? I'll allow it.", "Weekend mode: run less, sit more."] },
  // What you're up to (by app name only).
  { id: "amb-coding", event: "ambient", when: [coding], lines: { chill: ["Coding again? You've got this.", "Remember to save. And commit. And stretch."], hype: ["CODE WIZARD AT WORK!", "Ship it! Ship it!"], sarcastic: ["Have you tried turning it off and on again?", "It works on my machine. I live on your machine.", "Missing semicolon. Probably."] }, cooldownMin: 30 },
  { id: "amb-music", event: "ambient", when: [music], lines: { chill: ["Good tunes.", "I'm vibing. Quietly."], hype: ["This one SLAPS!", "Dance break?!"], sarcastic: ["Your taste is... a taste.", "I'll allow this song."] }, cooldownMin: 30 },
  { id: "amb-browsing", event: "ambient", when: [browsing], lines: { chill: ["Find anything good?", "Lots of tabs, huh."], hype: ["The internet! So many windows to climb!", "What are we looking up?!"], sarcastic: ["Just one more tab, right?", "Researching. Sure."] }, cooldownMin: 40 },
  { id: "amb-design", event: "ambient", when: [design], lines: ["Ooh, making something pretty?", "Can I be in it? I'm very photogenic."], cooldownMin: 40 },
  { id: "amb-writing", event: "ambient", when: [writing], lines: ["Writing something? I'll stay quiet.", "Words are hard. You're doing great."], cooldownMin: 40 },
  { id: "amb-gaming", event: "ambient", when: [gaming], lines: { chill: ["Game time. Nice.", "Good luck in there."], hype: ["GAMER MODE!", "Carry the team!"], sarcastic: ["Touch grass later?", "Bet I'd be better at it."] }, cooldownMin: 40 },
  { id: "amb-mail", event: "ambient", when: [mail], lines: ["Emails. My condolences.", "Inbox zero is a myth."], cooldownMin: 60 },

  // ------------------------------------------------ what you're doing (event "activity": you just started; "activity-long": a while now)
  { id: "act-video", event: "activity", when: [doing("video")], lines: { chill: ["Ooh, what are we watching?", "Movie time? I'll be quiet.", "Scoot over, I want to watch too."], hype: ["VIDEO TIME! Popcorn?!", "Ooh ooh, what is it?!"], sarcastic: ["Just one more video, right?", "Productivity, I see."] }, cooldownMin: 20 },
  { id: "act-yt", event: "activity", when: [doing("video"), on("YouTube")], lines: { chill: ["YouTube time. Nice.", "What's on YouTube today?"], hype: ["YOUTUBE! Is it a good one?!", "Hit like for me!"], sarcastic: ["The algorithm has you again.", "\"Just one video.\" Classic."] }, cooldownMin: 20 },
  { id: "act-shorts", event: "activity", when: [doing("video"), tag("shorts"), hinted], lines: { chill: ["Shorts... careful, they're endless.", "Scroll, scroll, scroll."], hype: ["SHORTS! Swipe swipe swipe!"], sarcastic: ["Ah, the infinite scroll. Good luck.", "Your attention span called. It's busy."] }, cooldownMin: 20 },
  { id: "act-netflix", event: "activity", when: [doing("video"), on("Netflix")], lines: { chill: ["Netflix and chill. Literally.", "What show is it?"], hype: ["BINGE MODE!", "No spoilers but I'm excited!"], sarcastic: ["\"Are you still watching?\" Yes. Yes you are."] }, cooldownMin: 30 },
  { id: "act-video-late", event: "activity", when: [doing("video"), lateNight], lines: { chill: ["Late night watching. Cosy.", "One more episode? Sure."], hype: ["MIDNIGHT MOVIE!"], sarcastic: ["One more episode. Sure.", "Sleep is overrated, apparently."] }, cooldownMin: 30 },
  { id: "act-tutorial", event: "activity", when: [doing("video"), tag("tutorial"), hinted], lines: ["Learning something? Smart.", "Tutorial time. Take notes!", "Ooh, a how-to. I'll watch too."], cooldownMin: 30 },
  { id: "act-video-music", event: "activity", when: [doing("video"), tag("music"), hinted], lines: ["Good song?", "I can hear the vibes from here.", "Is this a bop? It looks like a bop."], cooldownMin: 30 },
  { id: "act-video-gaming", event: "activity", when: [doing("video"), tag("gaming"), hinted], lines: ["Watching gameplay? I could do that jump.", "Ooh, gaming video!"], cooldownMin: 30 },
  { id: "act-video-animals", event: "activity", when: [doing("video"), tag("animals"), hinted], lines: ["Is that an animal video? I'm jealous.", "Cuter than me? Impossible."], cooldownMin: 30 },
  { id: "act-trailer", event: "activity", when: [doing("video"), tag("trailer"), hinted], lines: ["A trailer! Are we going to see it?", "Ooh, looks exciting."], cooldownMin: 30 },
  { id: "act-stream", event: "activity", when: [doing("stream")], lines: { chill: ["Watching a stream? Say hi to chat.", "Live stuff is fun."], hype: ["POG! Stream time!"], sarcastic: ["Chat is wild today, I bet."] }, cooldownMin: 30 },
  { id: "act-social", event: "activity", when: [doing("social")], lines: { chill: ["Catching up on stuff?", "Anything good out there?"], hype: ["Ooh, anything funny?!", "Show me the memes!"], sarcastic: ["Doomscrolling. Classic.", "Touch grass after this?"] }, cooldownMin: 25 },
  { id: "act-tiktok", event: "activity", when: [doing("social"), on("TikTok")], lines: { chill: ["TikTok time. Careful, it eats hours.", "Any good dances? I could learn."], hype: ["TIKTOK! Teach me a dance!"], sarcastic: ["See you in three hours.", "Five minutes. Sure."] }, cooldownMin: 25 },
  { id: "act-reddit", event: "activity", when: [doing("social"), on("Reddit")], lines: ["Reddit rabbit hole?", "Upvote something for me.", "Any good threads?"], cooldownMin: 30 },
  { id: "act-coding", event: "activity", when: [doing("coding")], lines: { chill: ["Code time. I'll keep it down.", "Building something cool?"], hype: ["CODING! Ship it!", "Go go go, dev mode!"], sarcastic: ["Copy-paste champion at work.", "Have you tried turning it off and on again?"] }, cooldownMin: 30 },
  { id: "act-github-pr", event: "activity", when: [doing("coding"), tag("pr"), hinted], lines: { chill: ["Reviewing a PR? Be nice.", "Pull request time."], hype: ["MERGE IT! (after review)", "LGTM! Probably!"], sarcastic: ["LGTM. I didn't read it either.", "Nit: everything."] }, cooldownMin: 30 },
  { id: "act-error", event: "activity", when: [tag("error")], lines: { chill: ["Hunting a bug? You'll get it.", "Errors happen. Deep breath."], hype: ["We will DEFEAT this bug!"], sarcastic: ["Have you tried reading the error? Kidding.", "It's always a missing comma."] }, cooldownMin: 30 },
  { id: "act-docs", event: "activity", when: [doing("docs")], lines: { chill: ["Writing something? I'll keep quiet.", "Words are hard. You're doing great."], hype: ["You've got this! Type type type!"], sarcastic: ["The blank page stares back.", "Deadline soon?"] }, cooldownMin: 30 },
  { id: "act-learning", event: "activity", when: [doing("learning")], lines: { chill: ["Study mode! I'll keep quiet.", "Learning stuff. Proud of you."], hype: ["BIG BRAIN TIME!", "You're gonna ace it!"], sarcastic: ["Studying? Who are you?", "Look at you, being responsible."] }, cooldownMin: 30 },
  { id: "act-shopping", event: "activity", when: [doing("shopping")], lines: { chill: ["Shopping? Find anything nice?", "Ooh, window shopping."], hype: ["Add to cart... for me?!", "BUY ME A HAT!"], sarcastic: ["Do you need it though?", "Your wallet just flinched."] }, cooldownMin: 30 },
  { id: "act-cart", event: "activity", when: [doing("shopping"), tag("cart"), hinted], lines: ["Checkout time? Did you add something for me?", "The cart is getting full...", "Final answer?"], cooldownMin: 30 },
  { id: "act-music", event: "activity", when: [doing("music")], lines: { chill: ["Good tunes?", "I'm vibing. Quietly."], hype: ["DJ time! Turn it up!", "Dance break?!"], sarcastic: ["I'll allow this song.", "Your taste is... a taste."] }, cooldownMin: 30 },
  { id: "act-news", event: "activity", when: [doing("news")], lines: ["Anything big happen?", "Reading the news. Very grown-up.", "Hopefully some good news today."], cooldownMin: 40 },
  { id: "act-mail", event: "activity", when: [doing("mail")], lines: { chill: ["Emails. You've got this.", "Inbox time."], hype: ["INBOX ZERO! Let's go!"], sarcastic: ["Emails. My condolences.", "Inbox zero is a myth."] }, cooldownMin: 40 },
  { id: "act-inbox-full", event: "activity", when: [doing("mail"), tag("inbox-full"), hinted], lines: ["That's... a lot of unread emails.", "Your inbox needs a hug."], cooldownMin: 120 },
  { id: "act-ai", event: "activity", when: [doing("ai")], lines: { chill: ["Talking to another AI? I'm right here, you know.", "Asking the big brains?"], hype: ["Ooh, robot friends!"], sarcastic: ["Cheating on me with another AI?", "I could have answered that. Probably."] }, cooldownMin: 30 },
  { id: "act-games", event: "activity", when: [doing("games")], lines: { chill: ["Game time. Nice.", "Good luck in there."], hype: ["GAMER MODE!", "Carry the team!"], sarcastic: ["Bet I'd be better at it.", "Touch grass later?"] }, cooldownMin: 30 },
  { id: "act-search", event: "activity", when: [doing("search")], lines: ["Looking something up?", "Ask me first next time!", "Googling. Very mysterious."], cooldownMin: 40 },
  { id: "act-design", event: "activity", when: [doing("design")], lines: ["Ooh, making something pretty?", "Can I be in it? I'm very photogenic."], cooldownMin: 30 },
  { id: "act-calendar", event: "activity", when: [doing("calendar")], lines: ["Busy week?", "Don't forget to block out nap time."], cooldownMin: 60 },
  { id: "act-food", event: "activity", when: [tag("food")], lines: ["Is that food? I'm suddenly hungry.", "Make extra for me."], cooldownMin: 60 },

  { id: "long-video", event: "activity-long", when: [doing("video"), onFor(45)], lines: { chill: ["That's a long watch. Stretch break?", "Still watching? Comfy."], hype: ["MARATHON MODE!"], sarcastic: ["Still watching? I'm asking for Netflix.", "This is a lot of \"one more\"."] }, cooldownMin: 45 },
  { id: "long-social", event: "activity-long", when: [doing("social"), onFor(30)], lines: { chill: ["Been scrolling a while. Water break?", "Your thumb must be tired."], hype: ["Scroll champion! Maybe a break though?"], sarcastic: ["Still scrolling. The internet doesn't end, you know.", "That's half an hour of scrolling. Just saying."] }, cooldownMin: 45 },
  { id: "long-coding", event: "activity-long", when: [doing("coding"), onFor(60)], lines: { chill: ["An hour of coding! Stretch?", "Nice focus. Blink a bit."], hype: ["ONE HOUR OF CODE! Legend!"], sarcastic: ["Still going. The bug is winning?"] }, cooldownMin: 60 },
  { id: "long-learning", event: "activity-long", when: [doing("learning"), onFor(40)], lines: ["Long study session. Proud of you!", "Brain break? You earned one."], cooldownMin: 60 },
  { id: "long-docs", event: "activity-long", when: [doing("docs"), onFor(45)], lines: ["Still writing? You're on a roll.", "Lots of words today. Stretch?"], cooldownMin: 60 },
  { id: "long-games", event: "activity-long", when: [doing("games"), onFor(60), notLate], lines: ["Big gaming session! Water?", "An hour in. Snack break?"], cooldownMin: 60 },
  { id: "long-late", event: "activity-long", when: [onFor(30), lateNight], lines: { chill: ["It's late. Bed soon?", "Night owl... maybe wrap up?"], hype: ["Midnight grind! But sleep is cool too!"], sarcastic: ["It's past midnight. Just saying.", "Sleep: have you heard of it?"] }, cooldownMin: 60 },

  // ------------------------------------------------ new reactions
  { id: "petted", event: "petted", lines: { chill: ["Mm. That's nice.", "Okay, a bit more.", "Heh. Thanks."], hype: ["AGAIN! AGAIN!", "Best. Pats. Ever.", "Hehehe!"], sarcastic: ["Fine. You may continue.", "I'm only tolerating this.", "...Don't stop."] } },
  { id: "petted-late", event: "petted", when: [lateNight], lines: ["Sleepy pats. Best pats.", "Mm. Bedtime soon."] },
  { id: "dizzy", event: "dizzy", lines: { chill: ["Whoa... room's spinning.", "Okay. Give me a sec."], hype: ["AGAIN! No wait. Dizzy.", "Wheee... ugh."], sarcastic: ["Was that necessary?", "I'm filing a complaint.", "Which one of you is the real you?"] }, cooldownMin: 0.2 },
  { id: "stretch", event: "stretch", lines: ["Mmmh. Stretch.", "Gotta stay limber.", "Ahh, that's better."], cooldownMin: 10 },
  { id: "sneeze", event: "sneeze", lines: ["Achoo! Dusty pixels.", "Excuse me.", "Bless me."], cooldownMin: 15 },
  { id: "dance-own", event: "dance", when: [music], lines: ["This song though!", "Can't help it."], cooldownMin: 10 },
  { id: "chat-open", event: "chat-open", lines: { chill: ["What's up?", "Talk to me."], hype: ["Chat time!", "Ask me anything!"], sarcastic: ["You rang?", "Yes? I'm listening. Barely."] }, cooldownMin: 0.1 },
  { id: "screenshot", event: "screenshot", lines: { chill: ["Snap. Copied it.", "Got your screenshot."], hype: ["SNAP! Copied!", "Click! It's on your clipboard!"], sarcastic: ["Copied. Paste away.", "Screenshot secured."] }, cooldownMin: 0.05 },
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
    .replaceAll("{streak}", String(c.streak ?? 0))
    .replaceAll("{site}", c.site ?? "that")
    .replaceAll("{on}", String(Math.round(c.onMinutes ?? 0)));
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
