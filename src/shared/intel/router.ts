// Tier 1 of the intent router: deterministic desktop commands, answered with no model at all.
// "how much battery", "open Calculator", "remind me at 5pm to call Sam", "compress this",
// "what do you remember". Anything it doesn't recognise returns null and goes on to the pocket
// brain (src/shared/pocket.ts: chit-chat, timers "in 10 min", pet commands) and then, only if
// you've switched one on, a model.
// Pure: microseconds, no I/O, fully tested.
import { normalise } from "../pocket";
import type { ActionId } from "./actions";

export interface RouteContext {
  now: Date;
  /** Files attached to this chat message (dropped on the chat or picked). */
  attachments: string[];
  /** Names of saved tricks you can run by saying them (command trigger). */
  workflows: string[];
  /** Names of saved workspaces. */
  workspaces: string[];
  devMode: boolean;
}

export type Route =
  | { kind: "action"; action: ActionId; params: Record<string, unknown> }
  | { kind: "memories" }
  | { kind: "explain"; text: string };

const FOLDERS: Record<string, string> = {
  downloads: "~/Downloads", desktop: "~/Desktop", documents: "~/Documents", docs: "~/Documents", pictures: "~/Pictures",
  photos: "~/Pictures", movies: "~/Movies", videos: "~/Videos", music: "~/Music", home: "~",
};
/** Things "open …" should leave to the pocket brain (they're Kile's own windows). */
const OWN = /^(your |the |my )?(journal|diary|chat|settings|preferences|teach|wardrobe|backpack|world|map|customi[sz]e|character creator|command center|shelf)$/;

/** "5pm", "5:30 pm", "17:30", "noon", "midnight", "9" → hours/minutes. */
export function parseClock(s: string): { h: number; m: number } | null {
  const t = s.trim().toLowerCase().replace(/\./g, "");
  if (t === "noon" || t === "midday") return { h: 12, m: 0 };
  if (t === "midnight") return { h: 0, m: 0 };
  const m = /^(\d{1,2})(?::(\d{2}))?\s*(am|pm|a|p)?$/.exec(t);
  if (!m) return null;
  let h = +m[1];
  const min = m[2] ? +m[2] : 0;
  if (min > 59) return null;
  if (m[3]) {
    if (h < 1 || h > 12) return null;
    if (m[3].startsWith("p") && h !== 12) h += 12;
    if (m[3].startsWith("a") && h === 12) h = 0;
  } else if (h > 23) return null;
  return { h, m: min };
}

/** The next moment at that clock time (today, or tomorrow if it has passed / "tomorrow" was said). */
export function nextAt(now: Date, clock: { h: number; m: number }, tomorrow: boolean, ampmGiven: boolean): Date {
  const d = new Date(now);
  d.setSeconds(0, 0);
  d.setHours(clock.h, clock.m);
  if (tomorrow) d.setDate(d.getDate() + 1);
  else if (d <= now) {
    // "at 3" said at 2pm means 3pm, not 3am tomorrow.
    if (!ampmGiven && clock.h < 12 && new Date(d.getTime() + 12 * 3_600_000) > now) d.setHours(clock.h + 12);
    else d.setDate(d.getDate() + 1);
  }
  return d;
}

const CLOCK = "(noon|midday|midnight|\\d{1,2}(?::\\d{2})?\\s*(?:am|pm|a\\.?m\\.?|p\\.?m\\.?)?)";

function reminderAt(text: string, now: Date): Route | null {
  let m = new RegExp(`^remind me (tomorrow )?at ${CLOCK}( tomorrow)? (?:to |that |about )?(.+)$`).exec(text);
  let what = "", clock = "", tomorrow = false;
  if (m) [tomorrow, clock, what] = [!!(m[1] || m[3]), m[2], m[4]];
  else if ((m = new RegExp(`^remind me (?:to |that |about )?(.+?) (tomorrow )?at ${CLOCK}( tomorrow)?$`).exec(text))) [what, tomorrow, clock] = [m[1], !!(m[2] || m[4]), m[3]];
  if (!clock) return null;
  const c = parseClock(clock);
  if (!c) return { kind: "explain", text: "I didn't catch the time. Try “remind me at 5:30pm to call Sam”." };
  what = what.replace(/[?.!]+$/, "").replace(/\bmy\b/g, "your").trim();
  const at = nextAt(now, c, tomorrow, /[ap]/.test(clock));
  return { kind: "action", action: "set_reminder", params: { at: at.toISOString(), text: what || "this" } };
}

