import { describe, expect, it } from "vitest";
import { Usage, ageBucket, dayKey, hostFor, weekKey, type UsageEnv } from "../src/main/usage";

const env: UsageEnv = { appVersion: "0.14.0", osName: "macOS", osVersion: "26.6", locale: "en-US", engineVersion: "45.6.1", isDebug: false };
function harness(allowed = true, key = "A-US-123") {
  const sent: { url: string; init: RequestInit }[] = [];
  let t = new Date(2026, 11, 11, 10).getTime();
  const fake = (async (url: string, init: RequestInit) => (sent.push({ url, init }), new Response("{}"))) as unknown as typeof fetch;
  const u = new Usage(key, env, () => allowed, fake, () => t);
  return { u, sent, body: (i: number) => JSON.parse(String(sent[i].init.body)), advance: (ms: number) => (t += ms) };
}

describe("anonymous usage stats", () => {
  it("maps app keys to servers", () => {
    expect(hostFor("A-US-1")).toBe("https://us.aptabase.com");
    expect(hostFor("A-EU-1")).toBe("https://eu.aptabase.com");
    expect(hostFor("A-SH-1")).toBeNull();
    expect(new Usage("", env, () => true).configured).toBe(false);
  });

  it("sends nothing unless the user said yes", () => {
    const h = harness(false);
    expect(h.u.track("app_open")).toBe(false);
    expect(h.u.heartbeat({ installedAt: 0, lastDay: "", lastWeek: "" })).toEqual({ installedAt: 0, lastDay: "", lastWeek: "" });
    expect(h.sent).toHaveLength(0);
  });

  it("sends Aptabase's event format with only safe props", () => {
    const h = harness();
    h.u.track("trick_run", { kind: "taught", files: 3, note: "x".repeat(200) });
    expect(h.sent[0].url).toBe("https://us.aptabase.com/api/v0/event");
    expect((h.sent[0].init.headers as Record<string, string>)["App-Key"]).toBe("A-US-123");
    const b = h.body(0);
    expect(b).toMatchObject({ eventName: "trick_run", props: { kind: "taught", files: 3 }, systemProps: { osName: "macOS", appVersion: "0.14.0", engineName: "Electron" } });
    expect(b.props.note).toBeUndefined(); // long strings are dropped
    expect(b.sessionId).toMatch(/^\d{18}$/);
    // @ts-expect-error unknown event names are refused
    expect(h.u.track("file_names")).toBe(false);
  });

  it("counts each install once per day and once per week", () => {
    const h = harness();
    let st = { installedAt: h.advance(0) - 10 * 86_400_000, lastDay: "", lastWeek: "" };
    st = h.u.heartbeat(st);
    st = h.u.heartbeat(st); // same day: nothing new
    expect(h.sent.map((s) => JSON.parse(String(s.init.body)).eventName)).toEqual(["active_day", "active_week"]);
    expect(h.body(0).props.installAge).toBe("1-4 weeks");
    h.advance(86_400_000);
    st = h.u.heartbeat(st);
    expect(h.sent).toHaveLength(3); // a new day, same week
  });

  it("rotates the session after an hour idle", () => {
    const h = harness();
    h.u.track("app_open");
    h.advance(30 * 60_000);
    h.u.track("chat");
    h.advance(2 * 3_600_000);
    h.u.track("chat");
    expect(h.body(0).sessionId).toBe(h.body(1).sessionId);
    expect(h.body(2).sessionId).not.toBe(h.body(1).sessionId);
  });

  it("buckets install age and keys days and weeks", () => {
    expect(ageBucket(0, 3_600_000)).toBe("first day");
    expect(ageBucket(0, 100 * 86_400_000)).toBe("3+ months");
    expect(dayKey(new Date(2026, 0, 5).getTime())).toBe("2026-01-05");
    expect(weekKey(new Date(2026, 0, 1).getTime())).toBe("2026-W01");
    expect(weekKey(new Date(2026, 11, 31).getTime())).toBe("2026-W53");
  });
});
