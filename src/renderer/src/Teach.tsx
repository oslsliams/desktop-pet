// Teach a Trick, with no AI: describe it in a sentence (an offline reader
// fills the builder), or build it step by step. Always previewed before saving.
import { useEffect, useMemo, useState } from "react";
import { api } from "./api";
import { Icon } from "./Icon";
import { parseSentence, nameFor } from "../../shared/parse";
import { AUDIO_TYPES, IMAGE_TYPES, VIDEO_TYPES, describeStep, describeTrigger, fileTypesOf, type Step, type Trick } from "../../shared/trick";

const EXAMPLES = [
  "When I take a screenshot, copy it to my clipboard",
  "When I drop photos, make them 1080x1080, save as JPG in ~/Pictures/TikTok",
  "Shrink videos to 8 MB for Discord",
  "When I press Ctrl+Shift+Z, zip the files and name it with today's date",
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
];

/** Ready-made skills: one click fills the builder (research: templates beat blank pages). */
const TEMPLATES: { label: string; trick: Trick }[] = [
  { label: "📸 Screenshot → clipboard", trick: { name: "Screenshot to clipboard", trigger: { type: "screenshot" }, steps: [{ action: "clipboard" }] } },
  { label: "📸 Screenshot → small JPG on clipboard", trick: { name: "Small screenshot", trigger: { type: "screenshot" }, steps: [{ action: "resize", width: 1600, fit: "inside" }, { action: "convert", to: "jpg" }, { action: "clipboard" }] } },
  { label: "📸 Screenshots into a folder", trick: { name: "File screenshots", trigger: { type: "screenshot" }, steps: [{ action: "move", folder: "~/Pictures/Screenshots" }] } },
  { label: "📧 Make it emailable", trick: { name: "Emailable", trigger: { type: "drop", fileTypes: [...IMAGE_TYPES, ...VIDEO_TYPES] }, steps: [{ action: "compress", targetMB: 20 }] } },
  { label: "🎵 Video → MP3", trick: { name: "Get MP3", trigger: { type: "drop", fileTypes: [...VIDEO_TYPES] }, steps: [{ action: "extract_audio" }] } },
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
    });
  }, []);

  const trick: Trick = useMemo(
    () => ({ name: (nameTouched ? name : nameFor(steps)) || "My trick", trigger, steps }),
    [name, nameTouched, trigger, steps],
  );

  // Re-check the trick (validation + folder warnings) whenever it changes.
  useEffect(() => {
    setSaved(false);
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
    setNameTouched(false);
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
          </div>
          {trigger.type === "screenshot" && <p className="muted small">I'll notice each new screenshot you take (⌘⇧3, ⌘⇧4, ⌘⇧5, or Win+PrtSc) and run this on it.</p>}
          {trigger.type === "hotkey" && (
            <input
              value={trigger.keys}
              onChange={(e) => setTrigger({ ...trigger, keys: e.target.value })}
              placeholder="CommandOrControl+Shift+K"
              aria-label="Shortcut keys"
            />
          )}
          <div className="chips" hidden={trigger.type === "screenshot"}>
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
              if (a && steps.length < 10) setSteps([...steps, a.make()]);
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
      </section>

      {steps.length > 0 && (
        <div className="card">
          <h2>{trick.name}</h2>
          <p className="muted">{describeTrigger(trick.trigger)}:</p>
          <ol className="steps">
            {steps.map((s, i) => (
              <li key={i}>{describeStep(s)}</li>
            ))}
          </ol>
          <p className="muted small">Your original files are never deleted or overwritten. New files get new names.</p>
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
                <button className="secondary" disabled={!check?.ok} onClick={() => api.testTrick(trick)} title="Pick some files and run it once, without saving">
                  Try it on files…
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
    default:
      return (
        <div className="step-edit">
          <strong>{describeStep(step)}</strong>
        </div>
      );
  }
}
