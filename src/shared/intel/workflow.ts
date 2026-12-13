// Tricks 2.0 helpers, used by the one trick engine (src/main/tricks/runner.ts): conditions that
// pick which files a run works on, {variables}, a dry run that says what WOULD happen without
// touching anything, and when a scheduled trick is due. Pure.
import { describeStep, describeTrigger, extOf, isFileStep, sameType, type Condition, type Step, type Trick } from "../trick";

export interface FileFact { path: string; size: number }

const nameOf = (p: string) => p.split(/[\\/]/).pop() ?? p;

/** Does one file pass every condition? */
export function passes(f: FileFact, conditions: Condition[] = []): boolean {
  return conditions.every((c) => {
    if (c.if === "larger_than") return f.size > c.mb * 1024 * 1024;
    if (c.if === "smaller_than") return f.size < c.mb * 1024 * 1024;
    if (c.if === "name_contains") return nameOf(f.path).toLowerCase().includes(c.text.toLowerCase());
    return c.types.some((t) => sameType(t, extOf(f.path)));
  });
}

/** Fill {variables} in text (folders, say lines). Unknown placeholders stay as they are. */
export function fillVars(text: string, vars: Record<string, string> = {}): string {
  return text.replace(/\{([a-z][a-z0-9_]{0,19})\}/g, (m, k) => (Object.prototype.hasOwnProperty.call(vars, k) ? vars[k] : m));
}

/** A step with your variables filled in (only the text fields that may use them). */
export function withVars(step: Step, vars?: Record<string, string>): Step {
  if (!vars || !Object.keys(vars).length) return step;
  if (step.action === "move" || step.action === "copy" || step.action === "open_folder") return { ...step, folder: fillVars(step.folder, vars) };
  if (step.action === "say") return { ...step, text: fillVars(step.text, vars) };
  if (step.action === "timer" && step.label) return { ...step, label: fillVars(step.label, vars) };
  return step;
}

export interface DryRun {
  trigger: string;
  files: { kept: string[]; skipped: string[] };
  steps: string[];
  warnings: string[];
}

/**
 * What a run would do, without doing it. `allowed` says whether a folder may be written to;
 * `appExists` whether an app name resolves on this computer.
 */
export function dryRun(trick: Trick, files: FileFact[], checks: { allowed: (folder: string) => boolean; appExists?: (name: string) => boolean }): DryRun {
  const kept = files.filter((f) => passes(f, trick.conditions)).map((f) => f.path);
  const skipped = files.filter((f) => !passes(f, trick.conditions)).map((f) => f.path);
  const warnings: string[] = [];
  const needsFiles = trick.steps.some(isFileStep);
  if (needsFiles && files.length && !kept.length) warnings.push("No file passes the conditions, so nothing would happen.");
  const steps = trick.steps.map((raw) => {
    const s = withVars(raw, trick.variables);
    if ((s.action === "move" || s.action === "copy" || s.action === "open_folder") && !checks.allowed(s.folder)) warnings.push(`${s.folder} isn't an allowed folder yet.`);
    if (s.action === "open_app" && checks.appExists && !checks.appExists(s.app)) warnings.push(`I can't find an app called “${s.app}” on this computer.`);
    const target = isFileStep(s) ? ` (${kept.length || "each"} file${kept.length === 1 ? "" : "s"})` : "";
    return describeStep(s) + target;
  });
  if (needsFiles) steps.push("Results are saved as new files; your originals are never changed.");
  return { trigger: describeTrigger(trick.trigger), files: { kept, skipped }, steps, warnings: [...new Set(warnings)] };
}

/** Is a scheduled trick due at `now` (to the minute), and not already run today? */
export function scheduleDue(trick: Trick, now: Date, lastRun?: string): boolean {
  if (trick.trigger.type !== "schedule") return false;
  const [h, m] = trick.trigger.at.split(":").map(Number);
  if (trick.trigger.days && !trick.trigger.days.includes(now.getDay())) return false;
  const due = new Date(now);
  due.setHours(h, m, 0, 0);
  // A two-minute window, so a sleeping laptop that wakes a moment late still runs it.
  if (now < due || now.getTime() - due.getTime() > 2 * 60_000) return false;
  if (lastRun) {
    const last = new Date(lastRun);
    if (last.toDateString() === now.toDateString() && last >= due) return false;
  }
  return true;
}

/** The phrase that starts a "say it" trick. */
export const commandPhrase = (t: Trick) => (t.trigger.type === "command" ? t.trigger.phrase ?? t.name : null);
