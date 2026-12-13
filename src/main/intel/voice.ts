// Push-to-talk. Press the shortcut (or the mic button in chat): Kile listens until you pause,
// press again, or 15 seconds pass, then your words go into the chat like typed text.
//   Mac:     native/listen-helper, Apple's recognizer in on-device-only mode (never sent anywhere).
//   Windows: a fixed PowerShell script using System.Speech dictation, which runs offline.
//            Written from Microsoft's docs; not yet run on Windows hardware.
// No recording is kept: audio stays in memory inside the OS speech engine. No wake word.
// The helper only runs after you first press push-to-talk, and quits after 3 idle minutes.
// No electron import (the app passes paths and callbacks), so the protocol is unit-tested.
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import fs from "node:fs";

export type VoiceState = "off" | "idle" | "listening" | "unavailable";

export interface VoiceDeps {
  platform: NodeJS.Platform;
  /** Mac helper path (null when missing). */
  helper: string | null;
  onState: (s: VoiceState, detail?: string) => void;
  onPartial: (text: string) => void;
  onFinal: (text: string) => void;
  onError: (message: string) => void;
  /** For tests: replaces child_process.spawn. */
  spawnFn?: typeof spawn;
}

// Fixed script, no user input in it. Recognize() returns after you stop speaking (or 10 s).
export const WINDOWS_DICTATION =
  "Add-Type -AssemblyName System.Speech;" +
  "$r = New-Object System.Speech.Recognition.SpeechRecognitionEngine;" +
  "$r.SetInputToDefaultAudioDevice();" +
  "$r.LoadGrammar((New-Object System.Speech.Recognition.DictationGrammar));" +
  "Write-Output '{\"state\":\"listening\"}';" +
  "$res = $r.Recognize([TimeSpan]::FromSeconds(10));" +
  "$t = if ($res) { $res.Text } else { '' };" +
  "Write-Output (@{ final = $t } | ConvertTo-Json -Compress)";

export class Voice {
  private proc: ChildProcessWithoutNullStreams | null = null;
  private buf = "";
  private st: VoiceState = "idle";
  private reason = "";
  enabled = false;

  constructor(private d: VoiceDeps) {}

  state(): VoiceState {
    if (!this.enabled) return "off";
    return this.st;
  }

  private set(s: VoiceState, detail?: string) {
    this.st = s;
    this.d.onState(this.state(), detail);
  }

  private handle(line: string) {
    let m: { ready?: boolean; available?: boolean; reason?: string; state?: string; partial?: string; final?: string; error?: string; detail?: string };
    try {
      m = JSON.parse(line);
    } catch {
      return;
    }
    if (m.ready) {
      if (!m.available) {
        this.reason = m.reason || "speech recognition isn't available";
        this.set("unavailable", this.reason);
      }
      return;
    }
    if (m.state === "listening") return this.set("listening");
    if (m.state === "idle") return this.set("idle");
    if (typeof m.partial === "string") return this.d.onPartial(m.partial);
    if (typeof m.final === "string") {
      this.set("idle");
      if (m.final.trim()) this.d.onFinal(m.final.trim().slice(0, 2000));
      else this.d.onError("I didn't catch that.");
      return;
    }
    if (m.error) {
      this.set(m.error === "unavailable" ? "unavailable" : "idle", m.detail);
      this.d.onError(m.error === "denied" ? m.detail ?? "I need permission to use the microphone." : m.error === "unavailable" ? `Voice isn't available here${m.detail ? `: ${m.detail}` : ""}.` : m.error === "busy" ? "Already listening." : "My ears glitched. Try again?");
    }
  }

  private attach(proc: ChildProcessWithoutNullStreams) {
    this.proc = proc;
    this.buf = "";
    proc.stdout.setEncoding("utf8");
    proc.stdout.on("data", (chunk: string) => {
      this.buf += chunk;
      let nl: number;
      while ((nl = this.buf.indexOf("\n")) >= 0) {
        const line = this.buf.slice(0, nl).trim();
        this.buf = this.buf.slice(nl + 1);
        if (line) this.handle(line);
      }
    });
    proc.stdin.on("error", () => proc.kill());
    proc.on("error", () => this.d.onError("Couldn't start voice."));
    proc.on("exit", () => {
      if (this.proc === proc) this.proc = null;
      // The mic is certainly closed when the helper is gone.
      if (this.st === "listening") this.set("idle");
    });
  }

  /** Press: start listening; press again while listening: stop. */
  toggle(): void {
    if (!this.enabled) return this.d.onError("Voice is off. Turn it on in Settings → Assistant.");
    if (this.st === "unavailable") return this.d.onError(`Voice isn't available here: ${this.reason}.`);
    if (this.st === "listening") return this.stop();
    this.start();
  }

  private start() {
    const sp = this.d.spawnFn ?? spawn;
    if (this.d.platform === "darwin") {
      if (!this.d.helper || !fs.existsSync(this.d.helper)) {
        this.reason = "the speech helper is missing from this build";
        return this.set("unavailable", this.reason);
      }
      if (!this.proc) this.attach(sp(this.d.helper, [String(process.pid)], { stdio: ["pipe", "pipe", "ignore"] }) as unknown as ChildProcessWithoutNullStreams);
      this.proc!.stdin.write(JSON.stringify({ cmd: "start" }) + "\n");
      return;
    }
    if (this.d.platform === "win32") {
      // One recognition per press: the process ends when you stop speaking.
      if (this.proc) return;
      this.attach(sp("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", WINDOWS_DICTATION], { stdio: ["pipe", "pipe", "ignore"], windowsHide: true }) as unknown as ChildProcessWithoutNullStreams);
      return;
    }
    this.reason = "not supported on this system";
    this.set("unavailable", this.reason);
  }

  stop(): void {
    if (!this.proc) return;
    if (this.d.platform === "darwin") this.proc.stdin.write(JSON.stringify({ cmd: "stop" }) + "\n");
    else this.proc.kill(); // Windows: Recognize() can't be stopped early; ending the process closes the mic
  }

  /** Voice switched off or the app is quitting: close the mic and the helper now. */
  shutdown(): void {
    if (this.proc) {
      try {
        this.proc.stdin.write(JSON.stringify({ cmd: "cancel" }) + "\n");
      } catch {
        /* already gone */
      }
      this.proc.kill();
      this.proc = null;
    }
    if (this.st === "listening") this.set("idle");
  }
}
