// Character Creator: start from a blank base and dress it up. Pick a style to
// filter parts (Streetwear, Y2K, Kawaii, Goth …) or roll a random look in it.
// The preview is the same SVG the app renders into the pet's sprite sheet.
import { useEffect, useMemo, useState } from "react";
import { api } from "./api";
import { Icon } from "./Icon";
import {
  ANIMS, AnimName, AvatarConfig, BASE_AVATAR, CLOTH_COLORS, EYE_COLORS, HAIR_COLORS, NATURAL_HAT, OPTIONS, PART_COUNT, SKIN_TONES, STYLES,
  Style, avatarFrameSvg, randomAvatar, sanitizeAvatar,
} from "../../shared/avatar";

type Slot = keyof typeof OPTIONS;
type Tab = "hair" | "face" | "makeup" | "top" | "bottom" | "head" | "acc" | "fun";
const TABS: { id: Tab; label: string; emoji: string }[] = [
  { id: "hair", label: "Hair", emoji: "palette" },
  { id: "face", label: "Face", emoji: "eye" },
  { id: "makeup", label: "Makeup & marks", emoji: "heart" },
  { id: "top", label: "Tops", emoji: "shirt" },
  { id: "bottom", label: "Bottoms & shoes", emoji: "paw" },
  { id: "head", label: "Headwear", emoji: "hat" },
  { id: "acc", label: "Accessories", emoji: "gem" },
  { id: "fun", label: "Held, buddy & aura", emoji: "sparkle" },
];

// Which slots live on which tab, with a friendly heading.
type Section = { slot?: Slot; label: string; color?: keyof AvatarConfig; colors?: string[]; toggle?: keyof AvatarConfig };
const LAYOUT: Record<Tab, Section[]> = {
  hair: [
    { label: "Skin tone", color: "skin", colors: SKIN_TONES },
    { slot: "hairStyle", label: "Hairstyle" },
    { label: "Hair colour", color: "hairColor", colors: HAIR_COLORS },
    { slot: "hairDye", label: "Dye job" },
    { label: "Dye colour", color: "hairColor2", colors: HAIR_COLORS },
    { label: "Ahoge (that one strand that sticks up)", toggle: "ahoge" },
  ],
  face: [
    { slot: "eyeStyle", label: "Eyes" },
    { label: "Eye colour", color: "eyeColor", colors: EYE_COLORS },
    { label: "Two different eye colours", toggle: "heterochromia" },
    { label: "Second eye colour", color: "eyeColor2", colors: EYE_COLORS },
    { slot: "brows", label: "Eyebrows" },
    { slot: "mouth", label: "Mouth" },
  ],
  makeup: [
    { label: "Winged eyeliner", toggle: "eyeliner" },
    { slot: "blushStyle", label: "Blush" },
    { slot: "faceMark", label: "Stickers & marks" },
  ],
  top: [
    { slot: "top", label: "Top" },
    { label: "Top colour", color: "topColor", colors: CLOTH_COLORS },
    { slot: "pattern", label: "Print" },
  ],
  bottom: [
    { slot: "bottoms", label: "Bottoms" },
    { label: "Bottoms colour", color: "bottomColor", colors: CLOTH_COLORS },
    { slot: "shoes", label: "Shoes" },
    { label: "Shoe colour", color: "shoeColor", colors: CLOTH_COLORS },
  ],
  head: [
    { slot: "head", label: "On the head" },
    { label: "Hat colour", color: "hatColor", colors: CLOTH_COLORS },
    { slot: "headExtra", label: "Clips, goggles & masks" },
    { label: "Accent colour (shared: clips, scarf, bags, wings, bows, held items)", color: "accentColor", colors: CLOTH_COLORS },
  ],
  acc: [
    { label: "Accent colour (shared: clips, scarf, bags, wings, bows, held items)", color: "accentColor", colors: CLOTH_COLORS },
    { slot: "face", label: "Eyewear & face masks" },
    { slot: "earrings", label: "Earrings" },
    { slot: "neck", label: "Neck" },
    { slot: "back", label: "Back, wings & tails" },
  ],
  fun: [
    { label: "Accent colour (shared: clips, scarf, bags, wings, bows, held items)", color: "accentColor", colors: CLOTH_COLORS },
    { slot: "held", label: "Holding" },
    { slot: "buddy", label: "Floating buddy" },
    { slot: "aura", label: "Aura" },
  ],
};

