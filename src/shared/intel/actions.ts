// The action registry: everything Kile can *do* for you, described as data.
// A model (or the command router) only ever PROPOSES one of these by id with parameters.
// Trusted main-process code (src/main/intel/executor.ts) validates the parameters against the
// schema here, checks permissions and the risk class, asks you when needed, and only then runs it.
// Pure: no electron, no node. Used by the main process, the renderer (to describe confirmations)
// and the tests.
import { z } from "zod";

export type Platform = "darwin" | "win32";
/**
 * Risk classes:
 *  A  read-only or harmless (system info, a timer, listing reminders)        → runs
 *  B  visible but not destructive (open an app, open a folder, start focus)  → runs when YOU asked;
 *                                                                               confirm when a model proposed it
 *  C  changes your files or saved data (run a trick, save/forget a memory)   → always confirm
 *  D  destructive or unbounded (delete files, run shell commands)            → never offered, always refused
 */
export type Risk = "A" | "B" | "C" | "D";
/** What a user switch in Settings has to allow before the action can run at all. */
export type Permission = "none" | "apps" | "files" | "system" | "memory" | "dev";

export interface ActionSpec<P extends z.ZodTypeAny = z.ZodTypeAny> {
  id: string;
  title: string;
  /** One line for the model's tool list. */
  hint: string;
  params: P;
  os: Platform[];
  permission: Permission;
  risk: Risk;
  timeoutMs: number;
  /** Can the result be undone from the app (Undo button, Trash, cancel)? */
  reversible: boolean;
  /** Offered to models as a tool. Some actions only run from your own words or a button. */
  modelCallable: boolean;
  /** Plain-English sentence for confirmations and history, built by the app, never by a model. */
  describe: (p: z.infer<P>) => string;
}

// ---- parameter pieces

