// Teach a Trick, with no AI: describe it in a sentence (an offline reader
// fills the builder), or build it step by step. Always previewed before saving.
import { useEffect, useMemo, useState } from "react";
import { api } from "./api";
import { Icon } from "./Icon";
import { parseSentence, nameFor } from "../../shared/parse";
import { AUDIO_TYPES, IMAGE_TYPES, VIDEO_TYPES, describeCondition, describeStep, describeTrigger, fileTypesOf, isFileStep, type Condition, type Step, type Trick } from "../../shared/trick";

const EXAMPLES = [
  "When I take a screenshot, copy it to my clipboard",
  "When I drop photos, make them 1080x1080, save as JPG in ~/Pictures/TikTok",
  "Shrink videos to 8 MB for Discord",
  "When I press Ctrl+Shift+Z, zip the files and name it with today's date",
  "When I say study time, open Notes and Calculator, start a 25 minute focus and remind me in 25 minutes to take a break",
  "Every weekday at 9am open Mail and my downloads folder",
];

const GROUPS: { label: string; types: string[] }[] = [
  { label: "Images", types: [...IMAGE_TYPES] },
  { label: "Videos", types: [...VIDEO_TYPES] },
  { label: "Audio", types: [...AUDIO_TYPES] },
  { label: "PDFs", types: ["pdf"] },
];

const ACTIONS: { action: Step["action"]; label: string; make: () => Step }[] = [
  { action: "resize", label: "Resize", make: () => ({ action: "resize", width: 1080, height: 1080, fit: "cover" }) },
  { action: "convert", label: "Convert", make: () => ({ action: "convert", to: "jpg" }) },
  { action: "compress", label: "Compress", make: () => ({ action: "compress", targetMB: 20 }) },
  { action: "merge_pdf", label: "Merge into one PDF", make: () => ({ action: "merge_pdf" }) },
  { action: "extract_audio", label: "Video → MP3", make: () => ({ action: "extract_audio" }) },
  { action: "audio_to_video", label: "Audio + image → MP4", make: () => ({ action: "audio_to_video" }) },
  { action: "rename", label: "Rename", make: () => ({ action: "rename", pattern: "{date} {name}" }) },
  { action: "zip", label: "Zip", make: () => ({ action: "zip" }) },
  { action: "move", label: "Move to folder", make: () => ({ action: "move", folder: "~/Desktop" }) },
  { action: "copy", label: "Copy to folder", make: () => ({ action: "copy", folder: "~/Desktop" }) },
  { action: "clipboard", label: "Copy to clipboard", make: () => ({ action: "clipboard" }) },
  // Tricks 2.0: desktop steps (no files needed)
  { action: "open_app", label: "Open an app", make: () => ({ action: "open_app", app: "Notes" }) },
  { action: "open_url", label: "Open a link", make: () => ({ action: "open_url", url: "https://" }) },
  { action: "open_folder", label: "Open a folder", make: () => ({ action: "open_folder", folder: "~/Downloads" }) },
  { action: "timer", label: "Start a timer", make: () => ({ action: "timer", minutes: 25 }) },
  { action: "focus", label: "Start a focus session", make: () => ({ action: "focus", minutes: 25 }) },
  { action: "say", label: "Say something", make: () => ({ action: "say", text: "Let's go!" }) },
];
const DAY_LETTERS = ["S", "M", "T", "W", "T", "F", "S"];
interface Plan { trigger: string; files: { kept: string[]; skipped: string[] }; steps: string[]; warnings: string[] }

