import { describe, expect, it } from "vitest";
import {
  CONVERSATIONS, TalkContext, answer, bondLevel, favouriteApp, newBond, pickConversation, recordEvent, recordPresence, rollDay,
  sanitizeBond, usualFirstHour, writeJournal,
} from "../src/shared/bond";

const ctx = (o: Partial<TalkContext> = {}): TalkContext => ({
  hour: 14, bond: 10, windows: 3, runsToday: 0, favApp: null, best: 0, you: "", name: "Buddy", lateToday: false, journalCount: 0, ...o,
});
const seeded = (seed: number) => () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);

describe("conversations", () => {
  it("every conversation has exactly three short replies", () => {
    for (const c of CONVERSATIONS) {
      expect(c.replies).toHaveLength(3);
      for (const r of c.replies) {
        expect(r.label.length).toBeLessThanOrEqual(24);
        expect(r.answer.length).toBeGreaterThan(0);
      }
    }
  });
  it("deeper conversations wait for a closer bond", () => {
    const m = newBond("2026-12-08");
    for (let i = 0; i < 200; i++) {
      const c = pickConversation(ctx({ bond: 0 }), m, Date.now(), seeded(i));
      if (c) expect(c.level).toBe(0);
    }
    const crewOnly = CONVERSATIONS.filter((c) => c.level >= 2).map((c) => c.id);
    let sawCrew = false;
    for (let i = 0; i < 300; i++) {
      const c = pickConversation(ctx({ bond: 200 }), { ...m, seen: CONVERSATIONS.filter((x) => x.once && x.level < 2).map((x) => x.id) }, Date.now(), seeded(i));
      if (c && crewOnly.includes(c.id)) sawCrew = true;
    }
    expect(sawCrew).toBe(true);
  });
  it("situational conversations win when they fit, and one-offs never repeat", () => {
    const m = newBond("2026-12-08");
    m.seen = ["intro", "name"];
    expect(pickConversation(ctx({ hour: 23, bond: 0 }), m, Date.now(), seeded(1))?.id).toBe("late");
    const intro = CONVERSATIONS.find((c) => c.id === "intro")!;
    const fresh = newBond("2026-12-08");
    answer(intro, 0, ctx(), fresh, Date.now());
    for (let i = 0; i < 100; i++) expect(pickConversation(ctx(), fresh, Date.now() + 1e9, seeded(i))?.id).not.toBe("intro");
  });
  it("a conversation doesn't come back before its cooldown", () => {
    const m = newBond("2026-12-08");
    m.seen = CONVERSATIONS.filter((c) => c.once).map((c) => c.id);
    const t = Date.now();
    const line = CONVERSATIONS.find((c) => c.id === "line")!;
    answer(line, 0, ctx(), m, t);
    for (let i = 0; i < 50; i++) expect(pickConversation(ctx(), m, t + 60_000, seeded(i))?.id).not.toBe("line");
  });
  it("replies grow the bond, but only a little per day", () => {
    const m = newBond("2026-12-08");
    const conv = CONVERSATIONS.find((c) => c.id === "morning")!;
    const start = m.bond;
    for (let i = 0; i < 20; i++) answer(conv, 2, ctx(), m, Date.now() + i * 1e9);
    expect(m.bond - start).toBeLessThanOrEqual(2 + 4); // daily bonus + capped reply bonus
    expect(m.bond).toBeGreaterThan(start);
  });
  it("replies do what they say", () => {
    const m = newBond("2026-12-08");
    const line = CONVERSATIONS.find((c) => c.id === "line")!;
    expect(answer(line, 0, ctx(), m, Date.now()).effect).toBe("run");
    expect(answer(line, 1, ctx(), m, Date.now()).effect).toBe("sit");
    const name = CONVERSATIONS.find((c) => c.id === "name")!;
    answer(name, 1, ctx(), m, Date.now());
    expect(m.you).toBe("Boss");
  });
  it("fills in names and numbers", () => {
    const m = newBond("2026-12-08");
    const stats = CONVERSATIONS.find((c) => c.id === "stats")!;
    expect(pickConversation(ctx({ runsToday: 14 }), { ...m, seen: ["intro", "name"] }, Date.now(), () => 0.99, "stats")?.id).toBe("stats");
    expect(stats.opener[0].replace("{runs}", "14")).toContain("14 runs");
  });
});

