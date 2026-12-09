import { describe, expect, it } from "vitest";
import { brainInstructions, calc, pocketReply, shrug, type PocketContext } from "../src/shared/pocket";

const ctx: PocketContext = { name: "Kile", you: "", personality: "chill", bondName: "Buddies", runsToday: 4, bestJump: 512.4, favApp: "Safari", now: new Date(2026, 11, 8, 14, 5) };
const r = () => 0;
const ask = (s: string, c: Partial<PocketContext> = {}) => pocketReply(s, { ...ctx, ...c }, r);

describe("pocket brain", () => {
  it("runs commands, with polite wrappers and his name", () => {
    expect(ask("follow me")?.effect).toBe("follow");
    expect(ask("Hey Kile, can you please follow me?")?.effect).toBe("follow");
    expect(ask("go take a nap")?.effect).toBe("nap");
    expect(ask("do a flip!")?.effect).toBe("run");
    expect(ask("climb")?.effect).toBe("climb");
    expect(ask("open your journal")?.effect).toBe("journal");
  });

  it("leaves real questions for the big brain", () => {
    expect(ask("how do climbers climb everest")).toBeNull();
    expect(ask("can you help me write an essay about dogs")).toBeNull();
    expect(ask("why is the sky blue?")).toBeNull();
    expect(ask("what's the capital of australia")).toBeNull();
    expect(ask("tell me a long story about a dragon who learned to run across computer windows every night")).toBeNull();
  });

  it("knows names", () => {
    const set = ask("call me Liam");
    expect(set?.setYou).toBe("Liam");
    expect(ask("what's my name?", { you: "Liam" })?.text).toContain("Liam");
    expect(ask("what's my name?")?.text).toMatch(/call me/);
    expect(ask("what's your name")?.text).toContain("Kile");
  });

  it("does maths without eval", () => {
    expect(calc("2+3*4")).toBe(14);
    expect(calc("(2+3)*4")).toBe(20);
    expect(calc("2^10")).toBe(1024);
    expect(calc("10/4")).toBe(2.5);
    expect(calc("1,000 x 3")).toBe(3000);
    expect(calc("alert(1)")).toBeNull();
    expect(calc("42")).toBeNull();
    expect(ask("what is 12 x 12?")?.text).toContain("144");
    expect(ask("what's 2 plus 2 times 3")?.text).toContain("8");
    expect(ask("what is 15% of 80")?.text).toContain("12");
    expect(ask("10 divided by 4")?.text).toContain("2.5");
  });

  it("answers time, small talk, stats", () => {
    expect(ask("what time is it")?.text).toMatch(/2:05/);
    expect(ask("hey kile")?.text).toMatch(/^Hey/);
    expect(ask("thanks!")).not.toBeNull();
    expect(ask("best jump")?.text).toContain("512");
    expect(ask("how are you")?.text).toBeTruthy();
    expect(ask("tell me a joke")?.anim).toBe("laugh");
    expect(ask("you're the best")?.anim).toBe("love");
    expect(ask("tell me a joke about cats in space and why they float around")).toBeNull();
  });

  it("helps with skills and ignores keyboard mash", () => {
    expect(ask("how do I teach you a skill?")?.effect).toBe("teach");
    expect(ask("can I make a new trick")?.effect).toBe("teach");
    expect(ask("asdfgh")?.text).toBeTruthy();
    expect(ask("jjjjjj")?.text).toBeTruthy();
  });

  it("sets reminders and timers", () => {
    expect(ask("remind me in 20 minutes to stretch")?.remind).toEqual({ ms: 20 * 60_000, what: "stretch" });
    expect(ask("remind me to drink water in 1 hour")?.remind).toEqual({ ms: 3_600_000, what: "drink water" });
    expect(ask("set a timer for 5 min")?.remind).toEqual({ ms: 5 * 60_000, what: "" });
    expect(ask("10 minute timer")?.remind?.ms).toBe(600_000);
    expect(ask("remind me in half an hour to check my email")?.remind).toEqual({ ms: 1_800_000, what: "check your email" });
    expect(ask("remind me in 3 days to pay rent")).toBeNull(); // too far: falls through
  });

  it("has fallbacks and a persona", () => {
    expect(shrug(ctx, r)).toBeTruthy();
    const p = brainInstructions({ ...ctx, you: "Liam", personality: "sarcastic" });
    expect(p).toContain("Kile");
    expect(p).toContain("Liam");
    expect(p).toMatch(/not sure/);
    expect(p.length).toBeLessThan(1500);
  });
});