/** Ready-made skills: one click fills the builder (research: templates beat blank pages). */
const TEMPLATES: { label: string; trick: Trick }[] = [
  { label: "📸 Screenshot → clipboard", trick: { name: "Screenshot to clipboard", trigger: { type: "screenshot" }, steps: [{ action: "clipboard" }] } },
  { label: "📸 Screenshot → small JPG on clipboard", trick: { name: "Small screenshot", trigger: { type: "screenshot" }, steps: [{ action: "resize", width: 1600, fit: "inside" }, { action: "convert", to: "jpg" }, { action: "clipboard" }] } },
  { label: "📸 Screenshots into a folder", trick: { name: "File screenshots", trigger: { type: "screenshot" }, steps: [{ action: "move", folder: "~/Pictures/Screenshots" }] } },
  { label: "📧 Make it emailable", trick: { name: "Emailable", trigger: { type: "drop", fileTypes: [...IMAGE_TYPES, ...VIDEO_TYPES] }, steps: [{ action: "compress", targetMB: 20 }] } },
  { label: "🎵 Video → MP3", trick: { name: "Get MP3", trigger: { type: "drop", fileTypes: [...VIDEO_TYPES] }, steps: [{ action: "extract_audio" }] } },
  { label: "📚 Study time (say it)", trick: { name: "Study time", trigger: { type: "command", phrase: "study time" }, steps: [{ action: "open_app", app: "Notes" }, { action: "focus", minutes: 25 }, { action: "timer", minutes: 25, label: "take a break" }] } },
  { label: "🌅 Weekday morning setup", trick: { name: "Morning setup", trigger: { type: "schedule", at: "09:00", days: [1, 2, 3, 4, 5] }, steps: [{ action: "open_app", app: "Mail" }, { action: "open_folder", folder: "~/Downloads" }] } },
  { label: "🗂 Only big videos → email size", trick: { name: "Big videos to email size", trigger: { type: "drop", fileTypes: [...VIDEO_TYPES] }, conditions: [{ if: "larger_than", mb: 20 }], steps: [{ action: "compress", targetMB: 20 }] } },
];

type Check = { ok: true; warnings: { folder?: string; text: string }[] } | { ok: false; reason: string };

const editingId = location.hash.startsWith("#teach:") ? location.hash.slice("#teach:".length) : undefined;