describe("memory", () => {
  it("keeps records and notices new ones", () => {
    const m = newBond("2026-12-08");
    recordEvent(m, "jump", { dist: 300, from: "Finder", app: "Safari" });
    const moment = recordEvent(m, "jump", { dist: 500, from: "Safari", app: "Notes" });
    expect(m.best.jump).toBe(500);
    expect(moment).toMatch(/500/);
    expect(m.today.longestJumpTo).toBe("Notes");
  });
  it("learns a favourite app, and slowly forgets it", () => {
    const m = newBond("2026-12-08");
    for (let i = 0; i < 8; i++) recordEvent(m, "stick", { app: "Chrome" });
    expect(favouriteApp(m)).toBe("Chrome");
    for (let d = 9; d < 30; d++) rollDay(m, `2026-12-${d}`);
    expect(favouriteApp(m)).toBeNull();
  });
  it("knows when you usually show up, and when you're late", () => {
    const m = newBond("2026-12-01");
    for (let d = 1; d <= 5; d++) {
      rollDay(m, `2026-12-0${d}`);
      recordPresence(m, 9, 1);
    }
    expect(usualFirstHour(m)).toBe(9);
    rollDay(m, "2026-12-06");
    expect(recordPresence(m, 13, 1)).toBe("late");
    rollDay(m, "2026-12-07");
    expect(recordPresence(m, 6, 1)).toBe("early");
  });
  it("closes out a day only if something happened", () => {
    const m = newBond("2026-12-08");
    expect(rollDay(m, "2026-12-09")).toBeNull();
    recordEvent(m, "stick", { app: "Finder" });
    const done = rollDay(m, "2026-12-10");
    expect(done?.runs).toBe(1);
    expect(m.today.runs).toBe(0);
  });
  it("survives a damaged save", () => {
    const m = sanitizeBond({ bond: 9999, journal: "nope", today: { runs: 3 } }, "2026-12-08");
    expect(m.bond).toBe(255);
    expect(m.journal).toEqual([]);
    expect(m.today.runs).toBe(3);
    expect(m.today.apps).toEqual({});
  });
  it("bond levels", () => {
    expect(bondLevel(0)).toBe(0);
    expect(bondLevel(30)).toBe(1);
    expect(bondLevel(100)).toBe(2);
    expect(bondLevel(255)).toBe(3);
  });
});

describe("journal", () => {
  it("writes a short entry from the day's numbers", () => {
    const m = newBond("2026-12-08");
    recordEvent(m, "jump", { dist: 612, from: "Finder", app: "Safari" });
    for (let i = 0; i < 5; i++) recordEvent(m, "stick", { app: "Safari" });
    recordEvent(m, "ledge");
    recordPresence(m, 10, 180);
    m.today.chats = 2;
    const text = writeJournal(m.today, m, "Buddy", seeded(3));
    expect(text).toMatch(/^Tuesday\./);
    expect(text).toMatch(/Ran 5 lines, caught 1 ledge/);
    expect(text).toMatch(/612 px, Finder to Safari/);
    expect(text).toMatch(/about 3 hours, from around 10am/);
    expect(text).toMatch(/talked 2 times/);
    expect(text).toMatch(/– Buddy$/);
    expect(text).not.toMatch(/undefined|NaN/);
  });
  it("a quiet day still gets an entry", () => {
    const m = newBond("2026-12-08");
    recordPresence(m, 20, 45);
    expect(writeJournal(m.today, m, "Buddy", seeded(1))).toMatch(/Rest day|Quiet day/);
  });
});