function systemTopic(text: string): string | null {
  if (/\b(battery|charge level|charging|power left|percent left)\b/.test(text)) return "battery";
  if (/\b(cpu|processor|chip)\b/.test(text)) return "cpu";
  if (/\b(ram|memory usage|memory (?:left|free|used)|how much memory)\b/.test(text)) return "memory";
  if (/\b(disk|storage|drive space|space left|free space|hard drive|ssd)\b/.test(text)) return "disk";
  if (/\b(uptime|since (?:the )?last (?:restart|reboot)|been (?:on|running) for)\b/.test(text)) return "uptime";
  if (/\b(system info|specs|about this (?:mac|computer|pc)|what (?:os|operating system|macos|windows)|which (?:os|macos|windows)|os version|my computer)\b/.test(text)) return "all";
  return null;
}

function fileCommand(text: string, files: string[]): Route | null {
  if (!files.length) return null;
  const it = "(?:this|it|that|these|them|those|the files?|my files?)";
  let m: RegExpExecArray | null;
  if ((m = new RegExp(`\\b(?:compress|shrink|squish|make) ${it}(?: smaller)?(?:.*?\\b(?:to|under|below) (\\d+(?:\\.\\d+)?)\\s*(mb|gb))?`).exec(text)) || /\b(small enough to email|for email)\b/.test(text)) {
    const mb = m?.[1] ? +m[1] * (m[2] === "gb" ? 1024 : 1) : undefined;
    return { kind: "action", action: "run_trick", params: mb ? { trick: "compress-custom", files, targetMB: mb } : { trick: "compress-email", files } };
  }
  if ((m = new RegExp(`\\b(?:convert|turn|change|save) ${it} (?:to|into|as) (?:an? )?(jpe?g|png|webp|pdf)\\b`).exec(text))) {
    const to = m[1].replace("jpeg", "jpg");
    return { kind: "action", action: "run_trick", params: { trick: `convert-${to}`, files } };
  }
  if (new RegExp(`\\b(?:merge|combine|join) ${it}\\b`).test(text)) return { kind: "action", action: "run_trick", params: { trick: "merge-pdf", files } };
  if (/\b(?:extract|rip|pull|get|grab) (?:the )?(?:audio|sound|mp3)\b|\bto mp3\b/.test(text)) return { kind: "action", action: "run_trick", params: { trick: "video-to-mp3", files } };
  return null;
}