export function Teach() {
  const [sentence, setSentence] = useState("");
  const [understood, setUnderstood] = useState<string[] | null>(null);
  const [name, setName] = useState("");
  const [nameTouched, setNameTouched] = useState(false);
  const [trigger, setTrigger] = useState<Trick["trigger"]>({ type: "drop", fileTypes: [...IMAGE_TYPES] });
  const [steps, setSteps] = useState<Step[]>([]);
  const [conditions, setConditions] = useState<Condition[]>([]);
  const [vars, setVars] = useState<[string, string][]>([]);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [check, setCheck] = useState<Check | null>(null);
  const [saved, setSaved] = useState(false);

  // Editing an existing trick: load it into the builder.
  useEffect(() => {
    if (!editingId) return;
    api.getTrick(editingId).then((t: Trick | null) => {
      if (!t) return;
      setName(t.name);
      setNameTouched(true);
      setTrigger(t.trigger);
      setSteps(t.steps);
      setConditions(t.conditions ?? []);
      setVars(Object.entries(t.variables ?? {}));
    });
  }, []);

  const hasFiles = steps.some(isFileStep);
  const trick: Trick = useMemo(
    () => ({
      name: (nameTouched ? name : nameFor(steps)) || "My trick",
      trigger,
      steps,
      ...(conditions.length && hasFiles ? { conditions } : {}),
      ...(vars.length ? { variables: Object.fromEntries(vars.filter(([k]) => k)) } : {}),
    }),
    [name, nameTouched, trigger, steps, conditions, vars, hasFiles],
  );

  // Re-check the trick (validation + folder warnings) whenever it changes.
  useEffect(() => {
    setSaved(false);
    setPlan(null);
    if (!steps.length) return setCheck(null);
    const id = setTimeout(async () => setCheck(await api.checkTrick(trick, editingId)), 200);
    return () => clearTimeout(id);
  }, [trick, steps.length]);

  const save = async () => {
    if (!check?.ok) return;
    const r = await api.saveTrick(trick, editingId);
    if (r.ok) setSaved(true);
  };
  // ⌘S / Ctrl+S saves; Escape closes the window.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void save();
      } else if (e.key === "Escape" && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)) window.close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const fillFromSentence = () => {
    const r = parseSentence(sentence);
    setUnderstood(r.understood);
    setTrigger(r.trick.trigger);
    setSteps(r.trick.steps);
    setConditions([]);
    // "When I say study time" names the trick after the phrase.
    if (r.trick.trigger.type === "command" && r.trick.trigger.phrase) {
      setName(r.trick.name);
      setNameTouched(true);
    } else setNameTouched(false);
  };
  const dry = async (pick: boolean) => {
    const r = await api.dryRunTrick(trick, pick);
    if (r?.ok) setPlan(r.plan);
  };

  const setStep = (i: number, s: Step) => setSteps(steps.map((x, j) => (j === i ? s : x)));
  const moveStep = (i: number, d: -1 | 1) => {
    const next = [...steps];
    [next[i], next[i + d]] = [next[i + d], next[i]];
    setSteps(next);
  };
  const useTemplate = (t: Trick) => {
    setName(t.name);
    setNameTouched(true);
    setTrigger(t.trigger);
    setSteps(t.steps);
    setConditions(t.conditions ?? []);
    setVars(Object.entries(t.variables ?? {}));
    setUnderstood(null);
  };
  const types = fileTypesOf(trigger) ?? [];
  const toggleGroup = (g: string[]) => {
    const on = g.every((t) => types.includes(t));
    const next = on ? types.filter((t) => !g.includes(t)) : [...new Set([...types, ...g])];
    setTrigger(trigger.type === "drop" ? { type: "drop", fileTypes: next } : trigger.type === "hotkey" ? { ...trigger, fileTypes: next } : trigger);
  };

  return (
    <main className="page">
      <h1><Icon name="wand" size={36} /> {editingId ? "Edit trick" : "Teach a trick"}</h1>

      <section>
        <h2><Icon name="wand" size={24} /> Start from one of these</h2>
        <div className="examples">
          {TEMPLATES.map((t) => (
            <button key={t.label} className="example" onClick={() => useTemplate(t.trick)}>
              {t.label}
            </button>
          ))}
        </div>
      </section>

      <section>
        <h2><Icon name="pencil" size={24} /> Or describe it</h2>
        <p className="muted">Write it in plain English and I'll fill in the steps below. You can fix anything I get wrong.</p>
        <textarea
          rows={2}
          value={sentence}
          maxLength={300}
          placeholder={EXAMPLES[0]}
          onChange={(e) => setSentence(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && !e.shiftKey && (e.preventDefault(), sentence.trim() && fillFromSentence())}
        />
        <div className="row">
          <button disabled={!sentence.trim()} onClick={fillFromSentence}>
            Fill in steps
          </button>
        </div>
        <div className="examples">
          {EXAMPLES.map((ex) => (
            <button key={ex} className="example" onClick={() => setSentence(ex)}>
              {ex}
            </button>
          ))}
        </div>
        {understood && (
          <p className="muted small">
            {understood.length > 1 ? `I understood: ${understood.join(", ")}.` : "I couldn't pick out any steps from that. Add them below."}
          </p>
        )}
      </section>

      <section>
        <h2><Icon name="wand" size={24} /> Build it</h2>
        <label className="field">
          <span>Name</span>
          <input
            value={nameTouched ? name : nameFor(steps)}
            maxLength={60}
            onChange={(e) => {
              setNameTouched(true);
              setName(e.target.value);
            }}
          />
        </label>

        <div className="field">
          <span>Runs when</span>
          <div className="segmented">
            <button className={trigger.type === "drop" ? "on" : ""} onClick={() => setTrigger({ type: "drop", fileTypes: types.length ? types : [...IMAGE_TYPES] })}>
              I drop files on the pet
            </button>
            <button className={trigger.type === "hotkey" ? "on" : ""} onClick={() => setTrigger({ type: "hotkey", keys: "CommandOrControl+Shift+K", fileTypes: types })}>
              I press a shortcut
            </button>
            <button className={trigger.type === "screenshot" ? "on" : ""} onClick={() => setTrigger({ type: "screenshot" })}>
              I take a screenshot
            </button>
            <button className={trigger.type === "command" ? "on" : ""} onClick={() => setTrigger({ type: "command" })}>
              I say it
            </button>
            <button className={trigger.type === "schedule" ? "on" : ""} onClick={() => setTrigger({ type: "schedule", at: "09:00" })}>
              At a time
            </button>
          </div>
          {trigger.type === "command" && (
            <>
              <input value={trigger.phrase ?? ""} maxLength={60} placeholder={`say “${trick.name}”`} onChange={(e) => setTrigger({ type: "command", ...(e.target.value.trim() ? { phrase: e.target.value } : {}) })} aria-label="Phrase to say" />
              <p className="muted small">Type or say it in chat (or push-to-talk). Tricks you say can only use desktop steps, since there are no files.</p>
            </>
          )}
          {trigger.type === "schedule" && (
            <div className="row">
              <input type="time" value={trigger.at} onChange={(e) => e.target.value && setTrigger({ ...trigger, at: e.target.value })} aria-label="Time" />
              <div className="chips" role="group" aria-label="Days">
                {DAY_LETTERS.map((d, i) => {
                  const on = !trigger.days || trigger.days.includes(i);
                  return (
                    <button
                      key={i}
                      className={`chip ${on ? "on" : ""}`}
                      aria-pressed={on}
                      aria-label={["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][i]}
                      onClick={() => {
                        const cur = trigger.days ?? [0, 1, 2, 3, 4, 5, 6];
                        const next = on ? cur.filter((x) => x !== i) : [...cur, i].sort();
                        if (next.length) setTrigger({ ...trigger, days: next.length === 7 ? undefined : next });
                      }}
                    >
                      {d}
                    </button>
                  );
                })}
              </div>
              <p className="muted small">Runs once a day at that time while I'm running. Desktop steps only.</p>
            </div>
          )}
          {trigger.type === "screenshot" && <p className="muted small">I'll notice each new screenshot you take (⌘⇧3, ⌘⇧4, ⌘⇧5, or Win+PrtSc) and run this on it.</p>}
          {trigger.type === "hotkey" && (
            <input
              value={trigger.keys}
              onChange={(e) => setTrigger({ ...trigger, keys: e.target.value })}
              placeholder="CommandOrControl+Shift+K"
              aria-label="Shortcut keys"
            />
          )}
          <div className="chips" hidden={trigger.type === "screenshot" || trigger.type === "command" || trigger.type === "schedule"}>
            {GROUPS.map((g) => (
              <button key={g.label} className={`chip ${g.types.every((t) => types.includes(t)) ? "on" : ""}`} onClick={() => toggleGroup(g.types)}>
                {g.label}
              </button>
            ))}
          </div>
        </div>

        <div className="field">
          <span>Steps</span>
          {steps.length === 0 && <p className="muted">No steps yet. Describe the trick above, or add steps one by one.</p>}
          <ol className="builder-steps">
            {steps.map((s, i) => (
              <li key={i}>
                <StepEditor step={s} onChange={(n) => setStep(i, n)} />
                <div className="step-tools">
                  <button className="secondary small" disabled={i === 0} onClick={() => moveStep(i, -1)} aria-label="Move up"><span style={{ display: "inline-block", transform: "rotate(-90deg)" }}>›</span></button>
                  <button className="secondary small" disabled={i === steps.length - 1} onClick={() => moveStep(i, 1)} aria-label="Move down"><span style={{ display: "inline-block", transform: "rotate(90deg)" }}>›</span></button>
                  <button className="secondary small" onClick={() => setSteps(steps.filter((_, j) => j !== i))} aria-label="Remove step"><Icon name="close" size={14} /></button>
                </div>
              </li>
            ))}
          </ol>
          <select
            value=""
            onChange={(e) => {
              const a = ACTIONS.find((x) => x.action === e.target.value);
              if (a && steps.length < 12) setSteps([...steps, a.make()]);
            }}
            aria-label="Add a step"
          >
            <option value="">+ Add a step…</option>
            {ACTIONS.map((a) => (
              <option key={a.action} value={a.action}>
                {a.label}
              </option>
            ))}
          </select>
        </div>

        {hasFiles && (
          <div className="field">
            <span>Only some files? (optional)</span>
            {conditions.map((c, i) => (
              <div className="step-edit" key={i}>
                <ConditionEditor c={c} onChange={(n) => setConditions(conditions.map((x, j) => (j === i ? n : x)))} />
                <button className="secondary small" onClick={() => setConditions(conditions.filter((_, j) => j !== i))} aria-label="Remove condition"><Icon name="close" size={14} /></button>
              </div>
            ))}
            {conditions.length < 5 && (
              <select
                value=""
                aria-label="Add a condition"
                onChange={(e) => {
                  const v = e.target.value;
                  const c: Condition | null = v === "larger_than" ? { if: "larger_than", mb: 20 } : v === "smaller_than" ? { if: "smaller_than", mb: 5 } : v === "name_contains" ? { if: "name_contains", text: "Screenshot" } : v === "type_is" ? { if: "type_is", types: ["png"] } : null;
                  if (c) setConditions([...conditions, c]);
                }}
              >
                <option value="">+ Add a condition…</option>
                <option value="larger_than">Bigger than … MB</option>
                <option value="smaller_than">Smaller than … MB</option>
                <option value="name_contains">Name contains …</option>
                <option value="type_is">File type is …</option>
              </select>
            )}
          </div>
        )}

        <div className="field">
          <span>Variables (optional)</span>
          <p className="muted small">Use them as {"{word}"} in names, folders and things he says. Example: project = Biology, then move to ~/Documents/{"{project}"}.</p>
          {vars.map(([k, v], i) => (
            <div className="step-edit" key={i}>
              <input value={k} maxLength={20} placeholder="name" aria-label="Variable name" onChange={(e) => setVars(vars.map((x, j) => (j === i ? [e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ""), x[1]] : x)))} />
              =
              <input value={v} maxLength={60} placeholder="value" aria-label="Variable value" onChange={(e) => setVars(vars.map((x, j) => (j === i ? [x[0], e.target.value] : x)))} />
              <button className="secondary small" onClick={() => setVars(vars.filter((_, j) => j !== i))} aria-label="Remove variable"><Icon name="close" size={14} /></button>
            </div>
          ))}
          {vars.length < 10 && (
            <button className="secondary small" onClick={() => setVars([...vars, ["", ""]])}>
              + Add a variable
            </button>
          )}
        </div>
      </section>

      {steps.length > 0 && (
        <div className="card">
          <h2>{trick.name}</h2>
          <p className="muted">{describeTrigger(trick.trigger)}:</p>
          {trick.conditions && <p className="muted small">{trick.conditions.map(describeCondition).join("; ")}</p>}
          <ol className="steps">
            {steps.map((s, i) => (
              <li key={i}>{describeStep(s)}</li>
            ))}
          </ol>
          <p className="muted small">{hasFiles ? "Your original files are never deleted or overwritten. New files get new names." : "Desktop steps run through the same checks as chat commands."}</p>
          {plan && (
            <div className="dry-run" role="status">
              <strong>Dry run (nothing was changed)</strong>
              {(plan.files.kept.length > 0 || plan.files.skipped.length > 0) && (
                <p className="muted small">
                  Would work on: {plan.files.kept.join(", ") || "none"}
                  {plan.files.skipped.length > 0 && ` · would skip: ${plan.files.skipped.join(", ")}`}
                </p>
              )}
              <ol>{plan.steps.map((x, i) => <li key={i}>{x}</li>)}</ol>
              {plan.warnings.map((w, i) => <div key={i} className="warning"><span><Icon name="bell" size={18} /> {w}</span></div>)}
              {plan.warnings.length === 0 && <p className="muted small">No problems found.</p>}
            </div>
          )}
          {check && !check.ok && <div className="warning"><span><Icon name="bell" size={18} /> {check.reason}</span></div>}
          {check?.ok &&
            check.warnings.map((w, i) => (
              <div key={i} className="warning">
                <span><Icon name="bell" size={18} /> {w.text}</span>
                {w.folder && (
                  <button className="small" onClick={async () => (await api.allowFolder(w.folder), setCheck(await api.checkTrick(trick, editingId)))}>
                    Allow this folder
                  </button>
                )}
              </div>
            ))}
          <div className="row">
            {saved ? (
              <span><Icon name="check" size={18} /> Saved. {trick.trigger.type === "drop" ? "Drop matching files on your pet to use it." : trick.trigger.type === "screenshot" ? "Take a screenshot to try it." : trick.trigger.type === "hotkey" ? `Press ${trick.trigger.keys} to use it.` : trick.trigger.type === "command" ? `Say “${trick.trigger.phrase ?? trick.name}” in chat to use it.` : "It runs by itself at that time while I'm running."}</span>
            ) : (
              <>
                <button disabled={!check?.ok} onClick={save} title="⌘S / Ctrl+S">
                  {editingId ? "Save changes" : "Save trick"}
                </button>
                <button className="secondary" disabled={!check?.ok} onClick={() => dry(hasFiles)} title="See exactly what would happen, without changing anything">
                  Dry run{hasFiles ? " on files…" : ""}
                </button>
                <button className="secondary" disabled={!check?.ok} onClick={() => api.testTrick(trick)} title={hasFiles ? "Pick some files and run it once, without saving" : "Run it once now, without saving"}>
                  {hasFiles ? "Try it on files…" : "Run it now"}
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </main>
  );
}

function StepEditor({ step, onChange }: { step: Step; onChange: (s: Step) => void }) {
  const num = (v: string) => (v === "" ? undefined : Math.max(0, Number(v)));
  switch (step.action) {
    case "resize":
      return (
        <div className="step-edit">
          <strong>Resize</strong>
          <input type="number" min={1} value={step.width ?? ""} placeholder="width" onChange={(e) => onChange({ ...step, width: num(e.target.value) })} aria-label="Width" />
          ×
          <input type="number" min={1} value={step.height ?? ""} placeholder="height" onChange={(e) => onChange({ ...step, height: num(e.target.value) })} aria-label="Height" />
          <select value={step.fit ?? "inside"} onChange={(e) => onChange({ ...step, fit: e.target.value as "cover" })} aria-label="Fit">
            <option value="cover">crop to fill</option>
            <option value="inside">fit inside</option>
            <option value="contain">fit with bars</option>
            <option value="fill">stretch</option>
          </select>
        </div>
      );
    case "convert":
      return (
        <div className="step-edit">
          <strong>Convert to</strong>
          <select value={step.to} onChange={(e) => onChange({ ...step, to: e.target.value as "jpg" })}>
            {["jpg", "png", "webp", "pdf"].map((t) => (
              <option key={t} value={t}>{t.toUpperCase()}</option>
            ))}
          </select>
        </div>
      );
    case "compress":
      return (
        <div className="step-edit">
          <strong>Compress to</strong>
          <input type="number" min={0.1} step={0.1} value={step.targetMB ?? ""} placeholder="any size" onChange={(e) => onChange({ ...step, targetMB: num(e.target.value) })} aria-label="Target MB" />
          MB
        </div>
      );
    case "rename":
      return (
        <div className="step-edit">
          <strong>Rename to</strong>
          <input value={step.pattern} onChange={(e) => onChange({ ...step, pattern: e.target.value })} aria-label="Name pattern" />
          <span className="muted small">{"{date} {name} {n}"}</span>
        </div>
      );
    case "zip":
      return (
        <div className="step-edit">
          <strong>Zip, named</strong>
          <input value={step.name ?? ""} placeholder="first file's name" onChange={(e) => onChange({ ...step, name: e.target.value || undefined })} aria-label="Zip name" />
        </div>
      );
    case "move":
    case "copy":
      return (
        <div className="step-edit">
          <strong>{step.action === "move" ? "Move to" : "Copy to"}</strong>
          <input value={step.folder} onChange={(e) => onChange({ ...step, folder: e.target.value })} aria-label="Folder" />
        </div>
      );
    case "open_app":
      return (
        <div className="step-edit">
          <strong>Open the app</strong>
          <input value={step.app} maxLength={60} onChange={(e) => onChange({ ...step, app: e.target.value })} aria-label="App name" />
        </div>
      );
    case "open_url":
      return (
        <div className="step-edit">
          <strong>Open the link</strong>
          <input value={step.url} maxLength={2000} placeholder="https://…" onChange={(e) => onChange({ ...step, url: e.target.value })} aria-label="Link" />
        </div>
      );
    case "open_folder":
      return (
        <div className="step-edit">
          <strong>Open the folder</strong>
          <input value={step.folder} onChange={(e) => onChange({ ...step, folder: e.target.value })} aria-label="Folder" />
        </div>
      );
    case "timer":
      return (
        <div className="step-edit">
          <strong>Timer</strong>
          <input type="number" min={1} max={1440} value={step.minutes} onChange={(e) => onChange({ ...step, minutes: Math.max(1, Math.round(Number(e.target.value) || 1)) })} aria-label="Minutes" />
          min, then say
          <input value={step.label ?? ""} maxLength={80} placeholder="time's up" onChange={(e) => onChange({ ...step, label: e.target.value || undefined })} aria-label="Reminder text" />
        </div>
      );
    case "focus":
      return (
        <div className="step-edit">
          <strong>Focus for</strong>
          <input type="number" min={1} max={180} value={step.minutes} onChange={(e) => onChange({ ...step, minutes: Math.max(1, Math.round(Number(e.target.value) || 1)) })} aria-label="Minutes" />
          min
        </div>
      );
    case "say":
      return (
        <div className="step-edit">
          <strong>Say</strong>
          <input value={step.text} maxLength={140} onChange={(e) => onChange({ ...step, text: e.target.value })} aria-label="What he says" />
        </div>
      );
    default:
      return (
        <div className="step-edit">
          <strong>{describeStep(step)}</strong>
        </div>
      );
  }
}

function ConditionEditor({ c, onChange }: { c: Condition; onChange: (c: Condition) => void }) {
  if (c.if === "larger_than" || c.if === "smaller_than")
    return (
      <>
        <strong>{c.if === "larger_than" ? "Only files bigger than" : "Only files smaller than"}</strong>
        <input type="number" min={0} step={0.1} value={c.mb} onChange={(e) => onChange({ ...c, mb: Math.max(0, Number(e.target.value) || 0) })} aria-label="Megabytes" /> MB
      </>
    );
  if (c.if === "name_contains")
    return (
      <>
        <strong>Only files whose name contains</strong>
        <input value={c.text} maxLength={60} onChange={(e) => onChange({ ...c, text: e.target.value })} aria-label="Text in the name" />
      </>
    );
  return (
    <>
      <strong>Only file types</strong>
      <input value={c.types.join(", ")} onChange={(e) => onChange({ ...c, types: e.target.value.toLowerCase().split(/[\s,]+/).filter(Boolean).slice(0, 20) })} aria-label="File types" />
    </>
  );
}
