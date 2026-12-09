// Updates from inside the app, straight from the project's GitHub Releases.
// The only network call the app makes: one anonymous request to GitHub's public
// releases API (nothing about you is sent), then the installer download when you
// say yes. Downloads are checked against GitHub's SHA-256 digest when it's given.
// No electron imports here, so it can be tested in plain Node.
import { createHash } from "node:crypto";
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

export const REPO = "oslsliams/desktop-pet";

export interface Asset { name: string; url: string; size: number; digest?: string }
export interface Update { version: string; page: string; asset: Asset | null }

/** "v1.2.3" → [1,2,3]. Pre-releases ("1.2.3-beta") count as older than the release. */
function parts(v: string): number[] {
  const m = v.trim().replace(/^v/i, "").match(/^(\d+)\.(\d+)\.(\d+)(-.+)?$/);
  if (!m) return [];
  return [Number(m[1]), Number(m[2]), Number(m[3]), m[4] ? 0 : 1];
}
export function isNewer(latest: string, current: string): boolean {
  const a = parts(latest);
  const b = parts(current);
  if (!a.length || !b.length) return false;
  for (let i = 0; i < 4; i++) if (a[i] !== b[i]) return a[i] > b[i];
  return false;
}

/** The right download for this computer: Mac prefers the .zip (installs itself), then the .dmg. */
export function pickAsset(assets: Asset[], platform: NodeJS.Platform, arch: string): Asset | null {
  if (platform === "darwin") {
    const mac = assets.filter((a) => a.name.includes(arch) || !/(x64|arm64)/.test(a.name));
    return mac.find((a) => a.name.endsWith(".zip")) ?? mac.find((a) => a.name.endsWith(".dmg")) ?? null;
  }
  if (platform === "win32") return assets.find((a) => /setup.*\.exe$/i.test(a.name)) ?? assets.find((a) => a.name.endsWith(".exe")) ?? null;
  return null;
}

export async function checkForUpdate(current: string, platform: NodeJS.Platform, arch: string, fetchImpl: typeof fetch = fetch): Promise<Update | null> {
  const res = await fetchImpl(`https://api.github.com/repos/${REPO}/releases/latest`, {
    headers: { Accept: "application/vnd.github+json", "User-Agent": "desktop-pet-updater" },
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`GitHub said ${res.status}`);
  const j = (await res.json()) as { tag_name?: string; html_url?: string; draft?: boolean; prerelease?: boolean; assets?: { name: string; browser_download_url: string; size: number; digest?: string | null }[] };
  if (!j.tag_name || j.draft || j.prerelease || !isNewer(j.tag_name, current)) return null;
  const assets: Asset[] = (j.assets ?? []).map((a) => ({ name: a.name, url: a.browser_download_url, size: a.size, digest: a.digest ?? undefined }));
  return { version: j.tag_name.replace(/^v/i, ""), page: j.html_url ?? `https://github.com/${REPO}/releases/latest`, asset: pickAsset(assets, platform, arch) };
}

/** Download into `dir`, reporting progress 0–1, and verify the SHA-256 digest if GitHub gave one. */
export async function download(asset: Asset, dir: string, onProgress: (p: number) => void, fetchImpl: typeof fetch = fetch): Promise<string> {
  if (!/^https:\/\/(github\.com|objects\.githubusercontent\.com|release-assets\.githubusercontent\.com)\//.test(asset.url)) throw new Error("Unexpected download address");
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, path.basename(asset.name));
  const res = await fetchImpl(asset.url, { headers: { "User-Agent": "desktop-pet-updater" } });
  if (!res.ok || !res.body) throw new Error(`Download failed (${res.status})`);
  const hash = createHash("sha256");
  const out = fs.createWriteStream(file);
  let got = 0;
  const reader = res.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    hash.update(value);
    got += value.length;
    if (!out.write(value)) await new Promise((r) => out.once("drain", r));
    onProgress(asset.size ? Math.min(1, got / asset.size) : 0);
  }
  await new Promise<void>((resolve, reject) => out.end((e?: Error | null) => (e ? reject(e) : resolve())));
  if (asset.size && got !== asset.size) throw new Error("Download was incomplete");
  const want = asset.digest?.startsWith("sha256:") ? asset.digest.slice(7).toLowerCase() : null;
  if (want && hash.digest("hex") !== want) {
    fs.rmSync(file, { force: true }); // our own temp file, not a user file
    throw new Error("Download didn't match GitHub's checksum");
  }
  return file;
}

/**
 * Mac: unpack the new app next to the download, then (once we've quit) swap it in for
 * the running app and reopen it. The old copy goes to the temp folder, not deleted,
 * and is put back if the swap fails.
 */
export async function installMacZip(zip: string, appBundle: string, pid: number): Promise<void> {
  const dir = path.dirname(zip);
  const unpack = path.join(dir, "unpacked");
  fs.rmSync(unpack, { recursive: true, force: true });
  await run("ditto", ["-x", "-k", zip, unpack]);
  const fresh = fs.readdirSync(unpack).find((n) => n.endsWith(".app"));
  if (!fresh) throw new Error("The download didn't contain the app");
  fs.accessSync(path.dirname(appBundle), fs.constants.W_OK); // can we write to /Applications?
  const q = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`;
  const script = [
    `while kill -0 ${pid} 2>/dev/null; do sleep 0.3; done`,
    `OLD=${q(path.join(dir, "previous.app"))}`,
    `rm -rf "$OLD"`,
    `if mv ${q(appBundle)} "$OLD"; then mv ${q(path.join(unpack, fresh))} ${q(appBundle)} || mv "$OLD" ${q(appBundle)}; fi`,
    `xattr -dr com.apple.quarantine ${q(appBundle)} 2>/dev/null`,
    `open ${q(appBundle)}`,
  ].join("\n");
  spawn("/bin/sh", ["-c", script], { detached: true, stdio: "ignore" }).unref();
}

/** Windows: run the installer silently in the same place, and start the app again afterwards. */
export function installWindows(exe: string): void {
  spawn(exe, ["/S", "--updated", "--force-run"], { detached: true, stdio: "ignore", windowsHide: true }).unref();
}

function run(cmd: string, args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { stdio: "ignore" });
    p.on("error", reject);
    p.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`${cmd} failed (${code})`))));
  });
}
