// Regressions for the bugs our QA tester found (0.12).
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { pocketReply, type PocketContext } from "../src/shared/pocket";
import { parseSentence } from "../src/shared/parse";
import { isMeetingApp } from "../src/shared/barks";
import { watchScreenshots } from "../src/main/screenshots";

const ctx: PocketContext = { name: "Kile", you: "", personality: "chill", bondName: "Buddies", runsToday: 0, bestJump: 0, favApp: "", now: new Date(2026, 11, 8, 14) };
const ask = (s: string) => pocketReply(s, ctx, () => 0);

describe("QA fixes", () => {
  it("doesn't treat dates or phone numbers as sums", () => {
    expect(ask("2024-01-05")).toBeNull();
    expect(ask("555-1234")).toBeNull();
    expect(ask("what is 10-4")?.text).toContain("6");
    expect(ask("2^999")?.text).toMatch(/e\+300/);
  });
  it("names: real names only, any alphabet", () => {
    expect(ask("call me later")?.setYou).toBeUndefined();
    expect(ask("call me Zoë")?.setYou).toBe("Zoë");
    expect(ask("call me mary-jane")?.setYou).toBe("Mary-Jane");
  });
  it("reminders: out-of-range gets an answer, and durations read right", () => {
    expect(ask("remind me in 99999 hours to x")?.text).toMatch(/24 hours/);
    expect(ask("remind me in 0 seconds to x")?.text).toMatch(/24 hours/);
    expect(ask("set a timer for 90 seconds")?.text).toMatch(/90 s/);
  });
  it("meeting apps match their real names", () => {
    for (const a of ["zoom.us", "Zoom Workplace", "Microsoft Teams (work or school)", "Teams", "FaceTime", "Webex"]) expect(isMeetingApp(a), a).toBe(true);
    expect(isMeetingApp("Safari")).toBe(false);
  });
  it("reader: 'compressed to 1 MB' and placeholder renames", () => {
    const r = parseSentence("screenshots I take should be compressed to 1 MB");
    expect(r.trick.trigger.type).toBe("screenshot");
    expect(r.trick.steps).toEqual([{ action: "compress", targetMB: 1 }]);
    expect(parseSentence("rename it to {date}-{n}").trick.steps).toEqual([{ action: "rename", pattern: "{date}-{n}" }]);
  });
  it("watcher ignores empty files", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "shots-"));
    const seen: string[] = [];
    const stop = watchScreenshots(dir, (f) => seen.push(path.basename(f)));
    fs.writeFileSync(path.join(dir, "Screenshot empty.png"), "");
    await new Promise((r) => setTimeout(r, 2800));
    stop();
    expect(seen).toEqual([]);
  });
});
