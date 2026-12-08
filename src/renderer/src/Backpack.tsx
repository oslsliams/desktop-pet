import { useCallback, useEffect, useState } from "react";
import { api } from "./api";
import { ACHIEVEMENTS, HATS, ITEMS, RARITY_COLORS } from "../../shared/progress";
import { Icon } from "./Icon";

/** A hand-drawn icon for each achievement. */
const ACH_ICON: Record<string, string> = {
  "first-trick": "wand", "files-100": "folder", "files-1000": "folder", "saved-100mb": "compress", "saved-1gb": "compress", "tidy-1": "sparkle",
  "teach-1": "pencil", "teach-5": "pencil", "focus-60": "target", "focus-600": "target", "adventure-1": "map", "collect-10": "pack", "collect-all": "trophy",
  "streak-7": "flame", "streak-30": "heart", "pets-50": "paw", "eat-50": "bowl",
  "explore-10": "map",
};

interface Data {
  progress: {
    xp: number;
    streak: { count: number; best: number; freezes: number };
    collection: Record<string, number>;
    newItems: string[];
    achievements: string[];
    stats: { files: number; tricks: number; bytesSaved: number; focusMinutes: number; adventures: number; tidied: number; taught: number; pets: number };
  };
  level: { level: number; into: number; needed: number; pct: number };
  hat: string | null;
  petName: string;
  focus: { mode: string; endsAt: number };
}

const fmtBytes = (b: number) => (b > 1024 ** 3 ? `${(b / 1024 ** 3).toFixed(2)} GB` : `${(b / 1024 ** 2).toFixed(1)} MB`);

export function Backpack() {
  const [d, setD] = useState<Data | null>(null);
  const [hats, setHats] = useState<Record<string, string | null>>({});
  const [newOnes, setNewOnes] = useState<string[]>([]);

  const load = useCallback(async () => setD(await api.getProgress()), []);
  useEffect(() => {
    api.getProgress().then((x: Data) => {
      setD(x);
      setNewOnes(x.progress.newItems);
    });
    api.hatImages().then(setHats);
    const offs = [api.on("progress:changed", load), api.on("settings:changed", load)];
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && window.close();
    window.addEventListener("keydown", onKey);
    return () => {
      offs.forEach((o) => o());
      window.removeEventListener("keydown", onKey);
    };
  }, [load]);

  if (!d) return <main className="page">Loading…</main>;
  const { progress: p, level } = d;
  const found = ITEMS.filter((i) => p.collection[i.id]);

  return (
    <main className="page">
      <h1><Icon name="pack" size={36} /> {d.petName}'s Backpack</h1>

      <section className="level-card">
        <div className="level-row">
          <div className="level-badge">Lv {level.level}</div>
          <div className="xpbar" role="progressbar" aria-valuenow={level.into} aria-valuemax={level.needed} aria-label="Experience">
            <div style={{ width: `${Math.round(level.pct * 100)}%` }} />
          </div>
          <span className="muted small">{level.into}/{level.needed} XP</span>
        </div>
        <div className="streak-row">
          <span className="streak"><Icon name="flame" size={24} /> {p.streak.count} day streak</span>
          <span className="muted small">Best {p.streak.best} · {p.streak.freezes || "no"} streak freeze{p.streak.freezes === 1 ? "" : "s"}</span>
        </div>
        <p className="muted small">Earn XP by running tricks, tidying, focusing and petting. Every 7-day streak earns a freeze that saves your streak if you miss a day.</p>
      </section>

      <section>
        <h2><Icon name="target" size={24} /> Focus</h2>
        {d.focus.mode === "idle" ? (
          <div className="row">
            {[15, 25, 50].map((m) => (
              <button key={m} onClick={() => api.startFocus(m).then(load)}>{m} min</button>
            ))}
          </div>
        ) : (
          <div className="row">
            <span><Icon name={d.focus.mode === "focus" ? "target" : "map"} size={20} /> {d.focus.mode === "focus" ? "Focusing…" : "Out on an adventure…"}</span>
            {d.focus.mode === "focus" && <button className="secondary" onClick={() => api.stopFocus().then(load)}>Stop</button>}
          </div>
        )}
        <p className="muted small">When a session ends, {d.petName} goes on an adventure during your break and brings back something. Longer sessions find rarer things.</p>
      </section>

      <section>
        <h2><Icon name="hat" size={24} /> Hats</h2>
        <div className="hat-grid">
          <button className={`hat-tile ${d.hat === null ? "selected" : ""}`} onClick={() => api.updateSettings({ hat: null }).then(load)}>
            <span className="hat-none"><Icon name="close" size={22} /></span>
            <span>None</span>
          </button>
          {HATS.map((h) => {
            const unlocked = level.level >= h.level;
            return (
              <button
                key={h.id}
                className={`hat-tile ${d.hat === h.id ? "selected" : ""} ${unlocked ? "" : "locked"}`}
                disabled={!unlocked}
                onClick={() => api.updateSettings({ hat: h.id }).then(load)}
                title={unlocked ? h.name : `Unlocks at level ${h.level}`}
              >
                {hats[h.id] ? <img src={hats[h.id]!} alt="" /> : <span className="hat-none"><Icon name="hat" size={30} /></span>}
                <span>{unlocked ? h.name : <><Icon name="lock" size={14} /> Lv {h.level}</>}</span>
              </button>
            );
          })}
        </div>
      </section>

      <section>
        <h2><Icon name="star" size={24} /> Collection <span className="muted small">{found.length}/{ITEMS.length}</span></h2>
        <div className="item-grid">
          {ITEMS.map((it) => {
            const n = p.collection[it.id] ?? 0;
            return (
              <div key={it.id} className={`item ${n ? "" : "unknown"}`} style={{ borderColor: n ? RARITY_COLORS[it.rarity] : undefined }} title={n ? `${it.name} · ${it.rarity}` : "Not found yet"}>
                {n ? <Icon name={it.id} size={36} /> : <span className="display" style={{ fontSize: 26, height: 36 }}>?</span>}
                <span className="item-name">{n ? it.name : "???"}</span>
                {n > 1 && <span className="item-count">×{n}</span>}
                {newOnes.includes(it.id) && <span className="item-new">NEW</span>}
              </div>
            );
          })}
        </div>
      </section>

      <section>
        <h2><Icon name="trophy" size={24} /> Achievements <span className="muted small">{p.achievements.length}/{ACHIEVEMENTS.length}</span></h2>
        <ul className="ach-list">
          {ACHIEVEMENTS.map((a) => {
            const got = p.achievements.includes(a.id);
            return (
              <li key={a.id} className={got ? "" : "locked"}>
                <Icon name={got ? ACH_ICON[a.id] ?? "star" : "lock"} size={34} />
                <div>
                  <strong>{a.name}</strong>
                  <div className="muted small">{a.desc}</div>
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      <section>
        <h2><Icon name="sparkle" size={24} /> Stats</h2>
        <div className="stats">
          <div><strong>{p.stats.files.toLocaleString()}</strong><span>files handled</span></div>
          <div><strong>{p.stats.tricks.toLocaleString()}</strong><span>tricks run</span></div>
          <div><strong>{fmtBytes(p.stats.bytesSaved)}</strong><span>space saved</span></div>
          <div><strong>{Math.round(p.stats.focusMinutes / 6) / 10} h</strong><span>focused</span></div>
          <div><strong>{p.stats.adventures}</strong><span>adventures</span></div>
          <div><strong>{p.stats.taught}</strong><span>tricks taught</span></div>
        </div>
      </section>
    </main>
  );
}