/** An app's display name, as it appears in /Applications or the Start menu. No paths, no flags. */
export const AppName = z
  .string()
  .trim()
  .min(1)
  .max(60)
  .refine((s) => !/[\\/:*?"<>|`$;&]/.test(s) && !s.startsWith("-"), "app names are plain names like Calculator");
export const SafeUrl = z
  .string()
  .max(2000)
  .refine((s) => {
    try {
      const u = new URL(s);
      return u.protocol === "https:" && !u.username && !u.password;
    } catch {
      return false;
    }
  }, "only https:// links");
const Folder = z.string().min(1).max(260).refine((s) => !/[$`|;&<>*?"\0]/.test(s), "folder must be a plain path");
const FilePath = z.string().min(1).max(1024).refine((s) => !/\0/.test(s), "bad path");
const Text = (max: number) => z.string().trim().min(1).max(max);

export const SYSTEM_TOPICS = ["battery", "cpu", "memory", "disk", "uptime", "os", "all"] as const;

const spec = <P extends z.ZodTypeAny>(s: ActionSpec<P>) => s;

const mins = (ms: number) => (ms >= 3_600_000 ? `${+(ms / 3_600_000).toFixed(1)} h` : ms >= 60_000 ? `${+(ms / 60_000).toFixed(1)} min` : `${Math.round(ms / 1000)} s`);

export const ACTIONS = {
  system_info: spec({
    id: "system_info",
    title: "System info",
    hint: "Read real system facts: battery, cpu, memory, disk, uptime or os.",
    params: z.object({ topic: z.enum(SYSTEM_TOPICS) }).strict(),
    os: ["darwin", "win32"], permission: "none", risk: "A", timeoutMs: 5000, reversible: true, modelCallable: true,
    describe: (p) => `Check ${p.topic === "all" ? "system info" : p.topic}`,
  }),
  open_app: spec({
    id: "open_app",
    title: "Open an app",
    hint: "Open an installed app by its name, e.g. Calculator, Notes, Spotify.",
    params: z.object({ name: AppName }).strict(),
    os: ["darwin", "win32"], permission: "apps", risk: "B", timeoutMs: 8000, reversible: true, modelCallable: true,
    describe: (p) => `Open ${p.name}`,
  }),
  open_url: spec({
    id: "open_url",
    title: "Open a link",
    hint: "Open an https:// link in your default browser.",
    params: z.object({ url: SafeUrl }).strict(),
    os: ["darwin", "win32"], permission: "apps", risk: "B", timeoutMs: 5000, reversible: true, modelCallable: true,
    describe: (p) => `Open ${p.url}`,
  }),
  open_folder: spec({
    id: "open_folder",
    title: "Open a folder",
    hint: "Show one of your allowed folders, e.g. ~/Downloads.",
    params: z.object({ folder: Folder }).strict(),
    os: ["darwin", "win32"], permission: "files", risk: "B", timeoutMs: 5000, reversible: true, modelCallable: true,
    describe: (p) => `Open the folder ${p.folder}`,
  }),
  set_timer: spec({
    id: "set_timer",
    title: "Timer",
    hint: "Start a timer. seconds: 1 to 86400.",
    params: z.object({ seconds: z.number().int().min(1).max(86_400), label: z.string().trim().max(120).optional() }).strict(),
    os: ["darwin", "win32"], permission: "none", risk: "A", timeoutMs: 2000, reversible: true, modelCallable: true,
    describe: (p) => `Timer for ${mins(p.seconds * 1000)}${p.label ? `: ${p.label}` : ""}`,
  }),
  set_reminder: spec({
    id: "set_reminder",
    title: "Reminder",
    hint: "Remind the user at a time. at: ISO 8601 date-time within the next 30 days.",
    params: z.object({ at: z.string().datetime({ offset: true }).or(z.string().datetime({ local: true })), text: Text(200) }).strict(),
    os: ["darwin", "win32"], permission: "none", risk: "A", timeoutMs: 2000, reversible: true, modelCallable: true,
    describe: (p) => `Remind you “${p.text}” at ${new Date(p.at).toLocaleString([], { weekday: "short", hour: "numeric", minute: "2-digit" })}`,
  }),
  list_reminders: spec({
    id: "list_reminders",
    title: "List reminders",
    hint: "List upcoming timers and reminders.",
    params: z.object({}).strict(),
    os: ["darwin", "win32"], permission: "none", risk: "A", timeoutMs: 1000, reversible: true, modelCallable: true,
    describe: () => "List your reminders",
  }),
  cancel_reminders: spec({
    id: "cancel_reminders",
    title: "Cancel reminders",
    hint: "Cancel one reminder by id, or all of them.",
    params: z.object({ id: z.string().max(64).optional(), all: z.boolean().optional() }).strict(),
    os: ["darwin", "win32"], permission: "none", risk: "B", timeoutMs: 1000, reversible: false, modelCallable: false,
    describe: (p) => (p.all ? "Cancel all reminders" : "Cancel that reminder"),
  }),
  start_focus: spec({
    id: "start_focus",
    title: "Focus session",
    hint: "Start a focus session (Kile goes on an adventure). minutes: 1 to 180.",
    params: z.object({ minutes: z.number().int().min(1).max(180) }).strict(),
    os: ["darwin", "win32"], permission: "none", risk: "B", timeoutMs: 1000, reversible: true, modelCallable: true,
    describe: (p) => `Start a ${p.minutes}-minute focus session`,
  }),
  run_trick: spec({
    id: "run_trick",
    title: "Run a trick on files",
    hint: "Run a trick (built-in id like compress-email, convert-jpg, convert-pdf, merge-pdf, video-to-mp3, or a taught trick's id) on files the user attached.",
    params: z.object({ trick: z.string().min(1).max(80), files: z.array(FilePath).min(1).max(50), targetMB: z.number().min(0.1).max(4000).optional() }).strict(),
    os: ["darwin", "win32"], permission: "files", risk: "C", timeoutMs: 15 * 60_000, reversible: true, modelCallable: true,
    describe: (p) => `Run “${p.trick}” on ${p.files.length === 1 ? (p.files[0].split(/[\\/]/).pop() ?? "1 file") : `${p.files.length} files`}${p.targetMB ? ` (target ${p.targetMB} MB)` : ""}. Originals are kept; results get new names.`,
  }),
  remember: spec({
    id: "remember",
    title: "Remember something",
    hint: "Save a short fact or preference the user explicitly asked Kile to remember.",
    params: z.object({ text: Text(280), kind: z.enum(["preference", "fact", "note"]).optional() }).strict(),
    os: ["darwin", "win32"], permission: "memory", risk: "B", timeoutMs: 1000, reversible: true, modelCallable: true,
    describe: (p) => `Remember: “${p.text}”`,
  }),
  forget: spec({
    id: "forget",
    title: "Forget a memory",
    hint: "Delete a saved memory by id, or all of them.",
    params: z.object({ id: z.string().min(1).max(64).optional(), all: z.literal(true).optional() }).strict().refine((p) => !!p.id !== !!p.all, "give an id or all"),
    os: ["darwin", "win32"], permission: "memory", risk: "C", timeoutMs: 1000, reversible: false, modelCallable: false,
    describe: (p) => (p.all ? "Forget everything I remember about you" : "Forget that memory"),
  }),
  open_workspace: spec({
    id: "open_workspace",
    title: "Open a workspace",
    hint: "Open a saved workspace (a set of apps, folders and links) by name.",
    params: z.object({ name: Text(40) }).strict(),
    os: ["darwin", "win32"], permission: "apps", risk: "B", timeoutMs: 20_000, reversible: true, modelCallable: true,
    describe: (p) => `Open the “${p.name}” workspace`,
  }),
  run_workflow: spec({
    id: "run_workflow",
    title: "Run a workflow",
    hint: "Run one of the user's saved tricks that has a 'say' (command) trigger, by its name.",
    params: z.object({ name: Text(60) }).strict(),
    os: ["darwin", "win32"], permission: "none", risk: "B", timeoutMs: 60_000, reversible: true, modelCallable: true,
    describe: (p) => `Run the “${p.name}” trick`,
  }),
  git_status: spec({
    id: "git_status",
    title: "Git status (read-only)",
    hint: "Developer mode: read-only git status of the repo the user picked.",
    params: z.object({}).strict(),
    os: ["darwin", "win32"], permission: "dev", risk: "A", timeoutMs: 8000, reversible: true, modelCallable: true,
    describe: () => "Read the git status of your dev repo",
  }),
  // ---- class D: listed so they can be refused by name, never implemented
  delete_files: spec({
    id: "delete_files",
    title: "Delete files",
    hint: "",
    params: z.object({}).passthrough(),
    os: [], permission: "files", risk: "D", timeoutMs: 0, reversible: false, modelCallable: false,
    describe: () => "Delete files",
  }),
  run_shell: spec({
    id: "run_shell",
    title: "Run a shell command",
    hint: "",
    params: z.object({}).passthrough(),
    os: [], permission: "system", risk: "D", timeoutMs: 0, reversible: false, modelCallable: false,
    describe: () => "Run a shell, AppleScript or PowerShell command",
  }),
} as const;

export type ActionId = keyof typeof ACTIONS;
export type ParamsOf<K extends ActionId> = z.infer<(typeof ACTIONS)[K]["params"]>;
export type Source = "user" | "button" | "model" | "workflow";

export const isActionId = (id: string): id is ActionId => Object.prototype.hasOwnProperty.call(ACTIONS, id);

/** Does this proposal need you to say yes first? Decided by the app, never by the model. */
export function needsConfirmation(risk: Risk, source: Source): boolean {
  if (risk === "D") return true; // (refused before this matters)
  if (risk === "C") return source !== "button"; // a confirm button IS the confirmation
  if (risk === "B") return source === "model";
  return false;
}

/** JSON Schema for one action, for model tool lists (OpenAI/Anthropic/Ollama all take JSON Schema). */
export function toolSchema(id: ActionId): { name: string; description: string; parameters: Record<string, unknown> } {
  const a = ACTIONS[id];
  const schema = z.toJSONSchema(a.params, { target: "draft-7", unrepresentable: "any" }) as Record<string, unknown>;
  delete schema.$schema;
  return { name: a.id, description: `${a.title}. ${a.hint}`, parameters: schema };
}

/** The tools offered to a model right now: model-callable, supported here and allowed by Settings. */
export function modelTools(platform: Platform, allowed: (p: Permission) => boolean): ActionId[] {
  return (Object.keys(ACTIONS) as ActionId[]).filter((id) => {
    const a = ACTIONS[id];
    return a.modelCallable && a.risk !== "D" && a.os.includes(platform) && allowed(a.permission);
  });
}

/** Canonical JSON (sorted keys) so a confirmation is bound to exactly these parameters. */
export function canonical(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonical).join(",")}]`;
  if (v && typeof v === "object") {
    return `{${Object.keys(v as object)
      .sort()
      .filter((k) => (v as Record<string, unknown>)[k] !== undefined)
      .map((k) => `${JSON.stringify(k)}:${canonical((v as Record<string, unknown>)[k])}`)
      .join(",")}}`;
  }
  return JSON.stringify(v);
}
