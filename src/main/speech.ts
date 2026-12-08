// What the pet says. Plain built-in lines, no AI and no network.
export type Personality = "chill" | "hype" | "sarcastic";
export const SPEECH_EVENTS = ["hello", "eating", "happy", "confused", "sleep", "teach", "morning", "evening", "levelup", "focusStart", "focusEnd", "back", "petted"] as const;
export type SpeechEvent = (typeof SPEECH_EVENTS)[number];

/** the pet's speech lines, per personality. Add more freely. */
export const DEFAULT_LINES: Record<Personality, Record<SpeechEvent, string[]>> = {
  chill: {
    morning: ["Morning. Coffee first?", "Hey, new day. Let's ease in."],
    evening: ["Evening. Almost done?", "Long day, huh. I got you."],
    levelup: ["Leveled up. Neat.", "Ooh, new level. Nice."],
    focusStart: ["Focus time. I'll keep quiet.", "Go for it. I'll be right here."],
    focusEnd: ["Nice session. Take a breather.", "Done! Stretch a bit."],
    back: ["I'm back. Found something cool.", "Back from my little trip."],
    petted: ["Heh. That's nice.", "Mm, thanks."],
    hello: ["Hey. I'm here if you need me.", "Oh hi. Nice to see you."],
    eating: ["Ooh, a file. Let's see...", "Mm, what've we got here?"],
    happy: ["Done. Easy.", "All sorted. No stress."],
    confused: ["Hmm, that didn't work out.", "Huh. Can we try that differently?"],
    sleep: ["Gonna rest my eyes...", "Zzz..."],
    teach: ["Sure, show me a new one.", "Teach away, I'm listening."],
  },
  hype: {
    morning: ["GOOD MORNING! Let's GO!", "Rise and grind, buddy!"],
    evening: ["Evening hustle! Let's finish strong!", "Still going?! Legend!"],
    levelup: ["LEVEL UP!! WOOO!", "I'm getting STRONGER!"],
    focusStart: ["FOCUS MODE ACTIVATED!", "Let's crush this! I'll be quiet... ish!"],
    focusEnd: ["YOU DID IT! Break time!", "Session complete! Unstoppable!"],
    back: ["I'M BACK! Look what I found!", "Adventure complete! Loot!"],
    petted: ["Hehe! Again! Again!", "Best. Human. Ever."],
    hello: ["LET'S GOOO! I'm ready!", "Hi hi hi! What are we doing?!"],
    eating: ["FILE! YUM!", "Ooh ooh, gimme gimme!"],
    happy: ["BOOM! Nailed it!", "Done! I'm a legend!"],
    confused: ["Whoa, that broke! Try again?", "Oops! I tripped on that one!"],
    sleep: ["Recharging my hype...", "Power nap time!"],
    teach: ["A NEW TRICK?! Yes please!", "Teach me! I'm so ready!"],
  },
  sarcastic: {
    morning: ["Oh, you're up. Wonderful.", "Morning. Let's pretend we're productive."],
    evening: ["Still here? Bold.", "Evening. Shouldn't you be resting?"],
    levelup: ["Level up. Try to contain yourself.", "I'm better now. You're welcome."],
    focusStart: ["Focus. Sure. I'll believe it when I see it.", "Fine, I'll be quiet. For once."],
    focusEnd: ["You actually focused. Impressive.", "Session over. Go touch grass."],
    back: ["I'm back. Did you even notice?", "Went on an adventure. You're welcome."],
    petted: ["Fine. That's... acceptable.", "Don't make it weird."],
    hello: ["Oh good, you're back.", "Ah. The human returns."],
    eating: ["Another file. Thrilling.", "Fine, I'll eat it."],
    happy: ["Done. You're welcome.", "There. Was that so hard?"],
    confused: ["Yeah, no. That didn't work.", "I'm going to pretend that didn't happen."],
    sleep: ["Wake me when it's interesting.", "Nap time. Don't call."],
    teach: ["Oh, a lesson. How exciting.", "Go on, impress me."],
  },
};
