// Kile 2.0 Command Center: everything the assistant can do, in one window.
// Home · Chat · Commands · Workflows · Workspaces · Reminders · Memory · System · Characters · Settings.
// Every button does something real; things that need setup say what's missing instead of failing.
// Keyboard: 1–9 and 0 switch sections (when not typing), Tab moves through everything.
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { api } from "./api";
import { Chat } from "./Chat";
import { ACTIONS, type ActionId } from "../../shared/intel/actions";
import { describeStep, describeTrigger, isFileStep, type SavedTrick } from "../../shared/trick";
import type { AssistantSettings, BrainChoice } from "../../shared/intel/settings";
import type { MemoryItem } from "../../shared/intel/memory";

const TABS = ["Home", "Chat", "Commands", "Workflows", "Workspaces", "Reminders", "Memory", "System", "Characters", "Settings"] as const;
type Tab = (typeof TABS)[number];

interface Info { settings: AssistantSettings; watchActivity: boolean; keys: { anthropic: boolean; openai: boolean }; canEncrypt: boolean; appleStatus: string; platform: string; voice: string }
interface Reminder { id: string; at: number; text: string; kind: "timer" | "reminder" }
interface Workspace { id?: string; name: string; apps: string[]; folders: string[]; urls: string[] }
interface ActionLog { at: number; action: string; source: string; status: string; summary: string }
interface RunLog { at: string; trick: string; trigger: string; ok: boolean; dryRun: boolean; summary: string }
type Outcome = { status: string; result?: { ok: boolean; text: string }; reason?: string };

const BRAIN_LABEL: Record<BrainChoice, string> = {
  apple: "Apple on-device model (Mac, free, nothing leaves this Mac)",
  ollama: "Ollama on this computer (free, you install it)",
  lmstudio: "LM Studio on this computer (free, you install it)",
  anthropic: "Anthropic, cloud (your API key, paid)",
  openai: "OpenAI, cloud (your API key, paid)",
  none: "No model: commands and pocket brain only",
};
const AWARENESS = [
  "Nothing. He doesn't notice what you're doing.",
  "The name of the app you're using.",
  "+ what kind of website is in your front browser tab (only the category, never the address).",
  "+ the contents of files you attach in chat, when you ask him about them.",
];
const EXAMPLES: Partial<Record<ActionId, string>> = {
  system_info: "How much battery do I have?",
  open_app: "Open Calculator",
  open_url: "Open https://example.com",
  open_folder: "Open my downloads folder",
  set_timer: "Set a timer for 10 minutes",
  set_reminder: "Remind me at 5pm to stretch",
  list_reminders: "What are my reminders?",
  cancel_reminders: "Cancel all my reminders",
  start_focus: "Focus for 25 minutes",
  run_trick: "Compress this (attach a file first)",
  remember: "Remember that I like lo-fi while I study",
  forget: "Forget everything",
  open_workspace: "Open homework workspace",
  run_workflow: "Study time (a trick you say)",
  git_status: "Git status (developer mode)",
};
/** Plain-language descriptions (the registry's hints are written for models). */
const USER_HINT: Partial<Record<ActionId, string>> = {
  system_info: "Battery, CPU, memory, disk, uptime and system version, read live.",
  open_app: "Any app installed on this computer.",
  open_url: "Opens https links in your browser.",
  open_folder: "Only folders you've allowed in Settings.",
  set_timer: "From 1 second up to 24 hours.",
  set_reminder: "At a time, up to a month ahead. Survives restarts.",
  list_reminders: "What's coming up.",
  cancel_reminders: "Clears your reminders.",
  start_focus: "Kile goes on an adventure while you work.",
  run_trick: "Compress, convert, merge or get audio from files you give him in chat.",
  remember: "Only what you ask him to remember.",
  forget: "Removes memories.",
  open_workspace: "A saved set of apps, folders and links.",
  run_workflow: "A trick you start by saying its name.",
  git_status: "Read-only, one repo you pick.",
};
const RISK_TEXT: Record<string, string> = { A: "runs straight away", B: "runs when you ask; asks first if a model suggests it", C: "always asks you first", D: "never" };
const isMac = navigator.userAgent.includes("Mac");
const when = (ms: number) => new Date(ms).toLocaleString([], { weekday: "short", hour: "numeric", minute: "2-digit" });