/** Tier-1 route for a chat message, or null to let the pocket brain / a model have it. */
export function route(message: string, ctx: RouteContext): Route | null {
  const text = normalise(message).replace(/^(hey|ok|okay|yo)\b,? ?/, "").replace(/^(kile|buddy)\b,? ?|^[\p{L}]+, /u, "").replace(/^(please |can you |could you |would you )+/, "").replace(/[?!.]+$/, "").replace(/ please$/, "").trim();
  if (!text || text.split(" ").length > 16) return null;

  const file = fileCommand(text, ctx.attachments);
  if (file) return file;

  // A trick you start by saying it: "study time" (its name or phrase, said on its own).
  const said = ctx.workflows.find((w) => normalise(w).replace(/[?!.]+$/, "") === text);
  if (said) return { kind: "action", action: "run_workflow", params: { name: said } };

  // ---- system info: questions only ("how much battery", "what's my cpu"), not "I hate my battery"
  if (/^(how|what|what'?s|whats|which|show|check|tell me|is my|am i|do i have|give me|get)\b|\b(left|remaining|usage|info|status|specs)$/.test(text)) {
    const topic = systemTopic(text);
    if (topic) return { kind: "action", action: "system_info", params: { topic } };
  }

  // ---- reminders at a time ("in 10 min" ones and timers are the pocket brain's)
  const at = reminderAt(text, ctx.now);
  if (at) return at;
  if (/^(what are|show|list|show me|what'?s on) (my |the )?(reminders|timers)$|^(my|any) (reminders|timers)$|^do i have any (reminders|timers)$/.test(text)) return { kind: "action", action: "list_reminders", params: {} };
  if (/^(cancel|clear|stop|delete) (all )?(my |the )?(reminders|timers)$/.test(text)) return { kind: "action", action: "cancel_reminders", params: { all: true } };

  // ---- memory, explicit only
  let m: RegExpExecArray | null;
  if ((m = /^(?:please )?remember (?:that |this: |this |: )?(.{3,280})$/.exec(text)) && !/^(me|when|to |how|what|who)\b/.test(m[1])) {
    const what = message.trim().replace(/^.*?\bremember\b(?:\s+that|\s+this:?|\s*:)?\s*/i, "").replace(/[.!]+$/, "").trim().slice(0, 280);
    const kind = /\b(i (?:like|love|prefer|hate|don'?t like|want|always|never))\b/i.test(what) ? "preference" : "fact";
    return { kind: "action", action: "remember", params: { text: what, kind } };
  }
  if (/^(what do you (remember|know) about me|what have you remembered|what do you remember|show (me )?(your |my )?memor(y|ies))$/.test(text)) return { kind: "memories" };
  if (/^forget (everything|all of it|all memories|what you know about me)$/.test(text)) return { kind: "action", action: "forget", params: { all: true } };

  // ---- focus
  if ((m = /^(?:start (?:a )?|let'?s )?focus(?: session)?(?: for)? (\d{1,3}) ?(?:m|min|mins|minutes)$|^(\d{1,3}) ?(?:m|min|minute) focus(?: session)?$/.exec(text))) {
    return { kind: "action", action: "start_focus", params: { minutes: Math.min(180, Math.max(1, +(m[1] ?? m[2]))) } };
  }

  // ---- developer mode
  if (ctx.devMode && /^(git status|what changed in (my|the) repo|repo status|what'?s changed)$/.test(text)) return { kind: "action", action: "git_status", params: {} };

  // ---- open / launch / run
  if ((m = /^(?:open|launch|start|run|fire up|bring up|switch to)(?: up)? (.{1,60})$/.exec(text))) {
    let target = m[1].replace(/^(the|my|a) /, "").trim();
    // "run" alone only starts tricks and workflows: "run around" is a pet command, not an app.
    const runOnly = /^run /.test(text);
    if (OWN.test(target) || OWN.test(m[1])) return null;
    const wsName = target.replace(/ (workspace|space|setup)$/, "").replace(/^workspace /, "");
    const ws = ctx.workspaces.find((w) => normalise(w) === wsName);
    if (ws && (/workspace|space|setup/.test(target) || !ctx.workflows.some((w) => normalise(w) === target))) return { kind: "action", action: "open_workspace", params: { name: ws } };
    const wf = ctx.workflows.find((w) => normalise(w) === target.replace(/ (trick|workflow|routine)$/, ""));
    if (wf) return { kind: "action", action: "run_workflow", params: { name: wf } };
    if (runOnly) return null;
    const url = /^(https:\/\/\S+)$/i.exec(message.trim().replace(/^.*?\b(open|launch)\s+/i, ""));
    if (url) return { kind: "action", action: "open_url", params: { url: url[1] } };
    const folder = target.replace(/ folder$/, "");
    if (FOLDERS[folder] && (target.endsWith("folder") || /^(downloads|desktop|documents|pictures|movies|music)$/.test(folder))) return { kind: "action", action: "open_folder", params: { folder: FOLDERS[folder] } };
    if (/^(~|\/|[a-z]:\\)/i.test(target)) return { kind: "action", action: "open_folder", params: { folder: message.trim().replace(/^\S+\s+/, "") } };
    target = target.replace(/ (app|application|program)$/, "");
    if (/\b(door|window|mind|heart|eyes|the box|it|that|this|them|up)\b/.test(target) && target.split(" ").length < 3) return null;
    // Keep the user's own capitalisation for the app name ("VS Code", "OBS").
    const original = message.trim().replace(/[?!.]+$/, "").replace(/^.*?\b(open|launch|start|run|fire up|bring up|switch to)\s+(up\s+)?(the |my |a )?/i, "").replace(/\s+(app|application|program)$/i, "");
    return { kind: "action", action: "open_app", params: { name: original || target } };
  }
  return null;
}
