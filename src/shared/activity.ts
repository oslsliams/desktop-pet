// What you're doing, worked out from the front app and (for browsers) the front tab.
// Pure and testable. The URL and title are used only here, in memory, to pick a
// category; they are never saved, logged or sent anywhere. Sensitive or private
// pages become "private", and he says nothing about them.

export type ActivityKind =
  | "video" | "stream" | "social" | "coding" | "docs" | "learning" | "shopping" | "music"
  | "news" | "mail" | "ai" | "games" | "search" | "design" | "calendar" | "browsing"
  | "meeting" | "private";

export interface Activity {
  kind: ActivityKind;
  /** A short friendly site name ("YouTube"), never the page title. */
  site?: string;
  /** Extra hints read from the title, e.g. "tutorial", "music", "cart". */
  tags: string[];
}

export interface TabInfo { url?: string; title?: string; incognito?: boolean }

type SiteRule = { re: RegExp; site: string; kind: ActivityKind };

// Matched against the host name (and for a few, the path).
const SITES: SiteRule[] = [
  { re: /(^|\.)music\.youtube\.com$/, site: "YouTube Music", kind: "music" },
  { re: /(^|\.)(youtube\.com|youtu\.be)$/, site: "YouTube", kind: "video" },
  { re: /(^|\.)netflix\.com$/, site: "Netflix", kind: "video" },
  { re: /(^|\.)(disneyplus\.com|hulu\.com|max\.com|hbomax\.com|primevideo\.com|tv\.apple\.com|crunchyroll\.com|paramountplus\.com|peacocktv\.com|vimeo\.com)$/, site: "streaming", kind: "video" },
  { re: /(^|\.)(twitch\.tv|kick\.com)$/, site: "Twitch", kind: "stream" },
  { re: /(^|\.)tiktok\.com$/, site: "TikTok", kind: "social" },
  { re: /(^|\.)instagram\.com$/, site: "Instagram", kind: "social" },
  { re: /(^|\.)(x\.com|twitter\.com)$/, site: "X", kind: "social" },
  { re: /(^|\.)reddit\.com$/, site: "Reddit", kind: "social" },
  { re: /(^|\.)(facebook\.com|threads\.net|threads\.com|bsky\.app|tumblr\.com|pinterest\.[a-z.]+|snapchat\.com|linkedin\.com)$/, site: "social media", kind: "social" },
  { re: /(^|\.)(github\.com|gitlab\.com|bitbucket\.org)$/, site: "GitHub", kind: "coding" },
  { re: /(^|\.)(stackoverflow\.com|stackexchange\.com|developer\.mozilla\.org|npmjs\.com|pypi\.org|vercel\.com|netlify\.com|codepen\.io|replit\.com|leetcode\.com|localhost|127\.0\.0\.1)$/, site: "dev stuff", kind: "coding" },
  { re: /(^|\.)docs\.google\.com$/, site: "Google Docs", kind: "docs" },
  { re: /(^|\.)(notion\.so|notion\.site|office\.com|onedrive\.live\.com|dropbox\.com|overleaf\.com|craft\.do|coda\.io)$/, site: "docs", kind: "docs" },
  { re: /(^|\.)(khanacademy\.org|quizlet\.com|coursera\.org|edx\.org|udemy\.com|duolingo\.com|brilliant\.org|chegg\.com|instructure\.com|classroom\.google\.com|desmos\.com|wolframalpha\.com|wikipedia\.org|britannica\.com|blackboard\.com|canvas\.[a-z.]+|schoology\.com|gimkit\.com|kahoot\.it)$/, site: "school stuff", kind: "learning" },
  { re: /(^|\.)(amazon\.[a-z.]+|ebay\.[a-z.]+|etsy\.com|aliexpress\.com|temu\.com|shein\.com|walmart\.com|target\.com|bestbuy\.com|ikea\.com|zara\.com|asos\.com|nike\.com|stockx\.com|depop\.com|vinted\.[a-z.]+)$/, site: "shopping", kind: "shopping" },
  { re: /(^|\.)(open\.spotify\.com|soundcloud\.com|bandcamp\.com|music\.apple\.com)$/, site: "music", kind: "music" },
  { re: /(^|\.)(bbc\.co\.uk|bbc\.com|cnn\.com|nytimes\.com|theguardian\.com|theverge\.com|reuters\.com|apnews\.com|news\.ycombinator\.com|washingtonpost\.com|techcrunch\.com|espn\.com)$/, site: "the news", kind: "news" },
  { re: /(^|\.)(mail\.google\.com|outlook\.live\.com|outlook\.office\.com|mail\.yahoo\.com|proton\.me|mail\.proton\.me)$/, site: "email", kind: "mail" },
  { re: /(^|\.)(chatgpt\.com|chat\.openai\.com|claude\.ai|gemini\.google\.com|perplexity\.ai|copilot\.microsoft\.com|character\.ai|poe\.com)$/, site: "an AI chat", kind: "ai" },
  { re: /(^|\.)(chess\.com|lichess\.org|roblox\.com|itch\.io|store\.steampowered\.com|steamcommunity\.com|poki\.com|crazygames\.com|coolmathgames\.com|nytimes\.com\/games|wordle)$/, site: "games", kind: "games" },
  { re: /(^|\.)(figma\.com|canva\.com|dribbble\.com|behance\.net|excalidraw\.com|miro\.com)$/, site: "design stuff", kind: "design" },
  { re: /(^|\.)calendar\.google\.com$/, site: "your calendar", kind: "calendar" },
  { re: /(^|\.)(meet\.google\.com|zoom\.us|teams\.microsoft\.com|teams\.live\.com|whereby\.com|webex\.com|discord\.com)$/, site: "a call", kind: "meeting" },
];

