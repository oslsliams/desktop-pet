// Offline "plain English → trick" reader. No AI, no network: it looks for
// common phrases ("resize to 1080x1080", "as JPG", "under 8 MB", "move to
// ~/Pictures/TikTok", "when I press Ctrl+Shift+T") and fills in the trick
// builder. The user always checks and edits the result before saving.
import { AUDIO_TYPES, IMAGE_TYPES, Step, Trick, VIDEO_TYPES } from "./trick";

const IMAGES = [...IMAGE_TYPES];
const VIDEOS = [...VIDEO_TYPES];
const AUDIO = [...AUDIO_TYPES];

const KNOWN_FOLDERS: Record<string, string> = {
  downloads: "~/Downloads",
  desktop: "~/Desktop",
  documents: "~/Documents",
  pictures: "~/Pictures",
  photos: "~/Pictures",
  movies: "~/Movies",
  videos: "~/Movies",
  music: "~/Music",
};

export interface ParseResult {
  trick: Trick;
  /** Human-readable list of what was recognised, for the "I understood…" line. */
  understood: string[];
}

type Found = { at: number; step: Step; label: string };

function folderFrom(text: string): string | null {
  const path = /((?:~|\/)[^\s,;"']+(?:[ ](?![a-z]+\s)[^\s,;"']+)*)/i.exec(text);
  if (path) return path[1].replace(/[.)]+$/, "");
  const named = /\bmy\s+([a-z0-9 _-]{1,30}?)\s+folder\b/i.exec(text);
  if (named) {
    const word = named[1].trim();
    return KNOWN_FOLDERS[word.toLowerCase()] ?? `~/Desktop/${word.replace(/\s+/g, " ")}`;
  }
  const bare = /\b(?:to|into|in)\s+(downloads|desktop|documents|pictures|photos|movies|videos|music)\b/i.exec(text);
  return bare ? KNOWN_FOLDERS[bare[1].toLowerCase()] : null;
}

function hotkeyFrom(s: string): string | null {
  const m = /\b(?:press|hit|shortcut|hotkey)\s+((?:(?:ctrl|control|cmd|command|shift|alt|option|opt)\s*\+\s*)+[a-z0-9])\b/i.exec(s);
  if (!m) return null;
  const parts = m[1].split("+").map((p) => p.trim().toLowerCase());
  const mapped = parts.map((p) =>
    ["ctrl", "control", "cmd", "command"].includes(p) ? "CommandOrControl" : p === "shift" ? "Shift" : ["alt", "option", "opt"].includes(p) ? "Alt" : p.toUpperCase(),
  );
  return [...new Set(mapped)].join("+");
}

function fileTypesFrom(s: string): string[] {
  const types = new Set<string>();
  if (/\b(photos?|images?|pictures?|pics?|screenshots?)\b/i.test(s)) IMAGES.forEach((t) => types.add(t));
  if (/\b(videos?|clips?|movies?|recordings?)\b/i.test(s)) VIDEOS.forEach((t) => types.add(t));
  if (/\b(songs?|audio|music|podcasts?)\b/i.test(s)) AUDIO.forEach((t) => types.add(t));
  if (/\bpdfs?\b/i.test(s) && !/\b(?:to|as|into)\s+(?:a\s+|one\s+)?pdf\b/i.test(s)) types.add("pdf");
  // Explicit extensions mentioned as input ("drop HEIC files", "my .mov files")
  for (const m of s.matchAll(/\b(?:drop|my|the|these|those|any)\s+\.?(png|jpe?g|heic|webp|mp4|mov|mkv|webm|mp3|wav|m4a|pdf)\b/gi)) {
    types.add(m[1].toLowerCase().replace("jpeg", "jpg"));
  }
  return [...types];
}

// ---- Tricks 2.0: "when I say study time, open Notes and Calculator, start a 25 minute focus"

const FOLDER_WORDS: Record<string, string> = { downloads: "~/Downloads", desktop: "~/Desktop", documents: "~/Documents", pictures: "~/Pictures", music: "~/Music", movies: "~/Movies" };

function clockFrom(t: string): string | null {
  const m = /^(\d{1,2})(?::(\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)?$/i.exec(t.trim());
  if (!m) return t.trim().toLowerCase() === "noon" ? "12:00" : null;
  let h = +m[1];
  const min = m[2] ? +m[2] : 0;
  const ap = m[3]?.toLowerCase()[0];
  if (min > 59 || h > 23 || (ap && (h < 1 || h > 12))) return null;
  if (ap === "p" && h !== 12) h += 12;
  if (ap === "a" && h === 12) h = 0;
  return `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
}

const DAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

/** "every weekday at 9am", "every day at 18:30", "on mondays and fridays at 8". */
function scheduleFrom(s: string): { at: string; days?: number[] } | null {
  const m = /\b(?:every|each|on)\s+([a-z ,]+?)\s+at\s+(noon|\d{1,2}(?::\d{2})?\s*(?:am|pm|a\.m\.|p\.m\.)?)/i.exec(s) ?? /\b(daily)\s+at\s+(noon|\d{1,2}(?::\d{2})?\s*(?:am|pm)?)/i.exec(s);
  if (!m) return null;
  const at = clockFrom(m[2]);
  if (!at) return null;
  const when = m[1].toLowerCase();
  if (/weekday/.test(when)) return { at, days: [1, 2, 3, 4, 5] };
  if (/weekend/.test(when)) return { at, days: [0, 6] };
  const named = DAYS.map((d, i) => (new RegExp(`\\b${d}s?\\b`).test(when) ? i : -1)).filter((i) => i >= 0);
  if (named.length) return { at, days: named };
  if (/\b(day|daily|morning|evening|night|afternoon)\b/.test(when)) return { at };
  return null;
}

function desktopFrom(s: string): Found[] {
  const out: Found[] = [];
  let m: RegExpExecArray | null;
  // open X, Y and Z (apps, a few folders, https links)
  const openRe = /\b(?:open|launch|start up|fire up)\s+(?:up\s+)?((?:[^.;]|\.(?=\S))+?)(?=,?\s+(?:then|and then|start|set|remind|focus|say|play|and start|and set|and remind)\b|[.;](?:\s|$)|$)/gi;
  while ((m = openRe.exec(s))) {
    const parts = m[1].split(/\s*(?:,|\band\b)\s*/i).map((x) => x.trim().replace(/^(the|my)\s+/i, "").replace(/\s+(app|application)$/i, "")).filter(Boolean);
    parts.forEach((part, k) => {
      const at = m!.index + k * 0.01;
      const lower = part.toLowerCase().replace(/\s+folder$/, "");
      if (/^https:\/\/\S+$/i.test(part)) out.push({ at, step: { action: "open_url", url: part }, label: `open ${part}` });
      else if (FOLDER_WORDS[lower]) out.push({ at, step: { action: "open_folder", folder: FOLDER_WORDS[lower] }, label: `open your ${lower} folder` });
      else if (/^[\p{L}0-9][\p{L}0-9 .+&'-]{0,39}$/u.test(part) && !/\b(it|them|that|this|file|files|photo|photos)\b/i.test(part)) out.push({ at, step: { action: "open_app", app: part }, label: `open ${part}` });
    });
  }
  // focus: "start a 25 minute focus", "focus for 25 min"
  if ((m = /\b(?:start\s+(?:a\s+)?(\d{1,3})[ -]?(?:minute|min)\s+focus|focus(?:\s+session)?\s+for\s+(\d{1,3})\s*(?:minutes?|mins?))/i.exec(s))) {
    const minutes = Math.min(180, +(m[1] ?? m[2]));
    out.push({ at: m.index, step: { action: "focus", minutes }, label: `a ${minutes}-minute focus session` });
  }
  // timers: "set a 10 minute timer", "remind me in 25 minutes to take a break"
  if ((m = /\b(?:set|start)\s+(?:a\s+)?(\d{1,4})[ -]?(?:minute|min)\s+timer/i.exec(s))) {
    out.push({ at: m.index, step: { action: "timer", minutes: Math.min(1440, +m[1]) }, label: `a ${m[1]}-minute timer` });
  }
  if ((m = /\bremind me in\s+(\d{1,4})\s*(?:minutes?|mins?|hours?|hrs?|h)\b(?:\s+to\s+([^,.;]+))?/i.exec(s))) {
    const hours = /h/i.test(m[0].replace(/remind me in\s+\d+\s*/i, "").slice(0, 2));
    const minutes = Math.min(1440, +m[1] * (hours ? 60 : 1));
    const label = m[2]?.trim().replace(/\bmy\b/g, "your").slice(0, 80);
    out.push({ at: m.index, step: { action: "timer", minutes, ...(label ? { label } : {}) }, label: `remind you in ${minutes} min${label ? ` to ${label}` : ""}` });
  }
  // say: say "let's go"
  if ((m = /\bsay\s+["“]([^"”]{1,140})["”]/i.exec(s))) out.push({ at: m.index, step: { action: "say", text: m[1] }, label: `say “${m[1]}”` });
  return out;
}

export function parseSentence(input: string): ParseResult {
  const s = input.trim();
  // "when I say X, …": X is the trigger phrase and isn't parsed for steps.
  const sayIt = /\bwhen(?:ever)?\s+i\s+say\s+["“']?([^"”',.;]{2,60}?)["”']?\s*(?:,|then\b|:|$)/i.exec(s);
  const schedule = scheduleFrom(s);
  if (sayIt || schedule) {
    const rest = sayIt ? s.slice(0, sayIt.index) + " " + s.slice(sayIt.index + sayIt[0].length) : s;
    const desk = desktopFrom(rest).sort((a, b) => a.at - b.at);
    if (desk.length) {
      const phrase = sayIt?.[1].trim();
      const trigger: Trick["trigger"] = phrase ? { type: "command", phrase } : { type: "schedule", ...schedule! };
      const name = phrase ? phrase.charAt(0).toUpperCase() + phrase.slice(1) : nameFor(desk.map((f) => f.step));
      const when = phrase ? `when you say “${phrase}”` : `every ${schedule!.days ? schedule!.days.map((d) => DAYS[d].slice(0, 3)).join(", ") : "day"} at ${schedule!.at}`;
      return { trick: { name: name.slice(0, 60), trigger, steps: desk.slice(0, 12).map((f) => f.step) }, understood: [when, ...desk.map((f) => f.label)] };
    }
  }
  const found: Found[] = [];
  const add = (at: number, step: Step, label: string) => found.push({ at, step, label });
  let m: RegExpExecArray | null;

  // resize: "1080x1080", "1920 by 1080", "square"
  if ((m = /(\d{2,5})\s*(?:x|×|by)\s*(\d{2,5})/i.exec(s))) {
    const fit = /\b(crop|fill|square|cover|exactly)\b/i.test(s) || m[1] === m[2] ? "cover" : "inside";
    add(m.index, { action: "resize", width: +m[1], height: +m[2], fit }, `resize to ${m[1]}×${m[2]}`);
  } else if ((m = /\bsquare\b/i.exec(s))) {
    add(m.index, { action: "resize", width: 1080, height: 1080, fit: "cover" }, "make square (1080×1080)");
  } else if ((m = /\b(?:resize|scale|shrink)\b[^.]*?\b(?:to|at)\s+(\d{2,5})\s*(?:px|pixels)?\s*(wide|width|tall|high|height)?/i.exec(s))) {
    const tall = /tall|high|height/i.test(m[2] ?? "");
    add(m.index, { action: "resize", ...(tall ? { height: +m[1] } : { width: +m[1] }), fit: "inside" }, `resize to ${m[1]}px`);
  }

  // compress: "under 8 MB", "small enough to email", "for discord"
  if ((m = /\b(compress(?:ed|ing)?|shrink|smaller|small enough|reduce|squish|under|below|less than)\b/i.exec(s)) && !/\bshrink\b[^.]*?\bto\s+\d{2,5}\s*(px|pixels)/i.test(s)) {
    const mb = /(\d+(?:\.\d+)?)\s*(mb|megabytes?|gb)\b/i.exec(s);
    const targetMB = mb ? +mb[1] * (/gb/i.test(mb[2]) ? 1024 : 1) : /\bemail|e-mail|gmail|outlook\b/i.test(s) ? 20 : /\bdiscord\b/i.test(s) ? 8 : undefined;
    if (targetMB || /\b(compress(?:ed|ing)?|smaller|small enough|reduce|squish)\b/i.test(s)) {
      add(m.index, { action: "compress", ...(targetMB ? { targetMB } : {}) }, targetMB ? `compress to ${targetMB} MB` : "compress");
    }
  }

  // extract audio: "get the mp3 from", "audio out of", "to mp3"
  if ((m = /\b(?:extract|rip|pull|get|grab|save)\b[^.]*?\b(?:audio|sound|mp3|music)\b|\b(?:to|as|into)\s+(?:an?\s+)?mp3\b/i.exec(s)) && !/\b(picture|image|cover|photo)\b[^.]*\b(video|mp4)\b/i.test(s)) {
    add(m.index, { action: "extract_audio" }, "pull out the audio as MP3");
  }

  // audio + image → video
  if ((m = /\b(song|mp3|audio|music|podcast)\b[^.]*\b(picture|image|cover|photo|art)\b[^.]*\b(video|mp4)\b/i.exec(s))) {
    add(m.index, { action: "audio_to_video" }, "turn audio + image into a video");
  }

  // merge pdfs
  if ((m = /\b(merge|combine|join|stitch)\b/i.exec(s))) add(m.index, { action: "merge_pdf" }, "merge into one PDF");

  // convert: "as JPG", "to png", "into a pdf"
  if ((m = /\b(?:to|as|into|in)\s+(?:a\s+|one\s+)?\.?(jpe?g|png|webp|pdf)\b(?!\s+files?\s+(?:to|in))/i.exec(s)) && !/\b(merge|combine|join)\b/i.test(s.slice(0, m.index))) {
    const to = m[1].toLowerCase().replace("jpeg", "jpg") as "jpg" | "png" | "webp" | "pdf";
    add(m.index, { action: "convert", to }, `convert to ${to.toUpperCase()}`);
  }

  // rename: quoted pattern, or date/number hints
  if ((m = /\b(rename|name (?:it|them|the files?)|call (?:it|them))\b/i.exec(s))) {
    const quoted = /["“]([^"”]{1,60})["”]/.exec(s.slice(m.index));
    // An unquoted pattern written with the placeholders: "rename it to {date}-{n}"
    const braces = /((?:[\w-]*\{(?:date|name|n)\}[\w-]*[ _-]?)+)/i.exec(s.slice(m.index));
    const pattern = quoted
      ? quoted[1]
      : braces
      ? braces[1].trim()
      : /\bdate|today\b/i.test(s.slice(m.index)) ? "{date} {name}" : /\bnumber|count|1, 2|order\b/i.test(s.slice(m.index)) ? "{name} {n}" : "{name}";
    add(m.index, { action: "rename", pattern: pattern.replace(/[\\/:*?"<>|]/g, "-") }, `rename to “${pattern}”`);
  }

  // clipboard: "copy it to my clipboard", "put it on the clipboard"
  if ((m = /\b(?:copy|put|paste|add|send|save)\b[^.]*?\b(?:to|on|onto|in|into)\s+(?:the\s+|my\s+)?clipboard\b|\bclipboard\b/i.exec(s))) {
    add(m.index + 1000, { action: "clipboard" }, "copy it to the clipboard");
  }

  // zip
  if ((m = /\b(zip|compress into an archive|archive)\b/i.exec(s))) {
    const dated = /\bdate|today\b/i.test(s.slice(m.index));
    add(m.index, { action: "zip", ...(dated ? { name: "{date}" } : {}) }, dated ? "zip, named with today's date" : "zip them up");
  }

  // move / copy into a folder
  if ((m = /\b(copy|duplicate|back ?up)\b(?![^.]*\bclipboard\b)/i.exec(s))) {
    const folder = folderFrom(s.slice(m.index));
    if (folder) add(m.index, { action: "copy", folder }, `copy into ${folder}`);
  }
  if ((m = /\b(move|put|save|send|drop them|file them|stash)\b/i.exec(s))) {
    const folder = folderFrom(s.slice(m.index));
    if (folder && !found.some((f) => f.step.action === "copy" && f.step.folder === folder)) add(m.index + 0.5, { action: "move", folder }, `move into ${folder}`);
  }

  // "zip them and name it with the date" names the zip, not each file.
  if (found.some((f) => f.step.action === "zip")) {
    const i = found.findIndex((f) => f.step.action === "rename");
    if (i >= 0 && !/["“”]/.test(s)) found.splice(i, 1);
  }
  found.sort((a, b) => a.at - b.at);
  // Moving/copying should happen after the file has been made, so keep them last.
  const steps = [...found.filter((f) => f.step.action !== "move" && f.step.action !== "copy"), ...found.filter((f) => f.step.action === "copy" || f.step.action === "move")];

  const keys = hotkeyFrom(s);
  // "when I take a screenshot", "every screenshot", "screenshots I take"
  const onScreenshot = !keys && /\b(?:take|took|taking|make|snap|grab|capture)s?\s+(?:a\s+|an?y\s+)?(?:screenshot|screen ?shot|screen capture)s?\b|\b(?:every|each|new|any)\s+screen ?shots?\b|\bscreen ?shots?\s+(?:i|that i)\s+take\b|\bwhen(?:ever)?\s+i\s+screen ?shot\b|\bif\s+i\s+screen ?shot\b/i.test(s);
  let fileTypes = fileTypesFrom(s);
  if (!fileTypes.length) {
    const acts = new Set(steps.map((f) => f.step.action));
    if (acts.has("resize") || acts.has("convert")) fileTypes = IMAGES;
    else if (acts.has("extract_audio")) fileTypes = VIDEOS;
    else if (acts.has("merge_pdf")) fileTypes = ["pdf"];
    else if (acts.has("audio_to_video")) fileTypes = [...AUDIO, ...IMAGES];
    else if (acts.has("compress")) fileTypes = [...IMAGES, ...VIDEOS];
  }

  const trigger: Trick["trigger"] = keys
    ? { type: "hotkey", keys, ...(fileTypes.length ? { fileTypes } : {}) }
    : onScreenshot
      ? { type: "screenshot" }
      : { type: "drop", fileTypes: fileTypes.length ? fileTypes : ["png", "jpg"] };

  // Only desktop things ("open Notes and Calculator, start a 25 minute focus"): a trick you start by saying its name.
  if (!steps.length) {
    const desk = desktopFrom(s).sort((a, b) => a.at - b.at);
    if (desk.length) {
      const deskName = nameFor(desk.map((f) => f.step));
      return { trick: { name: deskName, trigger: { type: "command" }, steps: desk.slice(0, 12).map((f) => f.step) }, understood: ["when you say its name", ...desk.map((f) => f.label)] };
    }
  }
  const name = nameFor(steps.map((f) => f.step));
  const understood = [
    keys ? `when you press ${keys}` : onScreenshot ? "when you take a screenshot" : fileTypes.length ? `when you drop ${describeTypes(fileTypes)}` : "",
    ...steps.map((f) => f.label),
  ].filter(Boolean);

  return { trick: { name, trigger, steps: steps.map((f) => f.step) }, understood };
}

export function describeTypes(types: string[]): string {
  const has = (group: string[]) => group.every((t) => types.includes(t));
  const parts: string[] = [];
  const rest = new Set(types);
  for (const [label, group] of [["images", IMAGES], ["videos", VIDEOS], ["audio", AUDIO]] as const) {
    if (has(group as unknown as string[])) {
      parts.push(label);
      (group as readonly string[]).forEach((t) => rest.delete(t));
    }
  }
  parts.push(...[...rest].map((t) => t.toUpperCase()));
  return parts.join(", ");
}

export function nameFor(steps: Step[]): string {
  if (!steps.length) return "My trick";
  const word = (st: Step): string => {
    switch (st.action) {
      case "resize": return st.width && st.height ? `${st.width}×${st.height}` : "Resize";
      case "convert": return `To ${st.to.toUpperCase()}`;
      case "compress": return st.targetMB ? `≤${st.targetMB} MB` : "Compress";
      case "merge_pdf": return "Merge PDFs";
      case "extract_audio": return "Get MP3";
      case "audio_to_video": return "Make video";
      case "rename": return "Rename";
      case "move": return `→ ${st.folder.split(/[\\/]/).pop()}`;
      case "copy": return `Copy → ${st.folder.split(/[\\/]/).pop()}`;
      case "zip": return "Zip";
      case "clipboard": return "Copy to clipboard";
      case "open_app": return st.app;
      case "open_url": return "Link";
      case "open_folder": return `Open ${st.folder.split(/[\\/]/).pop()}`;
      case "timer": return `${st.minutes}-min timer`;
      case "focus": return `Focus ${st.minutes} min`;
      case "say": return "Say";
    }
  };
  return steps.map(word).join(" · ").slice(0, 60);
}
