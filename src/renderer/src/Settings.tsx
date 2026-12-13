import { useCallback, useEffect, useState } from "react";
import { api } from "./api";
import { Icon } from "./Icon";
import { describeStep, describeTrigger, type SavedTrick } from "../../shared/trick";

interface S {
  petName: string;
  personality: "chill" | "hype" | "sarcastic";
  allowedFolders: string[];
  scale: number;
  opacity: number;
  walking: boolean;
  walkSpeed: number;
  sleepAfterMin: number;
  speech: "all" | "less" | "off";
  powerSaver: "auto" | "on" | "off";
  reduceMotion: boolean;
  snapToBottom: boolean;
  quietHours: { enabled: boolean; from: number; to: number };
  watchDownloads: boolean;
  watchDesktop: boolean;
  ignoredSuggestions: string[];
  notifyLongTasks: boolean;
  focusMinutes: number;
  breakMinutes: number;
  launchAtLogin: boolean;
  hideDockIcon: boolean;
  showTray: boolean;
  watchActivity: boolean;
  checkUpdates: boolean;
  usageStats: boolean | null;
}
interface State {
  settings: S;
  tricks: SavedTrick[];
  version: string;
  update?: string | null;
  userData: string;
}

const SUGGESTION_NAMES: Record<string, string> = {
  heic: "iPhone photos (HEIC)",
  "big-video": "Large videos",
  "big-image": "Large images",
  webp: "WEBP images",
  pdfs: "Several PDFs at once",
};
const isMac = navigator.userAgent.includes("Mac");

function Toggle({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="toggle">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>
        {label}
        {hint && <small className="muted"> · {hint}</small>}
      </span>
    </label>
  );
}

