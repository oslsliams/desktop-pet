// Your own API keys for optional cloud models, encrypted with the OS keychain via Electron's
// safeStorage (Keychain on Mac, DPAPI on Windows). Stored in their own file (secrets.json in the
// app's data folder), never in the settings save, never in backups or exports, never sent to the
// renderer (it only learns whether a key is set), never logged and never put in a prompt.
// If the OS can't encrypt, keys are refused rather than stored in plain text.
// No electron import: the safeStorage object is passed in, so this is tested with a fake.
import fs from "node:fs";
import path from "node:path";

export interface SafeStorageLike {
  isAsyncEncryptionAvailable(): Promise<boolean>;
  encryptStringAsync(plain: string): Promise<Buffer>;
  decryptStringAsync(enc: Buffer): Promise<{ result: string; shouldReEncrypt: boolean }>;
}

export const KEY_IDS = ["anthropic", "openai"] as const;
export type KeyId = (typeof KEY_IDS)[number];
const isKeyId = (k: string): k is KeyId => (KEY_IDS as readonly string[]).includes(k);

/** A key looks plausible: printable, no spaces, sensible length. (We never echo it back.) */
export function plausibleKey(id: KeyId, key: string): boolean {
  if (!/^[\x21-\x7e]{20,300}$/.test(key)) return false;
  if (id === "anthropic") return key.startsWith("sk-ant-");
  if (id === "openai") return key.startsWith("sk-");
  return true;
}

export class SecretStore {
  constructor(private file: string, private safe: SafeStorageLike) {}

  private read(): Record<string, string> {
    try {
      const data = JSON.parse(fs.readFileSync(this.file, "utf8"));
      return data && typeof data === "object" ? data : {};
    } catch {
      return {};
    }
  }

  private write(data: Record<string, string>) {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const tmp = `${this.file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(data), { mode: 0o600 });
    fs.renameSync(tmp, this.file);
  }

  async available(): Promise<boolean> {
    try {
      return await this.safe.isAsyncEncryptionAvailable();
    } catch {
      return false;
    }
  }

  /** Which keys are set. Safe to show anywhere. */
  status(): Record<KeyId, boolean> {
    const d = this.read();
    return Object.fromEntries(KEY_IDS.map((k) => [k, typeof d[k] === "string" && d[k].length > 0])) as Record<KeyId, boolean>;
  }

  async set(id: string, key: string): Promise<{ ok: boolean; reason?: string }> {
    if (!isKeyId(id)) return { ok: false, reason: "Unknown provider." };
    const k = String(key ?? "").trim();
    if (!plausibleKey(id, k)) return { ok: false, reason: "That doesn't look like a valid key." };
    if (!(await this.available())) return { ok: false, reason: "This computer can't encrypt secrets right now, so I won't store the key." };
    const enc = await this.safe.encryptStringAsync(k);
    this.write({ ...this.read(), [id]: enc.toString("base64") });
    return { ok: true };
  }

  /** Main process only: the decrypted key for one request. */
  async get(id: KeyId): Promise<string | null> {
    const b64 = this.read()[id];
    if (!b64) return null;
    try {
      const { result, shouldReEncrypt } = await this.safe.decryptStringAsync(Buffer.from(b64, "base64"));
      if (shouldReEncrypt) await this.set(id, result);
      return result;
    } catch {
      return null;
    }
  }

  remove(id: string): void {
    if (!isKeyId(id)) return;
    const d = this.read();
    delete d[id];
    this.write(d);
  }
}

/** Remove anything that looks like a secret from text that might be logged or shown. */
export function redact(text: string): string {
  return String(text).replace(/\b(sk-ant-[\w-]{6})[\w-]+/g, "$1…").replace(/\b(sk-[\w]{4})[\w-]{12,}/g, "$1…").replace(/(x-api-key|authorization)\s*[:=]\s*\S+/gi, "$1: [hidden]");
}