export function Center() {
  const first = decodeURIComponent(location.hash.split(":")[1] ?? "") as Tab;
  const [tab, setTab] = useState<Tab>(TABS.includes(first) ? first : "Home");
  const [info, setInfo] = useState<Info | null>(null);
  const [toast, setToast] = useState("");
  const reload = useCallback(async () => setInfo(await api.assistantGet()), []);

  useEffect(() => {
    void reload();
    const offs = [api.on("settings:changed", () => void reload()), api.on("center:tab", (t: string) => TABS.includes(t as Tab) && setTab(t as Tab))];
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement;
      if (typing || e.metaKey || e.ctrlKey || e.altKey) return;
      const i = e.key === "0" ? 9 : Number(e.key) - 1;
      if (i >= 0 && i < TABS.length) setTab(TABS[i]);
    };
    window.addEventListener("keydown", onKey);
    return () => (offs.forEach((o) => o()), window.removeEventListener("keydown", onKey));
  }, [reload]);

  const toastTimer = useRef<number | undefined>(undefined);
  const say = (t: string) => {
    setToast(t);
    // One timer: an older message's timer must not hide a newer one early.
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(""), 6000);
  };
  /** A button press is the confirmation: actions run with source "button". */
  const run = async (id: ActionId, params: unknown): Promise<Outcome> => {
    const out: Outcome = await api.assistantRun(id, params);
    say(out.result?.text ?? out.reason ?? "Done.");
    return out;
  };
  const ask = (text: string) => {
    api.chatAsk({ text, files: [] });
    setTab("Chat");
  };

  return (
    <div className="center">
      <nav className="center-rail" aria-label="Command Center sections">
        {TABS.map((t, i) => (
          <button key={t} className={tab === t ? "on" : ""} aria-current={tab === t ? "page" : undefined} onClick={() => setTab(t)} title={`${t} (${(i + 1) % 10})`}>
            {t}
          </button>
        ))}
      </nav>
      <main className="center-main">
        {toast && <div className="center-toast" role="status">{toast}</div>}
        {!info ? (
          <p className="muted">Loading…</p>
        ) : tab === "Home" ? (
          <Home info={info} go={setTab} />
        ) : tab === "Chat" ? (
          <div className="center-chat"><Chat embedded /></div>
        ) : tab === "Commands" ? (
          <Commands info={info} ask={ask} />
        ) : tab === "Workflows" ? (
          <Workflows say={say} />
        ) : tab === "Workspaces" ? (
          <Workspaces run={run} />
        ) : tab === "Reminders" ? (
          <Reminders run={run} say={say} />
        ) : tab === "Memory" ? (
          <Memory info={info} say={say} />
        ) : tab === "System" ? (
          <System info={info} run={run} reload={reload} />
        ) : tab === "Characters" ? (
          <Characters say={say} />
        ) : (
          <SettingsPane info={info} setInfo={setInfo} say={say} />
        )}
      </main>
    </div>
  );
}

function Section({ title, children, hint }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="center-section">
      <h2>{title}</h2>
      {hint && <p className="muted small">{hint}</p>}
      {children}
    </section>
  );
}

