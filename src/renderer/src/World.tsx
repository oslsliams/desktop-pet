// The World window: send your runner on trips, see what's in their tummy
// and sniff out snacks (likely-junk files).
import { useCallback, useEffect, useState } from "react";
import { api } from "./api";
import { ITEMS } from "../../shared/progress";
import { FOODS } from "../../shared/feed";
import type { Zone, TripLength } from "../../shared/world";
import { zoneArtSvg } from "../../shared/icons";
import { Icon } from "./Icon";
import { dayKey } from "../../shared/progress";

type Tab = "explore" | "journal" | "tummy" | "snacks";
const TABS: { id: Tab; label: string; icon: string }[] = [
  { id: "explore", label: "Explore", icon: "map" },
  { id: "journal", label: "Journal", icon: "pencil" },
  { id: "tummy", label: "Tummy", icon: "bowl" },
  { id: "snacks", label: "Snacks", icon: "sniff" },
];

interface Data {
  name: string;
  world: {
    expedition: { zone: string; length: string; startAt: number; endAt: number } | null;
    postcards: { at: number; zone: string; story: string; items: string[] }[];
  };
  tummy: { entries: { id: string; name: string; original: string; size: number; food: string; eatenAt: number }[]; fullness: number; mood: string; digestDays: number; favorite: { emoji: string; name: string } };
  level: number;
  zones: Zone[];
  lengths: TripLength[];
  collection: Record<string, number>;
}
interface Snack { path: string; name: string; dir: string; size: number; reason: string; food: { id: string; emoji: string; name: string } }

