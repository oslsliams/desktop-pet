import { describe, expect, it } from "vitest";
import { classifyApp, classifyTab, describeActivity, isBrowserApp, newTrack, track } from "../src/shared/activity";
import { newMemory, pickBark, type BarkContext } from "../src/shared/barks";
import { pocketReply } from "../src/shared/pocket";

const base: BarkContext = { personality: "chill", name: "Kile", hour: 15, weekday: 3, month: 6, day: 10 };

describe("what you're doing", () => {
  it("recognises common sites by URL", () => {
    expect(classifyTab({ url: "https://www.youtube.com/watch?v=x", title: "Minecraft speedrun - YouTube" })).toMatchObject({ kind: "video", site: "YouTube", tags: ["gaming"] });
    expect(classifyTab({ url: "https://www.youtube.com/shorts/abc" }).tags).toContain("shorts");
    expect(classifyTab({ url: "https://github.com/a/b/pull/12", title: "Fix bug by x · Pull Request #12" })).toMatchObject({ kind: "coding", tags: ["pr"] });
    expect(classifyTab({ url: "https://docs.google.com/document/d/1" }).kind).toBe("docs");
    expect(classifyTab({ url: "https://quizlet.com/123" }).kind).toBe("learning");
    expect(classifyTab({ url: "https://www.amazon.co.uk/gp/cart/view.html", title: "Amazon.co.uk Shopping Basket" }).tags).toContain("cart");
    expect(classifyTab({ url: "https://www.google.com/search?q=x", title: "x - Google Search" }).kind).toBe("search");
    expect(classifyTab({ url: "https://meet.google.com/abc" }).kind).toBe("meeting");
    expect(classifyTab({ url: "https://example.org/" }).kind).toBe("browsing");
    expect(classifyTab({ url: "chrome://settings" }).kind).toBe("browsing");
  });

  it("never comments on private, money, health or login pages", () => {
    expect(classifyTab({ url: "https://youtube.com/", incognito: true }).kind).toBe("private");
    expect(classifyTab({ url: "https://www.chase.com/" }).kind).toBe("private");
    expect(classifyTab({ url: "https://www.paypal.com/myaccount" }).kind).toBe("private");
    expect(classifyTab({ url: "https://mychart.example.org/" }).kind).toBe("private");
    expect(classifyTab({ url: "https://accounts.google.com/signin" }).kind).toBe("private");
    expect(classifyTab({ url: "https://example.com/", title: "Sign in to your account" }).kind).toBe("private");
    expect(classifyTab({ title: "New Tab - InPrivate" }).kind).toBe("private");
  });

  it("works from window titles alone (Windows)", () => {
    expect(classifyTab({ title: "lofi hip hop radio - YouTube - Google Chrome" })).toMatchObject({ kind: "video", site: "YouTube", tags: ["music"] });
    expect(classifyTab({ title: "Inbox (1204) - me - Gmail" })).toMatchObject({ kind: "mail", tags: ["inbox-full"] });
    expect(classifyApp("Code")?.kind).toBe("coding");
    expect(classifyApp("WINWORD")?.kind).toBe("docs");
    expect(classifyApp("Finder")).toBeNull();
    expect(isBrowserApp("Google Chrome") && isBrowserApp("msedge") && !isBrowserApp("Finder")).toBe(true);
  });

  it("keeps only the category and the clock", () => {
    const t = newTrack();
    const yt = classifyTab({ url: "https://youtube.com/watch" });
    expect(track(t, yt, 0)).toBe(0);
    expect(track(t, yt, 20 * 60_000)).toBe(0); // a 20-minute gap restarts the clock
    expect(track(t, yt, 25 * 60_000)).toBe(5);
    expect(JSON.stringify(t)).not.toMatch(/youtube\.com|watch/);
    expect(describeActivity(yt, 12)).toBe("watching videos on YouTube for about 12 minutes");
    expect(describeActivity({ kind: "private", tags: [] })).toBe("");
  });

  it("picks a fitting line, most specific first", () => {
    const mem = newMemory();
    const line = pickBark("activity", { ...base, activity: "video", site: "YouTube", tags: ["tutorial"] }, mem, Date.now(), () => 0);
    expect(["Learning something? Smart.", "Tutorial time. Take notes!", "Ooh, a how-to. I'll watch too."]).toContain(line);
    expect(pickBark("activity-long", { ...base, activity: "social", onMinutes: 10 }, newMemory())).toBeNull();
    expect(pickBark("activity-long", { ...base, activity: "social", onMinutes: 35 }, newMemory())).toBeTruthy();
    expect(pickBark("activity", { ...base }, newMemory())).toBeNull(); // nothing known: nothing said
  });

  it("chat can say what you're up to", () => {
    const ctx = { name: "Kile", you: "", personality: "chill" as const, bondName: "Buddies", runsToday: 0, bestJump: 0, favApp: "", now: new Date() };
    expect(pocketReply("what am I doing?", { ...ctx, doing: "coding" }, () => 0)?.text).toBe("Looks like you're coding.");
    expect(pocketReply("what am i doing", ctx, () => 0)?.text).toMatch(/Not sure/);
  });
});