function Swatches({ label, colors, value, onPick }: { label: string; colors: string[]; value: string; onPick: (c: string) => void }) {
  return (
    <div className="field">
      <span>{label}</span>
      <div className="swatches" role="radiogroup" aria-label={label}>
        {colors.map((c) => (
          <button key={c} role="radio" aria-checked={c === value} aria-label={c} className={`swatch ${c === value ? "on" : ""}`} style={{ background: c }} onClick={() => onPick(c)} />
        ))}
        <label className="swatch custom" title="Pick any colour">
          <input type="color" value={value} onChange={(e) => onPick(e.target.value)} aria-label={`${label}: custom colour`} />+
        </label>
      </div>
    </div>
  );
}

/** The animations worth previewing, with friendly names (the rest are runner internals). */
const PREVIEW_ANIMS: [AnimName, string][] = [
  ["idle", "Idle"], ["walk", "Walk"], ["run", "Run"], ["wave", "Wave"], ["happy", "Happy"], ["dance", "Dance"], ["laugh", "Laugh"], ["love", "Love"],
  ["think", "Think"], ["talk", "Talk"], ["stretch", "Stretch"], ["sneeze", "Sneeze"], ["dizzy", "Dizzy"], ["snap", "Photo"], ["sleep", "Sleep"], ["climb", "Climb"],
];

/** The animated preview. It owns its own frame timer so the rest of the screen doesn't redraw 8×/second. */
function Preview({ cfg }: { cfg: AvatarConfig }) {
  const [anim, setAnim] = useState<AnimName>("idle");
  const [frame, setFrame] = useState(0);
  useEffect(() => {
    setFrame(0);
    const info = ANIMS[anim];
    const id = window.setInterval(() => setFrame((f) => (f + 1) % info.frames), 1000 / info.fps);
    return () => window.clearInterval(id);
  }, [anim]);
  const svg = useMemo(() => avatarFrameSvg(cfg, anim, frame % ANIMS[anim].frames), [cfg, anim, frame]);
  return (
    <>
      <div className="stage" dangerouslySetInnerHTML={{ __html: svg }} />
      <div className="chips center">
        {PREVIEW_ANIMS.map(([a, label]) => (
          <button key={a} className={`chip ${a === anim ? "on" : ""}`} onClick={() => setAnim(a)}>{label}</button>
        ))}
      </div>
    </>
  );
}

