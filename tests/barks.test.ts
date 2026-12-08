import { describe, expect, it } from "vitest";
import { BarkContext, RULES, newMemory, pickBark } from "../src/shared/barks";

const base: BarkContext = { personality: "chill", name: "Kile", hour: 14, weekday: 3, month: 6, day: 10 };

describe("situational dialogue", () => {
  it("every rule has lines for every personality (directly or via a fallback)", () => {
    for (const r of RULES) {
      for (const p of ["chill", "hype", "sarcastic"] as const) {
        const lines = Array.isArray(r.lines) ? r.lines : r.lines[p] ?? r.lines.chill ?? Object.values(r.lines)[0];
        expect(lines?.length, `${r.id}/${p}`).toBeGreaterThan(0);
      }
    }
  });
  it("prefers the most specific matching line", () => {
    const late = pickBark("hello", { ...base, hour: 1 }, newMemory())!;
    const lateLines = RULES.find((r) => r.id === "hello-late")!.lines as Record<string, string[]>;
    expect(lateLines.chill).toContain(late);
    // Friday morning on a Monday-free day → friday rule (1 condition) beats generic
    const fri = pickBark("hello", { ...base, weekday: 5, hour: 15 }, newMemory())!;
    expect((RULES.find((r) => r.id === "hello-friday")!.lines as Record<string, string[]>).chill).toContain(fri);
  });
  it("falls back to generic lines when specific ones are used up", () => {
    const mem = newMemory();
    const said = new Set<string>();
    for (let i = 0; i < 8; i++) {
      const l = pickBark("hello", { ...base, hour: 1 }, mem);
      if (l) said.add(l);
    }
    expect(said.size).toBeGreaterThan(2); // late-night lines, then generic hellos
  });
  it("doesn't repeat itself back to back", () => {
    const mem = newMemory();
    const a = pickBark("poke", base, mem);
    const b = pickBark("poke", base, mem);
    const c = pickBark("poke", base, mem);
    expect(new Set([a, b, c]).size).toBe(3);
  });
  it("respects cooldowns", () => {
    const mem = newMemory();
    const t = 1_000_000;
    expect(pickBark("dance", base, mem, t)).not.toBeNull();
    expect(pickBark("dance", base, mem, t + 60_000)).toBeNull(); // 10 min cooldown
    expect(pickBark("dance", base, mem, t + 11 * 60_000)).not.toBeNull();
  });
  it("uses the personality and fills in details", () => {
    const line = pickBark("back", { ...base, personality: "sarcastic", awayMinutes: 200 }, newMemory())!;
    const pool = (RULES.find((r) => r.id === "back-long")!.lines as Record<string, string[]>).sarcastic.map((l) => l.replace("{minutes}", "200"));
    expect(pool).toContain(line);
  });
  it("says nothing for short absences", () => {
    expect(pickBark("back", { ...base, awayMinutes: 3 }, newMemory())).toBeNull();
  });
});
