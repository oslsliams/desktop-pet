// Kile's memory of you: only what you explicitly asked him to remember ("remember that I like
// lo-fi while I study"). Local, viewable, editable, exportable and deletable (Command Center →
// Memory). Pure functions over a plain list; the main process stores it in its own file.
// Secrets are refused: he won't remember passwords, card numbers or keys.

export type MemoryKind = "preference" | "fact" | "note";
export interface MemoryItem {
  id: string;
  text: string;
  kind: MemoryKind;
  createdAt: string;
  updatedAt: string;
  /** How it was saved: you typed it, or you confirmed a suggestion. */
  source: "you" | "confirmed";
}

export const MEMORY_LIMIT = 300;
export const MEMORY_TEXT_MAX = 280;

/** Things that must never be stored. */
export function looksSecret(text: string): string | null {
  if (/\b(password|passcode|passwd|pin code|pin is|security code|cvv|cvc|seed phrase|recovery phrase|private key|api key|secret key)\b/i.test(text)) return "That sounds like a password or secret. I don't keep those.";
  if (/\b(?:\d[ -]?){13,19}\b/.test(text) && luhnAny(text)) return "That looks like a card number. I don't keep those.";
  if (/\bsk-[\w-]{16,}|\bAKIA[0-9A-Z]{16}\b|\bghp_[\w]{20,}/.test(text)) return "That looks like a key or token. I don't keep those.";
  if (/\b\d{3}-\d{2}-\d{4}\b/.test(text)) return "That looks like an ID number. I don't keep those.";
  return null;
}

function luhnAny(text: string): boolean {
  for (const m of text.matchAll(/(?:\d[ -]?){13,19}/g)) {
    const digits = m[0].replace(/\D/g, "");
    let sum = 0;
    for (let i = 0; i < digits.length; i++) {
      let d = +digits[digits.length - 1 - i];
      if (i % 2) d = d * 2 > 9 ? d * 2 - 9 : d * 2;
      sum += d;
    }
    if (sum % 10 === 0) return true;
  }
  return false;
}

/** Tidy text: one line, no control characters, capped. */
export function cleanMemoryText(text: string): string {
  return String(text ?? "").replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, MEMORY_TEXT_MAX);
}

export type AddResult = { ok: true; items: MemoryItem[]; item: MemoryItem; duplicate?: boolean } | { ok: false; reason: string };

export function addMemory(items: MemoryItem[], raw: string, kind: MemoryKind, id: string, now = new Date(), source: MemoryItem["source"] = "you"): AddResult {
  const text = cleanMemoryText(raw);
  if (text.length < 2) return { ok: false, reason: "That's a bit short to remember." };
  const bad = looksSecret(text);
  if (bad) return { ok: false, reason: bad };
  const same = items.find((m) => m.text.toLowerCase() === text.toLowerCase());
  if (same) return { ok: true, items, item: same, duplicate: true };
  if (items.length >= MEMORY_LIMIT) return { ok: false, reason: `I can hold ${MEMORY_LIMIT} memories. Forget a few in Command Center → Memory first.` };
  const item: MemoryItem = { id, text, kind, createdAt: now.toISOString(), updatedAt: now.toISOString(), source };
  return { ok: true, items: [item, ...items], item };
}

export function editMemory(items: MemoryItem[], id: string, raw: string, now = new Date()): AddResult {
  const text = cleanMemoryText(raw);
  const cur = items.find((m) => m.id === id);
  if (!cur) return { ok: false, reason: "That memory is gone." };
  if (text.length < 2) return { ok: false, reason: "That's a bit short to remember." };
  const bad = looksSecret(text);
  if (bad) return { ok: false, reason: bad };
  const item = { ...cur, text, updatedAt: now.toISOString() };
  return { ok: true, items: items.map((m) => (m.id === id ? item : m)), item };
}

export const removeMemory = (items: MemoryItem[], id: string) => items.filter((m) => m.id !== id);

const STOP = new Set("the a an and or to of in on for at is are am i me my you your it this that with what do does about like".split(" "));
const words = (s: string) => s.toLowerCase().match(/[\p{L}0-9']+/gu)?.filter((w) => w.length > 2 && !STOP.has(w)) ?? [];

/**
 * The few memories worth telling a model for this message: preferences always rank a little
 * higher; others only if they share words with the question. Keeps prompts small.
 */
export function relevantMemories(items: MemoryItem[], message: string, max = 5): MemoryItem[] {
  const q = new Set(words(message));
  return items
    .map((m) => ({ m, score: words(m.text).filter((w) => q.has(w)).length * 2 + (m.kind === "preference" ? 1 : 0) }))
    .filter((x) => x.score >= 2 || (x.m.kind === "preference" && items.length <= 8))
    .sort((a, b) => b.score - a.score)
    .slice(0, max)
    .map((x) => x.m);
}

/** Validate an imported memory file (untrusted). Returns only clean, new items. */
export function importMemories(existing: MemoryItem[], raw: unknown, newId: () => string, now = new Date()): { items: MemoryItem[]; added: number; skipped: number } {
  const list = Array.isArray(raw) ? raw : Array.isArray((raw as { memories?: unknown })?.memories) ? (raw as { memories: unknown[] }).memories : [];
  let items = existing;
  let added = 0, skipped = 0;
  for (const r of list.slice(0, MEMORY_LIMIT)) {
    const text = typeof (r as MemoryItem)?.text === "string" ? (r as MemoryItem).text : "";
    const kind = ["preference", "fact", "note"].includes((r as MemoryItem)?.kind) ? (r as MemoryItem).kind : "note";
    const res = addMemory(items, text, kind, newId(), now, "you");
    if (res.ok && !res.duplicate) (items = res.items), added++;
    else skipped++;
  }
  return { items, added, skipped };
}

export function exportMemories(items: MemoryItem[]) {
  return { app: "Kile", kind: "memories", version: 1, exportedAt: new Date().toISOString(), memories: items };
}
