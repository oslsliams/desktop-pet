import { describe, expect, it } from "vitest";
import { findSnacks, foodFor, fullnessNow, favoriteFood, FULL } from "../src/shared/feed";
import { LENGTHS, ZONES, rollExpedition } from "../src/shared/world";
import { ITEMS } from "../src/shared/progress";

const DAY = 86_400_000;
const now = Date.parse("2026-12-07T12:00:00Z");
const f = (name: string, size = 1000, ageDays = 0, dir = "/u/Downloads") => ({ path: `${dir}/${name}`, name, dir, size, mtimeMs: now - ageDays * DAY });

describe("feeding", () => {
  it("each file type becomes a food, and big files are bigger meals", () => {
    expect(foodFor("Screenshot 2026-01-01 at 10.00.png", 1000).id).toBe("cookie");
    expect(foodFor("cat.jpg", 1000).id).toBe("berries");
    expect(foodFor("clip.mov", 1000).id).toBe("pizza");
    expect(foodFor("setup.dmg", 1000).id).toBe("watermelon");
    expect(foodFor("weird.xyz", 1000).id).toBe("onigiri");
    expect(foodFor("big.mov", 2 * 1024 ** 3).fill).toBeGreaterThan(foodFor("small.mov", 1000).fill);
  });
  it("fullness goes down over time but never below zero", () => {
    expect(fullnessNow(FULL, now - 60 * 60_000, now)).toBeLessThan(15);
    expect(fullnessNow(10, now - 10 * 60 * 60_000, now)).toBe(0);
  });
  it("favourite food is stable for a day", () => {
    expect(favoriteFood("2026-12-07")).toEqual(favoriteFood("2026-12-07"));
  });
  it("snack finder spots likely junk and leaves normal files alone", () => {
    const snacks = findSnacks([
      f("Screenshot 2026-11-01 at 09.00.png", 500, 30, "/u/Desktop"),
      f("Screenshot 2026-12-06 at 09.00.png", 500, 1, "/u/Desktop"), // too new
      f("photo.jpg", 2000),
      f("photo (1).jpg", 2000), // duplicate
      f("report (1).pdf", 3000), // no original → keep
      f("Zoom.pkg", 9000, 5),
      f("movie.mp4.crdownload", 100, 2),
      f("empty.txt", 0),
      f("notes.txt", 50),
    ], now);
    expect(snacks.map((s) => s.name).sort()).toEqual(["Screenshot 2026-11-01 at 09.00.png", "Zoom.pkg", "empty.txt", "movie.mp4.crdownload", "photo (1).jpg"].sort());
    expect(snacks.find((s) => s.name === "photo (1).jpg")?.reason).toMatch(/duplicate of photo.jpg/);
  });
});

describe("expeditions", () => {
  const seeded = (seed: number) => () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  it("every zone's items exist", () => {
    for (const z of ZONES) for (const id of z.items) expect(ITEMS.some((i) => i.id === id)).toBe(true);
  });
  it("loot comes from the zone, more for longer trips, with a postcard", () => {
    const short = rollExpedition("woods", "stroll", seeded(1));
    const long = rollExpedition("woods", "overnight", seeded(1));
    expect(short.items.length).toBe(1);
    expect(long.items.length).toBe(LENGTHS.find((l) => l.id === "overnight")!.rolls);
    for (const it of long.items) expect(ZONES.find((z) => z.id === "woods")!.items).toContain(it.id);
    expect(long.story).toMatch(/Whisper Woods/);
  });
});