// ---------------------------------------------------------------- Home
function Home({ info, go }: { info: Info; go: (t: Tab) => void }) {
  const [rem, setRem] = useState<Reminder[]>([]);
  const [hist, setHist] = useState<ActionLog[]>([]);
  useEffect(() => {
    api.remindersList().then(setRem);
    api.assistantHistory().then((h: { actions: ActionLog[] }) => setHist(h.actions.slice(0, 5)));
  }, []);
  const s = info.settings;
  return (
    <>
      <Section title="Right now">
        <ul className="center-facts">
          <li><strong>Brain:</strong> {s.enabled ? BRAIN_LABEL[s.brain] : "Models off: commands and pocket brain only"}</li>
          <li><strong>Notices:</strong> level {info.watchActivity ? s.awareness : 0}. {AWARENESS[info.watchActivity ? s.awareness : 0]}</li>
          <li><strong>Voice:</strong> {info.voice === "off" ? "off" : info.voice === "unavailable" ? "not available here" : `push-to-talk with ${s.voice.hotkey.replace("CommandOrControl", isMac ? "⌘" : "Ctrl")}`}</li>
        </ul>
        <div className="row">
          <button onClick={() => go("Chat")}>Chat</button>
          {info.voice !== "off" && info.voice !== "unavailable" && <button className="secondary" onClick={() => api.voiceToggle()}>🎙 Push to talk</button>}
          <button className="secondary" onClick={() => api.openWindow("teach")}>Teach a trick</button>
          <button className="secondary" onClick={() => go("Settings")}>Change settings</button>
        </div>
      </Section>
      <Section title="Coming up">
        {rem.length ? <ul className="list">{rem.slice(0, 3).map((r) => <li key={r.id}>{r.kind === "timer" ? "Timer" : r.text} · {when(r.at)}</li>)}</ul> : <p className="muted">No reminders. Say “remind me at 5pm to …”.</p>}
      </Section>
      <Section title="Recently">
        {hist.length ? <ul className="list">{hist.map((h, i) => <li key={i}>{h.summary} <span className="muted small">· {h.status} · {new Date(h.at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</span></li>)}</ul> : <p className="muted">Nothing yet.</p>}
      </Section>
    </>
  );
}

// ---------------------------------------------------------------- Commands
function Commands({ info, ask }: { info: Info; ask: (t: string) => void }) {
  const s = info.settings;
  const allowed = (p: string) => p === "none" || (p === "dev" ? s.devMode && !!s.devRepo : (s.allow as Record<string, boolean>)[p] ?? false);
  const plat = info.platform === "win32" ? "win32" : "darwin";
  return (
    <Section title="What I can do" hint="Type or say any of these. Click an example to try it in chat. Commands work offline, with no model.">
      <table className="center-table">
        <thead><tr><th>Action</th><th>Try</th><th>Safety</th><th>Status</th></tr></thead>
        <tbody>
          {(Object.keys(ACTIONS) as ActionId[]).filter((id) => ACTIONS[id].risk !== "D").map((id) => {
            const a = ACTIONS[id];
            const ok = allowed(a.permission) && (a.os as readonly string[]).includes(plat);
            const ex = EXAMPLES[id];
            return (
              <tr key={id}>
                <td><strong>{a.title}</strong><div className="muted small">{USER_HINT[id] ?? a.hint}</div></td>
                <td>{ex && ok && !/attach|developer|say\)/.test(ex) ? <button className="link" onClick={() => ask(ex)}>{ex}</button> : <span className="muted small">{ex}</span>}</td>
                <td className="small">Class {a.risk}: {RISK_TEXT[a.risk]}</td>
                <td className="small">{ok ? "✓ on" : a.permission === "dev" ? "Developer mode off" : (a.os as readonly string[]).includes(plat) ? `Off in Settings (${a.permission})` : "Not on this OS"}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="muted small">Never: deleting your files or running shell, AppleScript or PowerShell commands. Those don't exist in Kile.</p>
    </Section>
  );
}

// ---------------------------------------------------------------- Workflows
function Workflows({ say }: { say: (t: string) => void }) {
  const [tricks, setTricks] = useState<SavedTrick[]>([]);
  const [runs, setRuns] = useState<RunLog[]>([]);
  const load = useCallback(async () => {
    const s = await api.getSettings();
    setTricks(s.tricks);
    setRuns((await api.assistantHistory()).workflows.slice(0, 12));
  }, []);
  useEffect(() => {
    void load();
    return api.on("settings:changed", () => void load());
  }, [load]);
  return (
    <>
      <Section title="Your tricks" hint="Same tricks as Settings → Tricks. Say-it tricks run from chat or push-to-talk; scheduled ones run at their time while Kile is running.">
        <div className="row">
          <button onClick={() => api.openWindow("teach")}>+ Teach a trick</button>
          <button className="secondary" onClick={async () => (await api.importTricks(), load())}>Import from file…</button>
        </div>
        {tricks.length === 0 && <p className="muted">None yet.</p>}
        <ul className="list">
          {tricks.map((t) => (
            <li key={t.id} className={`trick-row ${t.disabled ? "disabled" : ""}`}>
              <div>
                <strong>{t.name}</strong> {t.imported && <span className="pill warn">imported: check it, then turn it on</span>}
                <div className="muted small">{describeTrigger(t.trigger)}: {t.steps.map(describeStep).join(" → ")}</div>
                <div className="muted small">Used {t.runs ?? 0}×{t.lastRun ? ` · last ${new Date(t.lastRun).toLocaleString()}` : ""}</div>
              </div>
              <div className="trick-buttons">
                <button className="secondary small" disabled={t.disabled} onClick={async () => { const r = await api.runTrickNow(t.id); say(r.text); void load(); }}>
                  {t.steps.some(isFileStep) ? "Run on files…" : "Run now"}
                </button>
                <button className="secondary small" onClick={() => api.editTrick(t.id)}>Edit</button>
                <button className="secondary small" onClick={async () => (await api.toggleTrick(t.id), load())}>{t.disabled ? "Turn on" : "Turn off"}</button>
              </div>
            </li>
          ))}
        </ul>
      </Section>
      <Section title="Run history" hint="Every run and dry run, newest first. Only names and counts are kept, never file contents.">
        {runs.length ? (
          <ul className="list">{runs.map((r, i) => <li key={i} className="small">{r.ok ? "✓" : "✗"} <strong>{r.trick}</strong> ({r.dryRun ? "dry run" : r.trigger}) · {r.summary} <span className="muted">· {new Date(r.at).toLocaleString()}</span></li>)}</ul>
        ) : <p className="muted">No runs yet.</p>}
      </Section>
    </>
  );
}

// ---------------------------------------------------------------- Workspaces
function Workspaces({ run }: { run: (id: ActionId, p: unknown) => Promise<Outcome> }) {
  const [list, setList] = useState<Workspace[]>([]);
  const [edit, setEdit] = useState<Workspace | null>(null);
  const [err, setErr] = useState("");
  const load = useCallback(async () => setList(await api.workspacesList()), []);
  useEffect(() => void load(), [load]);
  const save = async () => {
    if (!edit) return;
    const r = await api.workspacesSave(edit);
    if (!r.ok) return setErr(r.reason);
    setErr("");
    setEdit(null);
    void load();
  };
  return (
    <Section title="Workspaces" hint="A workspace opens a set of apps, folders and links at once: “open homework workspace”. Folders must be in your allowed folders; links must be https.">
      {!edit && (
        <div className="row">
          <button onClick={() => setEdit({ name: "", apps: [], folders: [], urls: [] })}>+ New workspace</button>
          {isMac && <button className="secondary" onClick={async () => setEdit({ name: "My setup", apps: await api.workspacesRunningApps(), folders: [], urls: [] })}>Save the apps I have open</button>}
        </div>
      )}
      {edit && (
        <div className="card">
          <label className="field"><span>Name</span><input value={edit.name} maxLength={40} onChange={(e) => setEdit({ ...edit, name: e.target.value })} autoFocus /></label>
          <label className="field"><span>Apps (comma-separated)</span><input value={edit.apps.join(", ")} onChange={(e) => setEdit({ ...edit, apps: e.target.value.split(",").map((x) => x.trim()).filter(Boolean) })} placeholder="Notes, Calculator, Spotify" /></label>
          <div className="field">
            <span>Folders</span>
            {edit.folders.map((f) => <div key={f} className="row small">{f} <button className="secondary small" onClick={() => setEdit({ ...edit, folders: edit.folders.filter((x) => x !== f) })}>Remove</button></div>)}
            <button className="secondary small" onClick={async () => { const f = await api.workspacesPickFolder(); if (f) setEdit({ ...edit, folders: [...new Set([...edit.folders, f])] }); }}>+ Add a folder…</button>
          </div>
          <label className="field"><span>Links (one per line, https only)</span><textarea rows={2} value={edit.urls.join("\n")} onChange={(e) => setEdit({ ...edit, urls: e.target.value.split("\n").map((x) => x.trim()).filter(Boolean) })} /></label>
          {err && <div className="warning"><span>{err}</span></div>}
          <div className="row"><button onClick={save}>Save</button><button className="secondary" onClick={() => (setEdit(null), setErr(""))}>Cancel</button></div>
        </div>
      )}
      {list.length === 0 && !edit && <p className="muted">No workspaces yet.</p>}
      <ul className="list">
        {list.map((w) => (
          <li key={w.id} className="trick-row">
            <div>
              <strong>{w.name}</strong>
              <div className="muted small">{[...w.apps, ...w.folders.map((f) => f.split(/[\\/]/).pop()), ...w.urls.map((u) => { try { return new URL(u).hostname; } catch { return u; } })].join(" · ") || "empty"}</div>
            </div>
            <div className="trick-buttons">
              <button className="secondary small" onClick={() => run("open_workspace", { name: w.name })}>Open</button>
              <button className="secondary small" onClick={() => setEdit(w)}>Edit</button>
              <button className="secondary small" onClick={async () => (await api.workspacesDelete(w.id), load())}>Delete</button>
            </div>
          </li>
        ))}
      </ul>
    </Section>
  );
}

// ---------------------------------------------------------------- Reminders
function Reminders({ run, say }: { run: (id: ActionId, p: unknown) => Promise<Outcome>; say: (t: string) => void }) {
  const [list, setList] = useState<Reminder[]>([]);
  const [text, setText] = useState("");
  const [mins, setMins] = useState(10);
  const load = useCallback(async () => setList(await api.remindersList()), []);
  useEffect(() => {
    void load();
    // Only while the window is on screen; catch up the moment it comes back.
    const t = window.setInterval(() => document.hidden || void load(), 15_000);
    const onVis = () => document.hidden || void load();
    document.addEventListener("visibilitychange", onVis);
    return () => (window.clearInterval(t), document.removeEventListener("visibilitychange", onVis));
  }, [load]);
  const add = async () => {
    const out = text.trim()
      ? await run("set_reminder", { at: new Date(Date.now() + mins * 60_000).toISOString(), text: text.trim() })
      : await run("set_timer", { seconds: mins * 60 });
    if (out.status === "done") setText("");
    void load();
  };
  return (
    <Section title="Timers and reminders" hint="They survive a restart. If one comes due while Kile is closed, he tells you when he's back.">
      <div className="row">
        <input value={text} maxLength={200} placeholder="What to remind you (empty = plain timer)" onChange={(e) => setText(e.target.value)} aria-label="Reminder text" />
        in <input type="number" min={1} max={1440} value={mins} onChange={(e) => setMins(Math.max(1, Math.min(1440, Math.round(Number(e.target.value) || 1))))} aria-label="Minutes" style={{ width: 70 }} /> min
        <button onClick={add}>Add</button>
      </div>
      {list.length === 0 ? <p className="muted">Nothing coming up.</p> : (
        <ul className="list">
          {list.map((r) => (
            <li key={r.id} className="trick-row">
              <div><strong>{r.kind === "timer" ? `Timer${r.text ? `: ${r.text}` : ""}` : r.text}</strong><div className="muted small">{when(r.at)}</div></div>
              <button className="secondary small" onClick={async () => { await api.remindersCancel(r.id); say("Cancelled."); void load(); }}>Cancel</button>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

// ---------------------------------------------------------------- Memory
function Memory({ info, say }: { info: Info; say: (t: string) => void }) {
  const [list, setList] = useState<MemoryItem[]>([]);
  const [draft, setDraft] = useState("");
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null);
  const load = useCallback(async () => setList(await api.memoryList()), []);
  useEffect(() => void load(), [load]);
  const on = info.settings.allow.memory;
  return (
    <Section title="What Kile remembers about you" hint="Only things you asked him to remember. Stored on this computer in kile-assistant.json. Passwords, card numbers and keys are refused.">
      {!on && <div className="warning"><span>Memory is switched off in Settings, so he won't save new memories or use these in answers.</span></div>}
      <div className="row">
        <input value={draft} maxLength={280} placeholder="Something to remember, e.g. I study best in the morning" onChange={(e) => setDraft(e.target.value)} aria-label="New memory" disabled={!on} />
        <button disabled={!on || !draft.trim()} onClick={async () => { const r = await api.memoryAdd(draft, "fact"); say(r?.text ?? ""); if (r?.ok) setDraft(""); void load(); }}>Remember</button>
      </div>
      {list.length === 0 ? <p className="muted">Nothing yet. In chat: “remember that …”.</p> : (
        <ul className="list">
          {list.map((m) => (
            <li key={m.id} className="trick-row">
              {editing?.id === m.id ? (
                <input value={editing.text} maxLength={280} autoFocus aria-label="Edit memory" onChange={(e) => setEditing({ id: m.id, text: e.target.value })} onKeyDown={async (e) => {
                  if (e.key === "Enter") { const r = await api.memoryEdit(m.id, editing.text); if (r.ok) setEditing(null); else say(r.reason); void load(); }
                  if (e.key === "Escape") setEditing(null);
                }} />
              ) : (
                <div><strong>{m.text}</strong><div className="muted small">{m.kind} · {new Date(m.updatedAt).toLocaleDateString()}</div></div>
              )}
              <div className="trick-buttons">
                {editing?.id === m.id
                  ? <button className="secondary small" onClick={async () => { const r = await api.memoryEdit(m.id, editing.text); if (r.ok) setEditing(null); else say(r.reason); void load(); }}>Save</button>
                  : <button className="secondary small" onClick={() => setEditing({ id: m.id, text: m.text })}>Edit</button>}
                <button className="secondary small" onClick={async () => (await api.memoryDelete(m.id), load())}>Forget</button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <div className="row">
        <button className="secondary" onClick={async () => say((await api.memoryExport()) ? "Exported." : "Cancelled.")}>Export…</button>
        <button className="secondary" onClick={async () => { const r = await api.memoryImport(); if (r) say(r.error ?? `Imported ${r.added}, skipped ${r.skipped}.`); void load(); }} disabled={!on}>Import…</button>
        <button className="secondary danger" disabled={!list.length} onClick={async () => { if (await api.memoryClear()) { say("Forgotten."); void load(); } }}>Forget everything…</button>
      </div>
    </Section>
  );
}

// ---------------------------------------------------------------- System
function System({ info, run, reload }: { info: Info; run: (id: ActionId, p: unknown) => Promise<Outcome>; reload: () => Promise<void> }) {
  const [facts, setFacts] = useState("");
  const [hist, setHist] = useState<ActionLog[]>([]);
  const [git, setGit] = useState("");
  const [notes, setNotes] = useState<{ id: string; text: string; at: string }[]>([]);
  const [note, setNote] = useState("");
  const loadHist = useCallback(async () => setHist((await api.assistantHistory()).actions), []);
  const refresh = useCallback(async () => {
    const out = await api.assistantRun("system_info", { topic: "all" });
    setFacts(out.result?.text ?? out.reason ?? "");
  }, []);
  useEffect(() => {
    void refresh();
    void loadHist();
    api.notesList().then(setNotes);
  }, [refresh, loadHist]);
  const s = info.settings;
  return (
    <>
      <Section title="This computer" hint="Read live from the system, on this computer.">
        <p>{facts || "…"}</p>
        <button className="secondary" onClick={refresh}>Refresh</button>
      </Section>
      <Section title="What Kile did" hint="Every action: who asked (you, a button, a model, a trick), what happened. No file contents or chat text.">
        {hist.length ? <ul className="list center-log">{hist.slice(0, 40).map((h, i) => <li key={i} className="small"><strong>{h.status}</strong> · {h.summary} <span className="muted">· {h.source} · {new Date(h.at).toLocaleString()}</span></li>)}</ul> : <p className="muted">Nothing yet.</p>}
        <button className="secondary" disabled={!hist.length} onClick={async () => (await api.assistantClearHistory(), loadHist())}>Clear history</button>
      </Section>
      <Section title="Developer mode" hint="Optional. Read-only git status of one repo you pick, plus private notes. Kile never runs other git commands.">
        <label className="toggle">
          <input type="checkbox" checked={s.devMode} onChange={async (e) => { await api.assistantUpdate({ devMode: e.target.checked }); void reload(); }} />
          <span>Developer mode</span>
        </label>
        {s.devMode && (
          <>
            <div className="row">
              <span className="small">{s.devRepo ? `Repo: ${s.devRepo}` : "No repo picked yet."}</span>
              <button className="secondary small" onClick={async () => { await api.assistantPickDevRepo(); void reload(); }}>{s.devRepo ? "Change…" : "Pick a repo…"}</button>
              {s.devRepo && <button className="secondary small" onClick={async () => { const o = await run("git_status", {}); setGit(o.result?.text ?? o.reason ?? ""); }}>Git status</button>}
            </div>
            {git && <p className="small">{git}</p>}
            <div className="row">
              <input value={note} maxLength={2000} placeholder="A note to self" onChange={(e) => setNote(e.target.value)} aria-label="New note" />
              <button disabled={!note.trim()} onClick={async () => { setNotes(await api.notesAdd(note)); setNote(""); }}>Add note</button>
            </div>
            <ul className="list">{notes.map((n) => <li key={n.id} className="trick-row small"><span>{n.text}</span><button className="secondary small" onClick={async () => setNotes(await api.notesDelete(n.id))}>Delete</button></li>)}</ul>
          </>
        )}
      </Section>
    </>
  );
}

// ---------------------------------------------------------------- Characters
function Characters({ say }: { say: (t: string) => void }) {
  const [looks, setLooks] = useState<{ id: string; name: string; config: unknown }[]>([]);
  useEffect(() => void api.looksList().then(setLooks), []);
  return (
    <Section title="Characters" hint="Kile is a character first. Design him, dress him, and switch between saved looks.">
      <div className="row">
        <button onClick={() => api.openWindow("customize")}>Open Character Creator</button>
        <button className="secondary" onClick={() => api.openWindow("backpack")}>Backpack</button>
        <button className="secondary" onClick={() => api.openWindow("world")}>World</button>
        <button className="secondary" onClick={() => api.openWindow("journal")}>Journal</button>
      </div>
      <h3>Saved looks</h3>
      {looks.length === 0 ? <p className="muted">No saved looks yet. Save one in the Character Creator.</p> : (
        <ul className="list">
          {looks.map((l) => (
            <li key={l.id} className="trick-row">
              <strong>{l.name}</strong>
              <button className="secondary small" onClick={async () => { const r = await api.saveAvatar(l.config); say(r.ok ? `Wearing “${l.name}”.` : r.reason); }}>Wear</button>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

// ---------------------------------------------------------------- Settings
function SettingsPane({ info, setInfo, say }: { info: Info; setInfo: (i: Info) => void; say: (t: string) => void }) {
  const s = info.settings;
  const [caps, setCaps] = useState<Record<string, { available: boolean; reason?: string; models?: string[] }>>({});
  const [key, setKey] = useState("");
  const [pendingCloud, setPendingCloud] = useState<BrainChoice | null>(null);
  const [consent, setConsent] = useState(false);
  const update = async (patch: unknown) => setInfo(await api.assistantUpdate(patch));
  const detect = async (id: string) => setCaps({ ...caps, [id]: await api.assistantDetect(id) });
  useEffect(() => {
    if (s.brain === "ollama" || s.brain === "lmstudio") void detect(s.brain);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.brain]);
  const pick = (b: BrainChoice) => {
    if ((b === "anthropic" || b === "openai") && b !== s.brain) {
      setPendingCloud(b);
      setConsent(false);
      return;
    }
    setPendingCloud(null);
    void update({ brain: b });
  };
  const cloud = pendingCloud ?? s.brain;
  const keyId: "anthropic" | "openai" | null = cloud === "anthropic" || cloud === "openai" ? cloud : null;
  const brains: BrainChoice[] = info.platform === "darwin" ? ["apple", "ollama", "lmstudio", "anthropic", "openai", "none"] : ["ollama", "lmstudio", "anthropic", "openai", "none"];
  return (
    <>
      <Section title="Assistant" hint="Commands and the pocket brain always work, offline and free. Everything below is optional.">
        <label className="toggle">
          <input type="checkbox" checked={s.enabled} onChange={(e) => update({ enabled: e.target.checked })} />
          <span>Use a model for bigger questions, and voice <small className="muted">· off = nothing extra runs</small></span>
        </label>
      </Section>
      {s.enabled && (
        <Section title="Who answers bigger questions" hint="Only the one you pick. If it's down, Kile says so. He never switches to another one, and never to the cloud, by himself.">
          <div className="center-radios" role="radiogroup" aria-label="Brain">
            {brains.map((b) => (
              <label key={b} className="toggle">
                <input type="radio" name="brain" checked={(pendingCloud ?? s.brain) === b} onChange={() => pick(b)} />
                <span>{BRAIN_LABEL[b]}{b === "apple" && info.appleStatus === "unavailable" && <small className="muted"> · not available on this Mac</small>}</span>
              </label>
            ))}
          </div>
          {(s.brain === "ollama" || s.brain === "lmstudio") && !pendingCloud && (
            <div className="card">
              <label className="field"><span>Server (must be on this computer)</span><input defaultValue={s[s.brain].url} onBlur={(e) => update({ [s.brain]: { url: e.target.value } })} aria-label="Server address" /></label>
              <div className="row">
                <button className="secondary small" onClick={() => detect(s.brain)}>Check</button>
                <span className="small">{caps[s.brain] ? (caps[s.brain].available ? `Running. ${caps[s.brain].models?.length ?? 0} model(s).` : caps[s.brain].reason) : ""}</span>
              </div>
              {caps[s.brain]?.models?.length ? (
                <label className="field"><span>Model</span>
                  <select value={s[s.brain].model} onChange={(e) => update({ [s.brain]: { model: e.target.value } })}>
                    <option value="">Pick one…</option>
                    {caps[s.brain].models!.map((m) => <option key={m} value={m}>{m}</option>)}
                  </select>
                </label>
              ) : null}
              <p className="muted small">Kile never downloads or starts models. {s.brain === "ollama" ? "Install Ollama and pull a model yourself." : "Load a model in LM Studio and start its server."}</p>
            </div>
          )}
          {keyId && (
            <div className="card">
              {pendingCloud && (
                <>
                  <p><strong>Before you switch to {pendingCloud === "anthropic" ? "Anthropic" : "OpenAI"}:</strong> questions the commands and pocket brain can't answer will be sent over the internet to {pendingCloud === "anthropic" ? "Anthropic" : "OpenAI"} with your key, along with: the chat so far, a few memories that match the question, and what kind of app or site you're on (if awareness is on). File contents are sent only at awareness level 3, and only for files you attach. Your account is billed for it. Nothing is sent until you ask something.</p>
                  <label className="toggle"><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} /><span>I understand and want this</span></label>
                </>
              )}
              <div className="row">
                <input type="password" value={key} placeholder={info.keys[keyId] ? "Key saved (enter a new one to replace it)" : keyId === "anthropic" ? "sk-ant-…" : "sk-…"} onChange={(e) => setKey(e.target.value)} aria-label="API key" autoComplete="off" />
                <button className="secondary" disabled={!key} onClick={async () => { const r = await api.assistantSetKey(keyId, key); setKey(""); say(r.ok ? "Key saved, encrypted on this computer." : r.reason); setInfo(r.info); }}>Save key</button>
                {info.keys[keyId] && <button className="secondary" onClick={async () => setInfo(await api.assistantRemoveKey(keyId))}>Remove key</button>}
              </div>
              {!info.canEncrypt && <p className="muted small">This computer can't encrypt secrets right now, so keys can't be saved.</p>}
              {keyId === "anthropic" ? (
                <label className="field"><span>Model</span>
                  <select value={s.anthropic.model} onChange={(e) => update({ anthropic: { model: e.target.value } })}>
                    <option value="claude-opus-5-5">Claude Opus 5.5 (default)</option>
                    <option value="claude-sonnet-5-5">Claude Sonnet 5.5</option>
                    <option value="claude-haiku-5-5">Claude Haiku 5.5</option>
                  </select>
                </label>
              ) : (
                <label className="field"><span>Model name</span><input defaultValue={s.openai.model} placeholder="the model id from your OpenAI account" onBlur={(e) => update({ openai: { model: e.target.value } })} /></label>
              )}
              {pendingCloud && (
                <div className="row">
                  <button disabled={!consent} onClick={async () => { await update({ brain: pendingCloud, cloudConsent: true }); setPendingCloud(null); say("Switched. Cloud answers are tagged “cloud” in chat."); }}>Switch to {pendingCloud === "anthropic" ? "Anthropic" : "OpenAI"}</button>
                  <button className="secondary" onClick={() => setPendingCloud(null)}>Cancel</button>
                </div>
              )}
            </div>
          )}
        </Section>
      )}
      <Section title="What Kile may do" hint="Switch off anything you don't want. Deleting files and running commands are never possible.">
        <label className="toggle"><input type="checkbox" checked={s.allow.apps} onChange={(e) => update({ allow: { apps: e.target.checked } })} /><span>Open apps, links and workspaces</span></label>
        <label className="toggle"><input type="checkbox" checked={s.allow.files} onChange={(e) => update({ allow: { files: e.target.checked } })} /><span>Work on files you give him in chat, and open allowed folders <small className="muted">· originals never changed</small></span></label>
        <label className="toggle"><input type="checkbox" checked={s.allow.memory} onChange={(e) => update({ allow: { memory: e.target.checked } })} /><span>Remember things you ask him to</span></label>
      </Section>
      <Section title="What Kile notices" hint="Nothing is recorded: no screenshots, no keystrokes. Website addresses and titles are never saved or sent.">
        <div className="center-radios" role="radiogroup" aria-label="Awareness">
          {AWARENESS.map((t, i) => (
            <label key={i} className="toggle">
              <input type="radio" name="awareness" checked={(info.watchActivity ? s.awareness : 0) === i} onChange={() => update({ awareness: i })} />
              <span><strong>{i}</strong> · {t}</span>
            </label>
          ))}
        </div>
      </Section>
      {s.enabled && (
        <Section title="Voice" hint={info.platform === "darwin" ? "Push-to-talk only. Speech becomes text on this Mac (on-device), is never recorded, and the mic is on only while the red 🎙 shows. No wake word." : "Push-to-talk only, using Windows' offline dictation. Never recorded. No wake word. (Not yet tested on Windows.)"}>
          <label className="toggle"><input type="checkbox" checked={s.voice.enabled} onChange={(e) => update({ voice: { enabled: e.target.checked } })} /><span>Push-to-talk</span></label>
          {s.voice.enabled && (
            <label className="field"><span>Shortcut</span><input defaultValue={s.voice.hotkey} onBlur={(e) => update({ voice: { hotkey: e.target.value } })} aria-label="Push-to-talk shortcut" /></label>
          )}
          {info.voice === "unavailable" && <p className="muted small">Voice isn't available on this computer.</p>}
        </Section>
      )}
      <Section title="Everything else">
        <button className="secondary" onClick={() => api.openWindow("settings")}>Open Settings (look, behaviour, folders, backup)</button>
      </Section>
    </>
  );
}