const fmtLeft = (ms: number) => {
  const s = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  return h ? `${h}h ${m}m` : m ? `${m}m ${String(sec).padStart(2, "0")}s` : `${sec}s`;
};
const fmtSize = (b: number) => (b > 1024 ** 3 ? `${(b / 1024 ** 3).toFixed(1)} GB` : b > 1024 ** 2 ? `${(b / 1024 ** 2).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
const fmtLen = (m: number) => (m >= 60 ? `${m / 60} h` : `${m} min`);
const RARITY_COLOR: Record<string, string> = { common: "#8a8f98", uncommon: "#2f9e44", rare: "#1c7ed6", legendary: "#e8a800" };

export function World() {
  const initial = (location.hash.split(":")[1] as Tab) || "explore";
  const [tab, setTab] = useState<Tab>(TABS.some((t) => t.id === initial) ? initial : "explore");
  const [d, setD] = useState<Data | null>(null);
  const [now, setNow] = useState(Date.now());
  const [msg, setMsg] = useState("");
  const [snacks, setSnacks] = useState<Snack[] | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [scanning, setScanning] = useState(false);

  const load = useCallback(async () => setD(await api.worldGet()), []);
  useEffect(() => {
    load();
    const off = [api.on("world:changed", load), api.on("progress:changed", load)];
    const tick = setInterval(() => setNow(Date.now()), 1000);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !(e.target instanceof HTMLInputElement) && window.close();
    window.addEventListener("keydown", onKey);
    return () => {
      off.forEach((o) => o());
      clearInterval(tick);
      window.removeEventListener("keydown", onKey);
    };
  }, [load]);
  // Switching tabs via the hash (e.g. from a bubble button) while open.
  useEffect(() => {
    const onHash = () => {
      const t = location.hash.split(":")[1] as Tab;
      if (TABS.some((x) => x.id === t)) setTab(t);
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  const flash = (t: string) => {
    setMsg(t);
    setTimeout(() => setMsg(""), 3000);
  };

  if (!d) return <main className="page">Loading…</main>;
  const ex = d.world.expedition;

  const scan = async () => {
    setScanning(true);
    const list: Snack[] = await api.snacksScan();
    setSnacks(list);
    setPicked(new Set(list.map((s) => s.path)));
    setScanning(false);
  };

  return (
    <main className="page world">
      <h1><Icon name="map" size={36} /> {d.name}'s World</h1>
      {msg && <div className="toast" role="status">{msg}</div>}
      <div className="segmented tabs" role="tablist">
        {TABS.map((t) => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} className={tab === t.id ? "on" : ""} onClick={() => setTab(t.id)}>
            <Icon name={t.icon} size={20} /> {t.label}
          </button>
        ))}
      </div>

      {tab === "explore" && (
        <>
          {ex && (
            <section className="trip-now">
              <h2><Icon name="map" size={24} /> Exploring {d.zones.find((z) => z.id === ex.zone)?.name}</h2>
              <div className="xpbar"><div style={{ width: `${Math.min(100, ((now - ex.startAt) / (ex.endAt - ex.startAt)) * 100)}%` }} /></div>
              <div className="row">
                <span>Back in {fmtLeft(ex.endAt - now)}</span>
                <button className="secondary" onClick={() => api.worldRecall()}>Call back early (less loot)</button>
              </div>
            </section>
          )}
          <div className="zones">
            {d.zones.map((z) => {
              const locked = d.level < z.level;
              return (
                <section key={z.id} className={`zone ${locked ? "locked" : ""}`} style={{ background: `linear-gradient(135deg, ${z.colors[0]}, ${z.colors[1]})` }}>
                  <span className="zone-art" dangerouslySetInnerHTML={{ __html: zoneArtSvg(z.id) }} />
                  <div className="zone-head">
                    <span className="lvl-tag">{locked ? `Unlocks at Lv ${z.level}` : `Lv ${z.level}`}</span>
                    <h2>{z.name}</h2>
                    <p>{locked ? "Keep playing to unlock this place." : z.blurb}</p>
                  </div>
                  {!locked && (
                    <>
                      <div className="loot-preview" title="Things you can find here">
                        {ITEMS.filter((i) => z.items.includes(i.id)).map((i) => (
                          <span key={i.id} className={d.collection[i.id] ? "" : "unseen"} title={d.collection[i.id] ? i.name : "Not found yet"}>{d.collection[i.id] ? <Icon name={i.id} size={22} /> : "?"}</span>
                        ))}
                      </div>
                      <div className="trip-buttons">
                        {d.lengths.map((l) => (
                          <button
                            key={l.id}
                            disabled={!!ex}
                            onClick={async () => {
                              const r = await api.worldSend(z.id, l.id);
                              if (!r.ok) flash(r.reason);
                            }}
                            title={`${l.rolls} find${l.rolls > 1 ? "s" : ""} · ${l.xp} XP`}
                          >
                            {l.label}
                            <small>{fmtLen(l.minutes)} · {l.rolls} find{l.rolls > 1 ? "s" : ""}</small>
                          </button>
                        ))}
                      </div>
                    </>
                  )}
                </section>
              );
            })}
          </div>
          {d.world.postcards.length > 0 && (
            <section>
              <h2><Icon name="pencil" size={24} /> Postcards</h2>
              <ul className="postcards">
                {d.world.postcards.slice(0, 8).map((p) => (
                  <li key={p.at}>
                    <span className="muted small">{new Date(p.at).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}</span>
                    <p>{p.story}</p>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}

      {tab === "journal" && <Journal name={d.name} />}

      {tab === "tummy" && (
        <section>
          <h2><Icon name="bowl" size={24} /> Tummy</h2>
          <div className="row">
            <div className="xpbar tummy-bar"><div style={{ width: `${d.tummy.fullness}%` }} /></div>
            <span>{d.tummy.mood} · {Math.round(d.tummy.fullness)}%</span>
          </div>
          <p className="muted small">Today's favourite: {d.tummy.favorite.name} (bonus XP). {d.name} gets peckish again about an hour after a big meal.</p>
          <p className="muted small">
            Eaten files aren't deleted. They wait here, and you can spit any of them back out. After
            <select value={d.tummy.digestDays} onChange={(e) => api.tummyDigestDays(Number(e.target.value))} aria-label="Days before digesting">
              {[3, 7, 14, 30, 60].map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
            days they move to your system Trash (still recoverable there).
          </p>
          {d.tummy.entries.length === 0 ? (
            <p className="muted">Nothing in here! Drop files on {d.name} and pick “Feed”.</p>
          ) : (
            <ul className="list">
              {d.tummy.entries.map((e) => (
                <li key={e.id}>
                  <span className="food"><Icon name={FOODS[e.food]?.id ?? "onigiri"} size={24} /></span>
                  <div className="grow">
                    <strong>{e.name}</strong>
                    <div className="muted small">{fmtSize(e.size)} · eaten {new Date(e.eatenAt).toLocaleDateString()} · from {e.original.replace(/\/[^/]+$/, "")}</div>
                  </div>
                  <button className="secondary small" onClick={async () => (await api.tummySpit(e.id)) ? flash(`Spat out ${e.name}. It's back where it was.`) : flash("Couldn't put that one back.")}>Spit out</button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {tab === "snacks" && (
        <section>
          <h2><Icon name="sniff" size={24} /> Sniff out snacks</h2>
          <p className="muted">{d.name} sniffs your Desktop and Downloads for things you probably don't need: old screenshots, duplicate downloads, used installers, half-finished downloads and empty files. You choose what gets eaten.</p>
          <button onClick={scan} disabled={scanning}><Icon name="sniff" size={18} /> {scanning ? "Sniffing…" : snacks ? "Sniff again" : "Start sniffing"}</button>
          {snacks && snacks.length === 0 && <p>Nothing snack-like found. Very tidy!</p>}
          {snacks && snacks.length > 0 && (
            <>
              <div className="row">
                <span>{snacks.length} snacks · {fmtSize(snacks.filter((s) => picked.has(s.path)).reduce((n, s) => n + s.size, 0))} selected</span>
                <button className="link" onClick={() => setPicked(new Set(snacks.map((s) => s.path)))}>All</button>
                <button className="link" onClick={() => setPicked(new Set())}>None</button>
              </div>
              <ul className="list snack-list">
                {snacks.map((s) => (
                  <li key={s.path}>
                    <label className="toggle grow">
                      <input
                        type="checkbox"
                        checked={picked.has(s.path)}
                        onChange={(e) => {
                          const next = new Set(picked);
                          if (e.target.checked) next.add(s.path);
                          else next.delete(s.path);
                          setPicked(next);
                        }}
                      />
                      <span>
                        <span className="food"><Icon name={s.food.id} size={24} /></span> <strong>{s.name}</strong>
                        <span className="muted small"> · {fmtSize(s.size)} · {s.reason}</span>
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
              <button
                disabled={!picked.size}
                onClick={() => {
                  api.feed([...picked]);
                  setSnacks(snacks.filter((s) => !picked.has(s.path)));
                  setPicked(new Set());
                  flash("Nom nom! Check his tummy if you change your mind.");
                }}
              >
                <Icon name="bowl" size={18} /> Feed {picked.size} to {d.name}
              </button>
            </>
          )}
        </section>
      )}
    </main>
  );
}