// Pages he should never comment on: money, health, logins, adult sites, private
// windows. Matched against the host, and a few words in the title.
const SENSITIVE_HOST = /(bank|banking|paypal|venmo|cash\.app|wise\.com|revolut|monzo|chase\.com|wellsfargo|citi\.com|capitalone|amex|americanexpress|schwab|fidelity|vanguard|robinhood|coinbase|binance|kraken|irs\.gov|hmrc|tax|mychart|patient|health|clinic|hospital|nhs\.uk|pharmacy|therapy|betterhelp|talkspace|plannedparenthood|webmd|accounts\.google\.com|login\.|signin\.|auth\.|1password|bitwarden|lastpass|dashlane|onlyfans|porn|xvideos|xnxx|xhamster|chaturbate|tinder|bumble|hinge|grindr|okcupid)/i;
const SENSITIVE_TITLE = /\b(sign in|log in|login|password|bank|statement|diagnos|prescription|therapy|onlyfans|nsfw|porn)\b/i;

/** Title-only rules (Windows gives us window titles, not URLs). Checked in order. */
const TITLE_SITES: { re: RegExp; site: string; kind: ActivityKind }[] = [
  { re: /YouTube Music/i, site: "YouTube Music", kind: "music" },
  { re: /- YouTube\b|\bYouTube$/i, site: "YouTube", kind: "video" },
  { re: /\bNetflix\b/i, site: "Netflix", kind: "video" },
  { re: /\bTwitch\b/i, site: "Twitch", kind: "stream" },
  { re: /\bTikTok\b/i, site: "TikTok", kind: "social" },
  { re: /\bInstagram\b/i, site: "Instagram", kind: "social" },
  { re: /\bReddit\b|\br\/\w+/i, site: "Reddit", kind: "social" },
  { re: /\/ X$|on X:|\bTwitter\b/i, site: "X", kind: "social" },
  { re: /\bGitHub\b|\bGitLab\b/i, site: "GitHub", kind: "coding" },
  { re: /Stack Overflow/i, site: "dev stuff", kind: "coding" },
  { re: /Google Docs|Google Sheets|Google Slides/i, site: "Google Docs", kind: "docs" },
  { re: /\bNotion\b/i, site: "docs", kind: "docs" },
  { re: /\bQuizlet\b|Khan Academy|\bCoursera\b|\bDuolingo\b|Wikipedia|\bCanvas\b|Google Classroom|Desmos/i, site: "school stuff", kind: "learning" },
  { re: /Amazon\.|\bAmazon\b|\beBay\b|\bEtsy\b|\bTemu\b|\bSHEIN\b/i, site: "shopping", kind: "shopping" },
  { re: /\bSpotify\b|SoundCloud/i, site: "music", kind: "music" },
  { re: /\bGmail\b|Outlook|Inbox \(/i, site: "email", kind: "mail" },
  { re: /\bChatGPT\b|\bClaude\b|\bGemini\b|Perplexity/i, site: "an AI chat", kind: "ai" },
  { re: /Chess\.com|lichess|\bRoblox\b|\bitch\.io\b/i, site: "games", kind: "games" },
  { re: /\bFigma\b|\bCanva\b/i, site: "design stuff", kind: "design" },
  { re: /Google Calendar/i, site: "your calendar", kind: "calendar" },
  { re: /Google Meet|\bMeet -|Zoom Meeting|Microsoft Teams/i, site: "a call", kind: "meeting" },
  { re: / - Google Search$| - Bing$|DuckDuckGo/i, site: "search", kind: "search" },
];

/** Hints from the title. Only these words survive; the title itself is dropped. */
function titleTags(title: string, kind: ActivityKind): string[] {
  const t = title.toLowerCase();
  const tags: string[] = [];
  if (/tutorial|how to|explained|course|lecture|lesson|learn\b/.test(t)) tags.push("tutorial");
  if (/\blo-?fi\b|music video|official (audio|video)|\blyrics?\b|\bplaylist\b|\bmix\b/.test(t)) tags.push("music");
  if (/trailer/.test(t)) tags.push("trailer");
  if (/\bminecraft\b|\bfortnite\b|\broblox\b|gameplay|speedrun|let's play/.test(t)) tags.push("gaming");
  if (/\bcats?\b|\bkittens?\b|\bdogs?\b|\bpupp(y|ies)\b/.test(t)) tags.push("animals");
  if (/cart|basket|checkout/.test(t) && kind === "shopping") tags.push("cart");
  if (/pull request|\bpr\b|merge request|#\d+/.test(t) && kind === "coding") tags.push("pr");
  if (/\bissues?\b/.test(t) && kind === "coding") tags.push("issue");
  if (/error|exception|undefined|cannot|failed|not working|segfault/.test(t)) tags.push("error");
  if (/recipe|cooking|bake/.test(t)) tags.push("food");
  if (/shorts\b/.test(t)) tags.push("shorts");
  if (/inbox \((\d{3,})\)/.test(t)) tags.push("inbox-full");
  return tags;
}

function hostOf(url: string): { host: string; path: string } | null {
  try {
    const u = new URL(url);
    if (!/^https?:$/.test(u.protocol)) return null;
    return { host: u.hostname.replace(/^www\./, "").toLowerCase(), path: u.pathname };
  } catch {
    return null;
  }
}

/** Is this app a web browser? (Front-app name on Mac, process name on Windows.) */
export const isBrowserApp = (app?: string) =>
  !!app && /^(safari|safari technology preview|google chrome|google chrome canary|chrome|chromium|arc|microsoft edge|msedge|brave browser|brave|vivaldi|opera|orion|firefox|zen|dia)$/i.test(app);

/** Work out the activity for a browser tab. Returns "private" for anything sensitive. */
export function classifyTab(tab: TabInfo): Activity {
  if (tab.incognito) return { kind: "private", tags: [] };
  const title = tab.title ?? "";
  if (SENSITIVE_TITLE.test(title)) return { kind: "private", tags: [] };
  const h = tab.url ? hostOf(tab.url) : null;
  if (tab.url && !h) return { kind: "browsing", tags: [] }; // about:, file:, chrome:
  if (h) {
    if (SENSITIVE_HOST.test(h.host)) return { kind: "private", tags: [] };
    if (h.host === "google.com" || /^google\.[a-z.]+$/.test(h.host) || h.host === "bing.com" || h.host === "duckduckgo.com") {
      if (/^\/(search)?$/.test(h.path) || h.path.startsWith("/search")) return { kind: "search", site: "search", tags: titleTags(title, "search") };
    }
    if (h.host.endsWith("youtube.com") && h.path.startsWith("/shorts")) return { kind: "video", site: "YouTube", tags: ["shorts", ...titleTags(title, "video")] };
    for (const r of SITES) if (r.re.test(h.host)) return { kind: r.kind, site: r.site, tags: r.kind === "meeting" ? [] : titleTags(title, r.kind) };
    return { kind: "browsing", tags: titleTags(title, "browsing") };
  }
  // No URL (Windows): go by the title.
  for (const r of TITLE_SITES) if (r.re.test(title)) return { kind: r.kind, site: r.site, tags: r.kind === "meeting" ? [] : titleTags(title, r.kind) };
  if (/private browsing|incognito|inprivate/i.test(title)) return { kind: "private", tags: [] };
  return { kind: "browsing", tags: titleTags(title, "browsing") };
}

// Desktop apps (by owner/process name), for when the front app isn't a browser.
const APPS: { re: RegExp; site: string; kind: ActivityKind }[] = [
  { re: /^(xcode|code|visual studio code|cursor|terminal|iterm2?|warp|ghostty|webstorm|intellij idea|pycharm|android studio|sublime text|zed|nova|windowsterminal|devenv|powershell|cmd)$/i, site: "code", kind: "coding" },
  { re: /^(spotify|music|apple music|tidal|deezer)$/i, site: "music", kind: "music" },
  { re: /^(figma|sketch|adobe photoshop.*|photoshop|adobe illustrator.*|illustrator|procreate|affinity.*|blender|pixelmator pro|krita|aseprite)$/i, site: "design stuff", kind: "design" },
  { re: /^(pages|microsoft word|winword|notes|notion|obsidian|bear|ulysses|textedit|notepad)$/i, site: "writing", kind: "docs" },
  { re: /^(steam|minecraft|javaw|epic games launcher|battle\.net|league of legends|roblox|robloxplayerbeta)$/i, site: "games", kind: "games" },
  { re: /^(mail|outlook|microsoft outlook|olk|spark)$/i, site: "email", kind: "mail" },
  { re: /^(zoom|zoom\.us|facetime|microsoft teams|teams|ms-teams|webex|discord|skype)/i, site: "a call", kind: "meeting" },
  { re: /^(chatgpt|claude)$/i, site: "an AI chat", kind: "ai" },
  { re: /^(calendar|fantastical)$/i, site: "your calendar", kind: "calendar" },
  { re: /^(1password|bitwarden|keychain access|banking)/i, site: "", kind: "private" },
];

export function classifyApp(app: string): Activity | null {
  for (const r of APPS) if (r.re.test(app)) return { kind: r.kind, site: r.site || undefined, tags: [] };
  return null;
}

// ---------------------------------------------------------------- time on an activity
// Only the category and when it started are kept, in memory. Never written to disk.

export interface ActivityTrack { key: string; since: number; lastSeen: number; commented: string[] }
export const newTrack = (): ActivityTrack => ({ key: "", since: 0, lastSeen: 0, commented: [] });

/** Feed a fresh reading; returns minutes on the same thing (a gap over 10 minutes restarts the clock). */
export function track(t: ActivityTrack, a: Activity | null, now = Date.now()): number {
  const key = a ? `${a.kind}:${a.site ?? ""}` : "";
  if (key !== t.key || now - t.lastSeen > 10 * 60_000) {
    t.key = key;
    t.since = now;
    t.commented = [];
  }
  t.lastSeen = now;
  return (now - t.since) / 60_000;
}

/** One line of context for the on-device chat model: category and site only. */
export function describeActivity(a: Activity | null, minutes = 0): string {
  if (!a || a.kind === "private" || a.kind === "browsing") return "";
  const what: Record<ActivityKind, string> = {
    video: "watching videos", stream: "watching a stream", social: "scrolling social media", coding: "coding",
    docs: "writing a document", learning: "studying", shopping: "shopping online", music: "listening to music",
    news: "reading the news", mail: "doing email", ai: "chatting with an AI", games: "playing games",
    search: "searching the web", design: "designing", calendar: "checking their calendar", browsing: "browsing",
    meeting: "in a call", private: "",
  };
  const site = a.site && !["code", "writing", "games", "music", "email", "shopping"].includes(a.site) ? ` on ${a.site}` : "";
  const hints: Record<string, string> = { tutorial: "a tutorial", music: "music", gaming: "gaming", animals: "animals", food: "cooking", trailer: "a trailer", pr: "a pull request", error: "an error", cart: "their cart" };
  const about = a.tags.map((t) => hints[t]).filter(Boolean);
  const topic = about.length ? ` (something about ${about.join(" and ")})` : "";
  const mins = minutes >= 5 ? ` for about ${Math.round(minutes)} minutes` : "";
  return `${what[a.kind]}${site}${topic}${mins}`;
}
