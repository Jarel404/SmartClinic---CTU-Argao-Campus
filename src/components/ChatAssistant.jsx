import { useEffect, useRef, useState } from "react";

/* Floating clinic assistant for visitors and patients. It answers from live clinic facts
   (open or closed now, hours, staff on duty, doctor days, exams, today's line, announcements)
   and never sees patient records. Questions unrelated to the clinic are politely declined. */

const HELLO = "Hi! I'm the SmartClinic assistant. Ask me if the clinic is open, who is on duty, when the doctor is on campus, today's line or how to request a document.";
const IDEAS = ["Is the clinic open now?", "Who is on duty today?", "When is the doctor on campus?", "How long is the line today?", "How do I get an excuse slip?"];

export default function ChatAssistant() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState([{ role: "assistant", text: HELLO }]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const end = useRef(null);
  const field = useRef(null);

  useEffect(() => { end.current?.scrollIntoView?.({ block: "end" }); }, [messages, busy, open]);
  useEffect(() => { if (open) field.current?.focus(); }, [open]);
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event) => event.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const send = async (raw) => {
    const question = (raw ?? text).trim();
    if (!question || busy) return;
    const next = [...messages, { role: "user", text: question }];
    setMessages(next);
    setText("");
    setBusy(true);
    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: next.slice(1).slice(-8).map(({ role, text: t }) => ({ role, text: t.slice(0, 500) })) }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(typeof data.detail === "string" ? data.detail : "The assistant could not answer. Please try again.");
      setMessages((old) => [...old, { role: "assistant", text: data.reply, source: data.source }]);
    } catch (error) {
      setMessages((old) => [...old, { role: "assistant", text: error.message || "The assistant could not answer. Please try again.", error: true }]);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <style>{css}</style>
      {!open && (
        <button type="button" className="ca-fab" onClick={() => setOpen(true)} aria-label="Open the clinic assistant">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1.1-4.4A8 8 0 1 1 21 12z" /><path d="M9 11h.01M12 11h.01M15 11h.01" /></svg>
          <span>Ask</span>
        </button>
      )}
      {open && (
        <section className="ca-panel" role="dialog" aria-label="SmartClinic assistant">
          <header>
            <div><strong>SmartClinic assistant</strong><small>Answers from live clinic information</small></div>
            <button type="button" onClick={() => setOpen(false)} aria-label="Close the assistant">×</button>
          </header>
          <div className="ca-log" aria-live="polite">
            {messages.map((m, i) => (
              <p key={i} className={`ca-msg ${m.role}${m.error ? " err" : ""}`}>{m.text}</p>
            ))}
            {busy && <p className="ca-msg assistant ca-dots" aria-label="Typing"><i /><i /><i /></p>}
            {messages.length === 1 && (
              <div className="ca-ideas">{IDEAS.map((idea) => <button type="button" key={idea} onClick={() => send(idea)}>{idea}</button>)}</div>
            )}
            <div ref={end} />
          </div>
          <form onSubmit={(event) => { event.preventDefault(); send(); }}>
            <input ref={field} value={text} onChange={(e) => setText(e.target.value)} maxLength={500}
              placeholder="Type your question" aria-label="Your question" autoComplete="off" />
            <button type="submit" disabled={busy || !text.trim()}>Send</button>
          </form>
          <p className="ca-note">Not medical advice. Please do not share personal health details here. Emergency? Call 911.</p>
        </section>
      )}
    </>
  );
}

const css = `
.ca-fab { position:fixed; right:16px; bottom:16px; z-index:60; display:flex; align-items:center; gap:8px; min-height:52px; padding:0 20px 0 16px; border:0; border-radius:999px; background:#0b72e7; color:#fff; font:600 .95rem 'Poppins', system-ui, sans-serif; box-shadow:0 8px 24px #0b3f8a55; cursor:pointer; }
.ca-fab svg { width:24px; height:24px; fill:none; stroke:currentColor; stroke-width:2; stroke-linecap:round; stroke-linejoin:round; }
.ca-fab:hover { background:#095fc2; } .ca-fab:focus-visible { outline:3px solid #ffd45c; outline-offset:2px; }
.ca-panel { position:fixed; right:16px; bottom:16px; z-index:70; width:min(380px, calc(100vw - 32px)); height:min(560px, calc(100dvh - 32px)); display:flex; flex-direction:column; background:#fff; color:#12315c; border:1px solid #cfe0f7; border-radius:18px; box-shadow:0 18px 48px #0b2a5a44; overflow:hidden; font-family:'Poppins', system-ui, sans-serif; }
.ca-panel header { display:flex; justify-content:space-between; align-items:center; gap:8px; padding:12px 14px; background:#0b3f8a; color:#fff; }
.ca-panel header strong { display:block; font-size:.95rem; } .ca-panel header small { font-size:.72rem; opacity:.85; }
.ca-panel header button { width:44px; height:44px; border:0; border-radius:50%; background:transparent; color:#fff; font-size:1.6rem; cursor:pointer; }
.ca-log { flex:1; overflow-y:auto; padding:14px; display:flex; flex-direction:column; gap:8px; background:#f6faff; }
.ca-msg { margin:0; max-width:88%; padding:9px 13px; border-radius:14px; font-size:.88rem; line-height:1.5; overflow-wrap:anywhere; white-space:pre-wrap; }
.ca-msg.assistant { align-self:flex-start; background:#fff; border:1px solid #dbe7f6; border-bottom-left-radius:4px; }
.ca-msg.user { align-self:flex-end; background:#0b72e7; color:#fff; border-bottom-right-radius:4px; }
.ca-msg.err { background:#fdecec; border-color:#f3c2c2; color:#8f1d1d; }
.ca-dots { display:flex; gap:4px; } .ca-dots i { width:7px; height:7px; border-radius:50%; background:#8aa4c8; animation:ca-b 1s infinite ease-in-out; } .ca-dots i:nth-child(2){animation-delay:.15s} .ca-dots i:nth-child(3){animation-delay:.3s}
@keyframes ca-b { 0%,80%,100% { transform:translateY(0); opacity:.5 } 40% { transform:translateY(-4px); opacity:1 } }
.ca-ideas { display:flex; flex-wrap:wrap; gap:6px; margin-top:4px; }
.ca-ideas button { min-height:44px; padding:0 12px; border:1.5px solid #b9d3f3; border-radius:999px; background:#fff; color:#0b4fa0; font:500 .8rem 'Poppins', system-ui, sans-serif; cursor:pointer; text-align:left; }
.ca-panel form { display:flex; gap:8px; padding:10px 12px; border-top:1px solid #dbe7f6; background:#fff; }
.ca-panel form input { flex:1; min-width:0; height:44px; padding:0 12px; border:1.5px solid #c7d6ea; border-radius:10px; font:400 16px 'Poppins', system-ui, sans-serif; color:#000; background:#F8F8FF; }
.ca-panel form input:focus { outline:none; border-color:#0b72e7; box-shadow:0 0 0 3px #0b72e733; }
.ca-panel form button { min-width:64px; height:44px; border:0; border-radius:10px; background:#0b72e7; color:#fff; font:600 .88rem 'Poppins', system-ui, sans-serif; cursor:pointer; }
.ca-panel form button:disabled { background:#9fbfe8; cursor:not-allowed; }
.ca-note { margin:0; padding:0 14px 10px; font-size:.7rem; color:#5b6b80; background:#fff; }
@media (max-width:520px) { .ca-panel { right:0; bottom:0; width:100vw; height:100dvh; border-radius:0; } }
@media (prefers-reduced-motion:reduce) { .ca-dots i { animation:none } }
`;
