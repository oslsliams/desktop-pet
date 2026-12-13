// Chat with the pet (Kile 2.0). Three tiers answer: desktop commands and the pocket brain
// instantly on this computer, then only the model you picked in Settings → Assistant. Each
// answer says where it came from. Anything that changes files or data shows a card you have to
// say yes to; the card's text is written by the app, not by a model.
// Drop files on this window (or use the paperclip) and say what to do with them.
import { useEffect, useRef, useState, type DragEvent } from "react";
import { api } from "./api";

interface Confirm { token: string; summary: string; risk: string; state: "open" | "yes" | "no" | "expired"; expiresAt: number }
interface Msg { id: string; from: "you" | "pet"; text: string; pending?: boolean; brain?: string; error?: boolean; attachments?: string[]; confirm?: Confirm; warning?: string }
interface State { log: Msg[]; busy: boolean; brain: string; appleStatus?: string; voice?: string; awareness?: number; name?: string }

const SUGGESTIONS = ["What can you do?", "How much battery do I have?", "Open Calculator", "Remind me at 5pm to stretch"];
/** Where an answer came from, in plain words. */
const SOURCE: Record<string, string> = {
  command: "command · this computer",
  pocket: "pocket brain · this computer",
  shrug: "pocket brain",
  apple: "Apple on-device model",
  ollama: "Ollama · this computer",
  lmstudio: "LM Studio · this computer",
  anthropic: "Anthropic · cloud, your key",
  openai: "OpenAI · cloud, your key",
};
const BADGE: Record<string, string> = {
  none: "Commands + pocket brain",
  apple: "Apple on-device",
  ollama: "Ollama · local",
  lmstudio: "LM Studio · local",
  anthropic: "Anthropic · cloud",
  openai: "OpenAI · cloud",
};
const base = (p: string) => p.split(/[\\/]/).pop() ?? p;

export function Chat({ embedded = false }: { embedded?: boolean } = {}) {
  const [st, setSt] = useState<State>({ log: [], busy: false, brain: "apple" });
  const [name, setName] = useState("");
  const [draft, setDraft] = useState("");
  const [files, setFiles] = useState<string[]>([]);
  const [dragging, setDragging] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    api.chatInit().then((s: State) => {
      setSt(s);
      setName(s.name ?? "");
    });
    const off = api.on("chat:update", (s: State) => setSt((old) => ({ ...old, ...s })));
    inputRef.current?.focus();
    return () => off();
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (st.busy) api.chatStop();
      else if (!embedded) window.close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [st.busy, embedded]);

  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [st.log]);

  const send = (text = draft) => {
    const t = text.trim();
    if ((!t && !files.length) || st.busy) return;
    api.chatAsk({ text: t, files });
    setDraft("");
    setFiles([]);
    inputRef.current?.focus();
  };

  const addFiles = (paths: string[]) => setFiles((f) => [...new Set([...f, ...paths.filter(Boolean)])].slice(0, 20));
  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    addFiles([...e.dataTransfer.files].map((f) => api.pathForFile(f)));
  };

  const listening = st.voice === "listening";
  const open = st.log.some((m) => m.confirm?.state === "open");
  const local = ["none", "apple", "ollama", "lmstudio"].includes(st.brain);

  return (
    <div
      className={`chat ${dragging ? "dragging" : ""}`}
      onDragOver={(e) => (e.preventDefault(), setDragging(true))}
      onDragLeave={() => setDragging(false)}
      onDrop={onDrop}
    >
      <header className="chat-head">
        <div>
          <strong>{name || "Your pet"}</strong>
          <span className={`chat-brain ${local ? "" : "cloud"}`} title="Who answers bigger questions. Change it in Command Center → Settings.">
            {BADGE[st.brain] ?? st.brain}
          </span>
        </div>
        <div className="chat-tools">
          {st.busy && (
            <button className="chat-clear" onClick={() => api.chatStop()} title="Stop the answer (Esc)">
              Stop
            </button>
          )}
          {st.log.length > 0 && !st.busy && (
            <button className="chat-clear" onClick={() => api.chatClear()} title="Start a new chat">
              New chat
            </button>
          )}
          {!embedded && (
            <button className="chat-clear" onClick={() => api.openCenter()} title="Command Center: reminders, memory, workflows, settings">
              Center
            </button>
          )}
        </div>
      </header>

      <div className="chat-list" ref={listRef} role="log" aria-live="polite">
        {st.log.length === 0 && (
          <div className="chat-empty">
            <p>Ask me anything, tell me what to do, or drop files here.</p>
            <div className="chat-sugs">
              {SUGGESTIONS.map((s) => (
                <button key={s} onClick={() => send(s)}>
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}
        {st.log.map((m) => (
          <div key={m.id} className={`chat-msg ${m.from} ${m.error ? "error" : ""} ${m.confirm ? "confirm" : ""}`}>
            {m.attachments && <div className="chat-files">{m.attachments.map((a) => <span key={a}>📎 {a}</span>)}</div>}
            {m.pending && !m.text ? <span className="chat-dots" aria-label="Thinking"><i /><i /><i /></span> : m.text}
            {m.warning && <div className="chat-warn">⚠︎ {m.warning}</div>}
            {m.confirm && (
              <div className="chat-confirm">
                {m.confirm.state === "open" ? (
                  <>
                    <button className="yes" onClick={() => api.chatDecide({ token: m.confirm!.token, yes: true })} autoFocus>
                      Yes, do it
                    </button>
                    <button onClick={() => api.chatDecide({ token: m.confirm!.token, yes: false })}>No</button>
                  </>
                ) : (
                  <small className="muted">{m.confirm.state === "yes" ? "You said yes." : m.confirm.state === "no" ? "You said no." : "Expired."}</small>
                )}
              </div>
            )}
            {m.from === "pet" && m.brain && !m.pending && <small className="chat-src">{SOURCE[m.brain] ?? m.brain}</small>}
          </div>
        ))}
      </div>

      {files.length > 0 && (
        <div className="chat-attach">
          {files.map((f) => (
            <span key={f}>
              📎 {base(f)}
              <button aria-label={`Remove ${base(f)}`} onClick={() => setFiles((x) => x.filter((y) => y !== f))}>×</button>
            </span>
          ))}
        </div>
      )}

      <form
        className="chat-input"
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
      >
        <button type="button" className="chat-icon" aria-label="Attach files" title="Attach files" onClick={async () => addFiles(await api.chatPickFiles())}>
          📎
        </button>
        <textarea
          ref={inputRef}
          rows={1}
          value={draft}
          maxLength={2000}
          aria-label={`Message ${name || "your pet"}`}
          placeholder={listening ? "Listening…" : st.busy ? "Thinking… (Esc to stop)" : open ? "Answer the question above first, or type something new" : `Message ${name || "your pet"}…`}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              send();
            }
          }}
        />
        {st.voice && st.voice !== "off" && (
          <button
            type="button"
            className={`chat-icon mic ${listening ? "on" : ""}`}
            aria-pressed={listening}
            aria-label={listening ? "Stop listening" : "Push to talk"}
            title={listening ? "Listening: click to stop" : "Push to talk"}
            onClick={() => api.voiceToggle()}
          >
            {listening ? "●" : "🎙"}
          </button>
        )}
        <button type="submit" disabled={st.busy || (!draft.trim() && !files.length)} aria-label="Send">
          ↑
        </button>
      </form>
      <p className="chat-note">
        {local ? "Answers come from this computer." : "Bigger questions go to the cloud provider you chose, with your key."} Commands that change things always ask first.
      </p>
    </div>
  );
}
