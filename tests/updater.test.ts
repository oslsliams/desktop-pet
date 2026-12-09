import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { checkForUpdate, download, isNewer, pickAsset } from "../src/main/updater";

const assets = [
  { name: "Desktop-Pet-0.13.0-arm64.dmg", url: "https://github.com/x/d.dmg", size: 1 },
  { name: "Desktop-Pet-0.13.0-arm64.zip", url: "https://github.com/x/d.zip", size: 1 },
  { name: "Desktop-Pet-Setup-0.13.0.exe", url: "https://github.com/x/s.exe", size: 1 },
];
const fakeFetch = (body: unknown, ok = true) => (async () => ({ ok, status: ok ? 200 : 500, json: async () => body })) as unknown as typeof fetch;

describe("updates", () => {
  it("compares versions", () => {
    expect(isNewer("v0.13.0", "0.12.0")).toBe(true);
    expect(isNewer("v0.12.0", "0.12.0")).toBe(false);
    expect(isNewer("v0.10.0", "0.12.0")).toBe(false);
    expect(isNewer("v1.0.0", "0.99.9")).toBe(true);
    expect(isNewer("v0.13.0-beta", "0.13.0")).toBe(false);
    expect(isNewer("garbage", "0.1.0")).toBe(false);
  });
  it("picks the right download", () => {
    expect(pickAsset(assets, "darwin", "arm64")?.name).toMatch(/\.zip$/);
    expect(pickAsset(assets.slice(0, 1), "darwin", "arm64")?.name).toMatch(/\.dmg$/);
    expect(pickAsset(assets, "win32", "x64")?.name).toMatch(/Setup.*\.exe$/);
    expect(pickAsset(assets, "linux", "x64")).toBeNull();
  });
  it("reads GitHub's latest release", async () => {
    const rel = { tag_name: "v0.13.0", html_url: "https://github.com/r", assets: assets.map((a) => ({ name: a.name, browser_download_url: a.url, size: 1 })) };
    expect(await checkForUpdate("0.12.0", "win32", "x64", fakeFetch(rel))).toMatchObject({ version: "0.13.0", asset: { name: "Desktop-Pet-Setup-0.13.0.exe" } });
    expect(await checkForUpdate("0.13.0", "win32", "x64", fakeFetch(rel))).toBeNull();
    expect(await checkForUpdate("0.1.0", "win32", "x64", fakeFetch({ ...rel, prerelease: true }))).toBeNull();
    await expect(checkForUpdate("0.1.0", "win32", "x64", fakeFetch({}, false))).rejects.toThrow();
  });
  it("checks the download against GitHub's digest", async () => {
    const data = new TextEncoder().encode("hello installer");
    const sha = createHash("sha256").update(data).digest("hex");
    const f = (async () => new Response(data)) as unknown as typeof fetch;
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "upd-"));
    const ok = await download({ name: "a.exe", url: "https://github.com/a.exe", size: data.length, digest: `sha256:${sha}` }, dir, () => {}, f);
    expect(fs.readFileSync(ok, "utf8")).toBe("hello installer");
    await expect(download({ name: "b.exe", url: "https://github.com/b.exe", size: data.length, digest: "sha256:" + "0".repeat(64) }, dir, () => {}, f)).rejects.toThrow(/checksum/);
    expect(fs.existsSync(path.join(dir, "b.exe"))).toBe(false);
    await expect(download({ name: "c.exe", url: "https://evil.example/c.exe", size: 1 }, dir, () => {}, f)).rejects.toThrow(/address/);
  });
});