export function Customize() {
  const [cfg, setCfg] = useState<AvatarConfig>(BASE_AVATAR);
  const [tab, setTab] = useState<Tab>("hair");
  const [style, setStyle] = useState<Style | null>(null);
  const [query, setQuery] = useState("");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [history, setHistory] = useState<AvatarConfig[]>([]);
  const [future, setFuture] = useState<AvatarConfig[]>([]);

  // Load the saved character once.
  useEffect(() => {
    api.getAvatar().then((a: AvatarConfig) => setCfg(sanitizeAvatar(a)));
  }, []);

  const commit = (next: AvatarConfig) => {
    setHistory((h) => [...h.slice(-50), cfg]);
    setFuture([]);
    setCfg(next);
    setSaved(false);
  };
  const set = <K extends keyof AvatarConfig>(k: K, v: AvatarConfig[K]) =>
    // Picking a hat with a natural colour (bear, frog, crown…) starts it in that colour; recolour it after.
    commit({ ...cfg, [k]: v, ...(k === "head" && NATURAL_HAT[v as string] ? { hatColor: NATURAL_HAT[v as string] } : {}) });

  // ---- wardrobe (saved looks), outfit-only re-roll and shareable look codes
  const [looks, setLooks] = useState<{ id: string; name: string; config: AvatarConfig }[]>([]);
  const [lookName, setLookName] = useState("");
  const [code, setCode] = useState("");
  const [codeMsg, setCodeMsg] = useState("");
  useEffect(() => void api.looksList().then(setLooks), []);
  const rerollOutfit = () => {
    const r = randomAvatar(style ?? undefined);
    // Keep who they are (skin, hair, face, name); change what they wear.
    const keep: (keyof AvatarConfig)[] = ["name", "skin", "hairStyle", "hairColor", "hairDye", "hairColor2", "ahoge", "brows", "eyeStyle", "eyeColor", "heterochromia", "eyeColor2", "eyeliner", "mouth", "blushStyle", "faceMark"];
    commit({ ...r, ...Object.fromEntries(keep.map((k) => [k, cfg[k]])) } as AvatarConfig);
  };
  const copyCode = async () => {
    const text = "PET1:" + btoa(unescape(encodeURIComponent(JSON.stringify(cfg))));
    await navigator.clipboard.writeText(text);
    setCodeMsg("Look code copied. Paste it to a friend.");
  };
  const applyCode = () => {
    try {
      const raw = JSON.parse(decodeURIComponent(escape(atob(code.trim().replace(/^PET1:/, "")))));
      commit(sanitizeAvatar(raw)); // only known parts and plain colours get through
      setCode("");
      setCodeMsg("Look loaded. Press “Use this character” to wear it.");
    } catch {
      setCodeMsg("That doesn't look like a look code.");
    }
  };
  const undo = () => {
    if (!history.length) return;
    setFuture((f) => [cfg, ...f]);
    setCfg(history[history.length - 1]);
    setHistory((h) => h.slice(0, -1));
  };
  const redo = () => {
    if (!future.length) return;
    setHistory((h) => [...h, cfg]);
    setCfg(future[0]);
    setFuture((f) => f.slice(1));
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLInputElement;
      if (e.key === "Escape" && !typing) window.close();
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const q = query.trim().toLowerCase();

  // Searching looks across every tab.
  const sections: Section[] = q ? Object.values(LAYOUT).flat().filter((s) => s.slot) : LAYOUT[tab];

  const optionsFor = (slot: Slot) => {
    const all = OPTIONS[slot] as readonly { id: string; label: string; tags?: readonly string[] }[];
    // A slot with nothing tagged for this style shows everything instead of an empty row.
    const styled = style && all.some((o) => o.tags?.includes(style)) ? style : null;
    return all.filter((o) => (!styled || o.id === "none" || o.id === cfg[slot] || o.tags?.includes(styled)) && (!q || o.label.toLowerCase().includes(q)));
  };

  return (
    <main className="creator">
      <div className="creator-preview">
        <Preview cfg={cfg} />
        <label className="field">
          <span>Name</span>
          <input value={cfg.name} maxLength={30} onChange={(e) => set("name", e.target.value)} />
        </label>
        <div className="row">
          <button
            disabled={saving}
            onClick={async () => {
              setSaving(true);
              try {
                const r = await api.saveAvatar(sanitizeAvatar(cfg));
                if (r?.ok) setSaved(true);
                else alert(r?.reason ?? "Couldn't save that character.");
              } catch (e) {
                alert(`Couldn't save that character: ${(e as Error).message}`);
              } finally {
                setSaving(false);
              }
            }}
          >
            {saving ? "Dressing up…" : saved ? <><Icon name="check" size={18} /> Saved</> : "Use this character"}
          </button>
          <button className="secondary" disabled={!history.length} onClick={undo} title="Undo (⌘Z / Ctrl+Z)" aria-label="Undo"><Icon name="undo" size={18} /></button>
          <button className="secondary" disabled={!future.length} onClick={redo} title="Redo (⇧⌘Z / Ctrl+Shift+Z)" aria-label="Redo"><span style={{ display: "inline-flex", transform: "scaleX(-1)" }}><Icon name="undo" size={18} /></span></button>
        </div>
        <div className="row">
          <button className="secondary" onClick={() => commit(randomAvatar(style ?? undefined))} title="Random look in the chosen style">
            <Icon name="dice" size={18} /> Roll {style ? `a ${STYLES.find((s) => s.id === style)!.label}` : "a random"} look
          </button>
          <button className="secondary" onClick={() => commit({ ...BASE_AVATAR, name: cfg.name })} title="Back to the plain base">Start over</button>
        </div>
        <div className="row">
          <button className="secondary" onClick={rerollOutfit} title="New clothes and accessories, same face and hair">
            <Icon name="dice" size={18} /> Re-roll outfit only
          </button>
        </div>
        <p className="muted small">{PART_COUNT}+ parts to mix. Tip: pick a style, roll until you like it, then tweak.</p>

        <div className="field wardrobe">
          <span>Wardrobe <small className="muted">switch from the right-click menu → Outfits</small></span>
          <div className="looks">
            {looks.map((l) => (
              <div key={l.id} className="look">
                <button className="look-thumb" title={`Load “${l.name}” into the editor`} onClick={() => commit(sanitizeAvatar(l.config))} dangerouslySetInnerHTML={{ __html: avatarFrameSvg(sanitizeAvatar(l.config), "idle", 0) }} />
                <span className="small">{l.name}</span>
                <button className="look-x" aria-label={`Delete ${l.name}`} onClick={async () => setLooks(await api.looksDelete(l.id))}>×</button>
              </div>
            ))}
          </div>
          <div className="row">
            <input value={lookName} maxLength={30} placeholder="Name this look (e.g. Cozy Sunday)" onChange={(e) => setLookName(e.target.value)} aria-label="Look name" />
            <button className="secondary" disabled={looks.length >= 12} onClick={async () => (setLooks(await api.looksSave(sanitizeAvatar(cfg), lookName)), setLookName(""))}>
              Save look
            </button>
          </div>
        </div>

        <div className="field">
          <span>Share a look</span>
          <div className="row">
            <button className="secondary" onClick={copyCode}>Copy look code</button>
            <input value={code} placeholder="Paste a look code…" onChange={(e) => setCode(e.target.value)} aria-label="Look code" />
            <button className="secondary" disabled={!code.trim()} onClick={applyCode}>Load</button>
          </div>
          {codeMsg && <p className="muted small">{codeMsg}</p>}
        </div>
      </div>

      <div className="creator-options">
        <h1><Icon name="palette" size={36} /> Character Creator</h1>

        <div className="field style-bar">
          <span>Style</span>
          <div className="chips">
            <button className={`chip ${style === null ? "on" : ""}`} onClick={() => setStyle(null)}>All</button>
            {STYLES.map((s) => (
              <button key={s.id} className={`chip ${style === s.id ? "on" : ""}`} onClick={() => setStyle(style === s.id ? null : s.id)}>
                {s.label}
              </button>
            ))}
          </div>
        </div>

        <input className="search" type="search" placeholder="Search parts: “wings”, “boba”, “bow”…" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search parts" />

        {!q && (
          <div className="segmented tabs" role="tablist">
            {TABS.map((t) => (
              <button key={t.id} role="tab" aria-selected={tab === t.id} className={tab === t.id ? "on" : ""} onClick={() => setTab(t.id)}>
                <Icon name={t.emoji} size={18} /> {t.label}
              </button>
            ))}
          </div>
        )}

        {sections.map((sec, k) => {
          if (sec.color) return <Swatches key={k} label={sec.label} colors={sec.colors!} value={cfg[sec.color] as string} onPick={(c) => set(sec.color!, c as never)} />;
          if (sec.toggle)
            return (
              <label key={k} className="toggle field">
                <input type="checkbox" checked={cfg[sec.toggle] as boolean} onChange={(e) => set(sec.toggle!, e.target.checked as never)} />
                <span>{sec.label}</span>
              </label>
            );
          const slot = sec.slot!;
          const opts = optionsFor(slot);
          if (q && !opts.length) return null;
          return (
            <div key={k} className="field">
              <span>
                {sec.label} <small className="muted">{opts.length}</small>
              </span>
              <div className="part-grid">
                {opts.map((opt) => {
                  const preview = { ...cfg, [slot]: opt.id } as AvatarConfig;
                  return (
                    <button key={opt.id} className={`part ${cfg[slot] === opt.id ? "on" : ""}`} onClick={() => set(slot, opt.id as never)} aria-pressed={cfg[slot] === opt.id} title={opt.tags?.length ? opt.tags.join(", ") : undefined}>
                      <span className="part-thumb" dangerouslySetInnerHTML={{ __html: avatarFrameSvg(preview, "idle", 0) }} />
                      <span>{opt.label}</span>
                    </button>
                  );
                })}
                {!opts.length && <span className="muted small">Nothing in this style here. Pick “All”.</span>}
              </div>
            </div>
          );
        })}
        {q && sections.every((s) => !optionsFor(s.slot!).length) && <p className="muted">No parts match “{query}”.</p>}
      </div>
    </main>
  );
}
