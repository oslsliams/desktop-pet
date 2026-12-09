// Chat with the pet. Commands and quick questions are answered instantly on the spot;
// real questions go to Apple's on-device model (Mac, Apple Intelligence on). Nothing leaves
// the computer. The window only exists while it's open.
import { useEffect, useRef, useState } from "react";
import { api } from "./api";

interface Msg { id: string; from: "you" | "pet"; text: string; pending?: boolean; brain?: "pocket" | "big" | "shrug"; error?: boolean }
interface State { log: Msg[]; busy: boolean; brain: "unknown" | "available" | "unavailable"; name?: string }

const SUGGESTIONS = ["What can you do?", "Do a flip", "Why is the sky blue?", "Give me a fun fact"];

export function Chat() {
  const [st, setSt] = useState<State>({ log: [], busy: false, brain: "unknown" });
  const [name, setName] = useState("");
  const [draft, setDraft] = useState("");
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    api.chatInit().then((s: State) => {
      setSt(s);
      setName(s.name ?? "");
    });
    const off = api.on("chat:update", (s: State) => setSt((old) => ({ ...old, ...s })));
    inputRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && window.close();
    window.addEventListener("keydown", onKey);
    return () => (off(), window.removeEventListener("keydown", onKey));
  }, []);

  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [st.log]);

  const send = (text = draft) => {
    const t = text.trim();
    if (!t || st.busy) return;
    api.chatAsk(t);
    setDraft("");
    inputRef.current?.focus();
  };

  return (
    <div className="chat">
      <header className="chat-head">
        <div>
          <strong>{name || "Your pet"}</strong>
          <span className={`chat-brain ${st.brain}`}>
            {st.brain === "unavailable" ? "Pocket brain" : "Big brain · on-device"}
          </span>
        </div>
        {st.log.length > 0 && (
          <button className="chat-clear" onClick={() => api.chatClear()} title="Start a new chat">
            New chat
          </button>
        )}
      </header>

      <div className="chat-list" ref={listRef}>
        {st.log.length === 0 && (
          <div className="chat-empty">
            <p>Ask me anything, or tell me what to do.</p>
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
          <div key={m.id} className={`chat-msg ${m.from} ${m.error ? "error" : ""}`}>
            {m.pending && !m.text ? <span className="chat-dots"><i /><i /><i /></span> : m.text}
          </div>
        ))}
      </div>

      <form
        className="chat-input"
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
      >
        <textarea
          ref={inputRef}
          rows={1}
          value={draft}
          maxLength={2000}
          placeholder={st.busy ? "Thinking…" : `Message ${name || "your pet"}…`}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              send();
            }
          }}
        />
        <button type="submit" disabled={st.busy || !draft.trim()} aria-label="Send">
          ↑
        </button>
      </form>
      <p className="chat-note">
        {st.brain === "unavailable"
          ? "Turn on Apple Intelligence (Mac) for full answers."
          : "Runs on this computer. Can get facts wrong."}
      </p>
    </div>
  );
}