function Seg<T extends string | number>({ value, options, onChange, label }: { value: T; options: { v: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="segmented" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button key={String(o.v)} role="radio" aria-checked={value === o.v} className={value === o.v ? "on" : ""} onClick={() => onChange(o.v)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Settings() {
  const [st, setSt] = useState<State | null>(null);
  const [name, setName] = useState("");
  const [msg, setMsg] = useState("");

  const load = useCallback(async () => {
    const next: State = await api.getSettings();
    setSt(next);
    setName(next.settings.petName);
  }, []);
  useEffect(() => {
    load();
    const off = api.on("settings:changed", load);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !(e.target instanceof HTMLInputElement) && window.close();
    window.addEventListener("keydown", onKey);
    return () => {
      off();
      window.removeEventListener("keydown", onKey);
    };
  }, [load]);

  if (!st) return <main className="page">Loading…</main>;
  const s = st.settings;
  const update = async (patch: Partial<S>) => {
    await api.updateSettings(patch);
    load();
  };
  const flash = (t: string) => {
    setMsg(t);
    setTimeout(() => setMsg(""), 2500);
  };
  const hours = Array.from({ length: 24 }, (_, h) => h);

  return (
    <main className="page">
      <h1><Icon name="gear" size={36} /> Settings</h1>
      {msg && <div className="toast" role="status">{msg}</div>}

      <section>
        <h2><Icon name="paw" size={24} /> Pet</h2>
        <label className="field">
          <span>Name</span>
          <input value={name} maxLength={30} onChange={(e) => setName(e.target.value)} onBlur={() => update({ petName: name })} onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()} />
        </label>
        <div className="field">
          <span>Look</span>
          <div className="row">
            <button onClick={() => api.openCustomize()}><Icon name="palette" size={18} /> Edit character…</button>
          </div>
        </div>
        <div className="field">
          <span>Personality</span>
          <Seg label="Personality" value={s.personality} onChange={(v) => update({ personality: v })} options={[{ v: "chill", label: "Chill" }, { v: "hype", label: "Hype" }, { v: "sarcastic", label: "Sarcastic" }]} />
        </div>
        <div className="field">
          <span>Size</span>
          <Seg label="Size" value={s.scale} onChange={(v) => update({ scale: v })} options={[{ v: 0.75, label: "Small" }, { v: 1, label: "Medium" }, { v: 1.25, label: "Large" }, { v: 1.5, label: "Huge" }]} />
        </div>
        <label className="field">
          <span>See-through ({Math.round(s.opacity * 100)}%)</span>
          <input type="range" min={0.3} max={1} step={0.05} value={s.opacity} onChange={(e) => update({ opacity: Number(e.target.value) })} />
        </label>
      </section>

      <section>
        <h2><Icon name="sparkle" size={24} /> Behaviour</h2>
        <Toggle label="Walk around" hint="pauses on battery" checked={s.walking} onChange={(v) => update({ walking: v })} />
        {s.walking && (
          <div className="field">
            <span>Walking speed</span>
            <Seg label="Walking speed" value={s.walkSpeed} onChange={(v) => update({ walkSpeed: v })} options={[{ v: 1, label: "Stroll" }, { v: 2, label: "Normal" }, { v: 4, label: "Zoom" }]} />
          </div>
        )}
        <div className="field">
          <span>Talking</span>
          <Seg label="Talking" value={s.speech} onChange={(v) => update({ speech: v })} options={[{ v: "all", label: "Chatty" }, { v: "less", label: "Only results" }, { v: "off", label: "Only problems" }]} />
        </div>
        <label className="field">
          <span>Fall asleep after {s.sleepAfterMin} min without attention</span>
          <input type="range" min={1} max={30} step={1} value={s.sleepAfterMin} onChange={(e) => update({ sleepAfterMin: Number(e.target.value) })} />
        </label>
        <Toggle label="Comment on what I'm doing" hint="looks at the app or website name only; nothing is saved" checked={s.watchActivity} onChange={(v) => update({ watchActivity: v })} />
        <Toggle label="Quiet hours" hint="no chatter or suggestions" checked={s.quietHours.enabled} onChange={(v) => update({ quietHours: { ...s.quietHours, enabled: v } })} />
        {s.quietHours.enabled && (
          <div className="row">
            from
            <select value={s.quietHours.from} onChange={(e) => update({ quietHours: { ...s.quietHours, from: Number(e.target.value) } })} aria-label="Quiet from">
              {hours.map((h) => <option key={h} value={h}>{String(h).padStart(2, "0")}:00</option>)}
            </select>
            to
            <select value={s.quietHours.to} onChange={(e) => update({ quietHours: { ...s.quietHours, to: Number(e.target.value) } })} aria-label="Quiet until">
              {hours.map((h) => <option key={h} value={h}>{String(h).padStart(2, "0")}:00</option>)}
            </select>
          </div>
        )}
        <Toggle label="Snap to the bottom of the screen" hint="when dropped near it" checked={s.snapToBottom} onChange={(v) => update({ snapToBottom: v })} />
        <Toggle label="Reduce motion" hint="slower animation, no walking" checked={s.reduceMotion} onChange={(v) => update({ reduceMotion: v })} />
        <div className="field">
          <span>Battery saver</span>
          <Seg label="Battery saver" value={s.powerSaver} onChange={(v) => update({ powerSaver: v })} options={[{ v: "auto", label: "When unplugged" }, { v: "on", label: "Always" }, { v: "off", label: "Never" }]} />
          <small className="small muted">Lighter on your laptop: he wanders less, naps more and animates a bit slower.</small>
        </div>
      </section>

      <section>
        <h2><Icon name="wand" size={24} /> Helping out</h2>
        <Toggle label="Watch my Downloads folder" hint="suggests tricks for new files" checked={s.watchDownloads} onChange={(v) => update({ watchDownloads: v })} />
        <Toggle label="Watch my Desktop too" checked={s.watchDesktop} onChange={(v) => update({ watchDesktop: v })} />
        {s.ignoredSuggestions.length > 0 && (
          <div className="field">
            <span>Not suggesting for</span>
            <div className="chips">
              {s.ignoredSuggestions.map((k) => (
                <button key={k} className="chip on" onClick={() => update({ ignoredSuggestions: s.ignoredSuggestions.filter((x) => x !== k) })} title="Click to turn back on">
                  {SUGGESTION_NAMES[k] ?? k} <Icon name="close" size={12} />
                </button>
              ))}
            </div>
          </div>
        )}
        <Toggle label="Notify me when a long job finishes" checked={s.notifyLongTasks} onChange={(v) => update({ notifyLongTasks: v })} />
      </section>

      <section>
        <h2><Icon name="target" size={24} /> Focus</h2>
        <label className="field">
          <span>Focus length: {s.focusMinutes} min</span>
          <input type="range" min={5} max={90} step={5} value={s.focusMinutes} onChange={(e) => update({ focusMinutes: Number(e.target.value) })} />
        </label>
        <label className="field">
          <span>Break / adventure length: {s.breakMinutes} min</span>
          <input type="range" min={1} max={30} step={1} value={s.breakMinutes} onChange={(e) => update({ breakMinutes: Number(e.target.value) })} />
        </label>
        <p className="muted small">Shortcut: {isMac ? "⌘⌥F" : "Ctrl+Alt+F"} starts or stops a session.</p>
      </section>

      <section>
        <h2><Icon name="folder" size={24} /> Allowed folders</h2>
        <p className="muted">Tricks can only move or copy files into these folders.</p>
        <ul className="list">
          {s.allowedFolders.map((f) => (
            <li key={f}>
              <code>{f}</code>
              <button className="secondary small" onClick={async () => (await api.removeFolder(f), load())}>Remove</button>
            </li>
          ))}
        </ul>
        <button onClick={async () => (await api.addFolder(), load())}>Add folder…</button>
      </section>

      <section>
        <h2><Icon name="pencil" size={24} /> Taught tricks</h2>
        {st.tricks.length === 0 && <p className="muted">None yet. Right-click {s.petName} → Teach a Trick.</p>}
        <ul className="list">
          {st.tricks.map((t) => (
            <li key={t.id} className={`trick-row ${t.disabled ? "disabled" : ""}`}>
              <div>
                <strong>{t.name}</strong>
                {t.imported && <div className="warning small"><span>Imported from a file: read every step, then turn it on if it looks right.</span></div>}
                <div className="muted small">
                  {describeTrigger(t.trigger)}: {t.steps.map(describeStep).join(" → ")}
                </div>
                <div className="muted small">
                  Used {t.runs ?? 0}×{t.lastRun ? ` · last ${new Date(t.lastRun).toLocaleDateString()}` : ""}
                </div>
              </div>
              <div className="trick-buttons">
                <button className="secondary small" onClick={() => api.editTrick(t.id)}>Edit</button>
                <button className="secondary small" onClick={async () => (await api.toggleTrick(t.id), load())}>{t.disabled ? "Turn on" : "Turn off"}</button>
                <button className="secondary small" onClick={async () => (await api.duplicateTrick(t.id), load())}>Duplicate</button>
                <button className="secondary small" onClick={async () => (await api.exportTrick(t.id)) && flash("Trick saved to a file. Send it to a friend!")}>Share…</button>
                <button
                  className="secondary small danger"
                  onClick={async () => {
                    if (confirm(`Forget “${t.name}”? (Your files aren't touched.)`)) {
                      await api.deleteTrick(t.id);
                      load();
                    }
                  }}
                >
                  Forget
                </button>
              </div>
            </li>
          ))}
        </ul>
        <button onClick={async () => { const n = await api.importTricks(); if (n) { flash(`Imported ${n} trick${n > 1 ? "s" : ""}.`); load(); } }}>Import trick file…</button>
      </section>

      <section>
        <h2><Icon name="gear" size={24} /> App</h2>
        <Toggle label="Start when I log in" checked={s.launchAtLogin} onChange={(v) => update({ launchAtLogin: v })} />
        <Toggle label={isMac ? "Show in the menu bar" : "Show in the system tray"} checked={s.showTray} onChange={(v) => update({ showTray: v })} />
        {isMac && <Toggle label="Hide the Dock icon" checked={s.hideDockIcon} onChange={(v) => update({ hideDockIcon: v })} />}
        <p className="muted small">
          Shortcuts: {isMac ? "⌘⌥P" : "Ctrl+Alt+P"} show/hide pet · {isMac ? "⌘⌥T" : "Ctrl+Alt+T"} teach a trick · {isMac ? "⌘⌥F" : "Ctrl+Alt+F"} focus · double-click the pet for the shelf · hold {isMac ? "⌥" : "Alt"} while dropping to shelve
        </p>
      </section>

      <section>
        <h2><Icon name="pack" size={24} /> Backup</h2>
        <div className="row">
          <button onClick={async () => (await api.exportBackup()) && flash("Backup saved.")}>Export backup…</button>
          <button className="secondary" onClick={async () => (await api.importBackup()) && (flash("Backup restored."), load())}>Restore backup…</button>
          <button className="secondary" onClick={() => api.openDataFolder()}>Open data folder</button>
          <button className="secondary danger" onClick={async () => (await api.resetSettings()) && (flash("Settings reset."), load())}>Reset settings</button>
        </div>
        <p className="muted small">Version {st.version}{st.update ? ` · ${st.update} is available` : ""}</p>
        <Toggle label="Share anonymous usage stats" hint="how often Kile is opened and which features get used; never names, files or websites" checked={s.usageStats === true} onChange={(v) => update({ usageStats: v })} />
        <p className="muted small"><a href="#" onClick={(e) => { e.preventDefault(); api.open("https://github.com/oslsliams/desktop-pet/blob/main/PRIVACY.md"); }}>Privacy policy</a>: exactly what Kile reads, keeps and sends.</p>
        <Toggle label="Check for updates" hint="once a day, from GitHub" checked={s.checkUpdates} onChange={(v) => update({ checkUpdates: v })} />
        <div className="row">
          {st.update
            ? <button onClick={() => api.updateNow()}>Update to {st.update}</button>
            : <button className="secondary" onClick={async () => { await api.updateCheck(); load(); }}>Check for updates</button>}
        </div>
      </section>
    </main>
  );
}
