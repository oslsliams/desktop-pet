// Assistant settings: which brain answers, what Kile may do, how much he notices, voice,
// memory, developer mode. Pure: defaults, migration of older saves and validation of changes.
// Defaults keep 0.14 behaviour: the pocket brain and Apple's on-device model (if the Mac has
// it); no local server, no cloud, no voice until you switch them on.

export type BrainChoice = "apple" | "ollama" | "lmstudio" | "anthropic" | "openai" | "none";
export const BRAINS: BrainChoice[] = ["apple", "ollama", "lmstudio", "anthropic", "openai", "none"];
export const CLOUD_BRAINS: BrainChoice[] = ["anthropic", "openai"];
export const isCloud = (b: BrainChoice) => CLOUD_BRAINS.includes(b);

/**
 * 0 = notices nothing
 * 1 = the name of the app in front
 * 2 = + the kind of website in your front browser tab (0.13 behaviour; site category only)
 * 3 = + things you explicitly share with him in chat (a file or text you attach)
 */
export type Awareness = 0 | 1 | 2 | 3;

export interface AssistantSettings {
  /** Master switch for every model, voice and assistant feature beyond commands. */
  enabled: boolean;
  /** Who answers questions the pocket brain and commands can't. */
  brain: BrainChoice;
  ollama: { url: string; model: string };
  lmstudio: { url: string; model: string };
  anthropic: { model: string };
  openai: { model: string };
  /** When you agreed that chat messages may go to a cloud provider (ISO), or null. Required for cloud. */
  cloudConsentAt: string | null;
  /** What Kile may do for you. */
  allow: { apps: boolean; files: boolean; memory: boolean };
  awareness: Awareness;
  voice: { enabled: boolean; hotkey: string };
  devMode: boolean;
  devRepo: string | null;
}

export const DEFAULT_ASSISTANT: AssistantSettings = {
  enabled: true,
  brain: "apple",
  ollama: { url: "http://127.0.0.1:11434", model: "" },
  lmstudio: { url: "http://localhost:1234/v1", model: "" },
  anthropic: { model: "claude-opus-5-5" },
  openai: { model: "" },
  cloudConsentAt: null,
  allow: { apps: true, files: true, memory: true },
  awareness: 2,
  voice: { enabled: false, hotkey: "CommandOrControl+Alt+L" },
  devMode: false,
  devRepo: null,
};

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const str = (v: unknown, max: number, d: string) => (typeof v === "string" ? v.trim().slice(0, max) : d);
const bool = (v: unknown, d: boolean) => (typeof v === "boolean" ? v : d);
const modelName = (v: unknown, d: string) => {
  const s = str(v, 120, d);
  return /^[\w.:/@+-]*$/.test(s) ? s : d;
};
const hotkey = (v: unknown, d: string) => {
  const s = str(v, 40, d);
  return /^[A-Za-z0-9+ ]{1,40}$/.test(s) && /(CommandOrControl|CmdOrCtrl|Command|Cmd|Control|Ctrl|Alt|Option|Shift|Super)\+/i.test(s) && /\+[A-Za-z0-9]+$/.test(s) ? s : d;
};
const localUrl = (v: unknown, d: string) => {
  const s = str(v, 200, d);
  try {
    const u = new URL(s);
    return (u.protocol === "http:" || u.protocol === "https:") && ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname) && !u.username ? s.replace(/\/+$/, "") : d;
  } catch {
    return d;
  }
};

/**
 * Bring any saved value (missing, from 0.14, from an older 2.0 build, or hand-edited) to a valid
 * AssistantSettings. `watchActivity` is the 0.14 "Comment on what I'm doing" switch.
 */
export function migrateAssistant(raw: unknown, watchActivity = true): AssistantSettings {
  const r = obj(raw);
  const d = DEFAULT_ASSISTANT;
  const aw = r.awareness;
  const brain = BRAINS.includes(r.brain as BrainChoice) ? (r.brain as BrainChoice) : d.brain;
  const consent = typeof r.cloudConsentAt === "string" && !Number.isNaN(Date.parse(r.cloudConsentAt)) ? r.cloudConsentAt : null;
  return {
    enabled: bool(r.enabled, d.enabled),
    // A cloud brain without a recorded yes is never kept.
    brain: CLOUD_BRAINS.includes(brain) && !consent ? d.brain : brain,
    ollama: { url: localUrl(obj(r.ollama).url, d.ollama.url), model: modelName(obj(r.ollama).model, "") },
    lmstudio: { url: localUrl(obj(r.lmstudio).url, d.lmstudio.url), model: modelName(obj(r.lmstudio).model, "") },
    anthropic: { model: modelName(obj(r.anthropic).model, d.anthropic.model) || d.anthropic.model },
    openai: { model: modelName(obj(r.openai).model, "") },
    cloudConsentAt: consent,
    allow: { apps: bool(obj(r.allow).apps, d.allow.apps), files: bool(obj(r.allow).files, d.allow.files), memory: bool(obj(r.allow).memory, d.allow.memory) },
    awareness: aw === 0 || aw === 1 || aw === 2 || aw === 3 ? aw : watchActivity ? 2 : 0,
    voice: { enabled: bool(obj(r.voice).enabled, false), hotkey: hotkey(obj(r.voice).hotkey, d.voice.hotkey) },
    devMode: bool(r.devMode, false),
    devRepo: typeof r.devRepo === "string" && r.devRepo.length < 1024 ? r.devRepo : null,
  };
}

/**
 * Apply a change from the Settings UI. Choosing a cloud brain needs `cloudConsent: true` in the
 * same change (the UI shows what will be sent first); the dev repo is only set by the main
 * process from a folder picker, never from the renderer.
 */
export function applyAssistantPatch(current: AssistantSettings, raw: unknown, now = new Date()): AssistantSettings {
  const p = obj(raw);
  const merged: Record<string, unknown> = { ...current };
  for (const k of ["enabled", "awareness", "devMode"] as const) if (k in p) merged[k] = p[k];
  for (const k of ["ollama", "lmstudio", "anthropic", "openai", "allow", "voice"] as const) if (k in p) merged[k] = { ...current[k], ...obj(p[k]) };
  if (typeof p.brain === "string" && BRAINS.includes(p.brain as BrainChoice)) {
    const b = p.brain as BrainChoice;
    // Switching TO a cloud brain needs a fresh yes every time; anything else just switches.
    if (isCloud(b) && b !== current.brain) {
      if (p.cloudConsent === true) {
        merged.brain = b;
        merged.cloudConsentAt = now.toISOString();
      }
    } else merged.brain = b;
  }
  const next = migrateAssistant(merged);
  next.devRepo = current.devRepo; // only the folder picker sets this
  return next;
}