interface JournalData {
  entries: { day: string; text: string }[];
  moments: { day: string; text: string }[];
  bond: { level: number; name: string; next: string | null };
  today: { runs: number; jumps: number; ledges: number; flips: number; longestJump: number; chats: number; minutes: number };
  best: { jump: number; day: string };
  totals: { runs: number; ledges: number; flips: number; days: number };
  you: string;
}

/** Bond, today's numbers, things they remember, and the daily journal. */
function Journal({ name }: { name: string }) {
  const [j, setJ] = useState<JournalData | null>(null);
  const [you, setYou] = useState("");
  useEffect(() => {
    api.journalGet().then((x: JournalData) => (setJ(x), setYou(x.you)));
  }, []);
  if (!j) return <section>Loading…</section>;
  const t = j.today;
  return (
    <section className="journal">
      <div className="bond-card">
        <div>
          <span className="muted small">You and {name}</span>
          <h2>{j.bond.name}</h2>
          <div className="bond-dots" aria-label={`Bond level ${j.bond.level + 1} of 4`}>
            {[0, 1, 2, 3].map((i) => <span key={i} className={i <= j.bond.level ? "on" : ""} />)}
          </div>
          <p className="muted small">{j.bond.next ? `Talk now and then to become ${j.bond.next}.` : "As close as it gets."}</p>
        </div>
        <label className="field you-field">
          <span>What should {name} call you?</span>
          <input value={you} maxLength={30} placeholder="you" onChange={(e) => setYou(e.target.value)} onBlur={() => api.setYou(you)} onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()} />
        </label>
      </div>

      <h2>Today so far</h2>
      <div className="stat-row">
        <div><strong>{t.runs}</strong><span>runs</span></div>
        <div><strong>{t.ledges}</strong><span>ledge catches</span></div>
        <div><strong>{t.flips}</strong><span>flips</span></div>
        <div><strong>{t.longestJump}</strong><span>longest jump (px)</span></div>
        <div><strong>{j.best.jump}</strong><span>best ever (px)</span></div>
      </div>

      {j.moments.length > 0 && (
        <>
          <h2>Things {name} remembers</h2>
          <ul className="moments">
            {j.moments.slice(0, 8).map((m, i) => <li key={i}><span className="muted small">{m.day}</span> {m.text}</li>)}
          </ul>
        </>
      )}

      <h2>Journal</h2>
      {j.entries.length === 0 ? (
        <p className="muted">Nothing yet. {name} writes a short entry about each day, starting tomorrow.</p>
      ) : (
        <div className="entries">
          {j.entries.map((e) => (
            <article key={e.day} className="entry">
              <span className="muted small">{e.day}</span>
              <p>{e.text}</p>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
