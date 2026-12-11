import { useEffect, useState } from "react";
import { formatBookingDate, manilaToday } from "./bookingsApi";
import { sendJson, useApi } from "./clinicApi";
import { confirmAction } from "./ConfirmDialog";

/* The signed-in patient's upcoming bookings, with Reschedule and Cancel.
   Only bookings made while signed in are linked to the account. The server checks
   that each booking belongs to this patient and has not started or been checked in. */

const readToken = () => {
  try { return sessionStorage.getItem("smartclinic.session") || ""; } catch { return ""; }
};

const clock = (hhmm) => {
  const [h, m] = hhmm.split(":").map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
};

const lastBookableDay = () => {
  const day = new Date(`${manilaToday()}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() + 60);
  return day.toISOString().slice(0, 10);
};

function Reschedule({ token, booking, onDone, onClose }) {
  const [date, setDate] = useState(booking.date);
  const [day, setDay] = useState(null);
  const [time, setTime] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    fetch(`/api/availability?date=${date}`)
      .then((r) => r.json().then((data) => ({ ok: r.ok, data })))
      .then(({ ok, data }) => active && setDay(ok ? data : { slots: [], message: data.message || "Can't load times." }))
      .catch(() => active && setDay({ slots: [], message: "Can't reach the clinic server. Please try again." }));
    return () => { active = false; };
  }, [date]);

  const open = (day?.slots || []).filter((s) => s.status === "open");

  const save = async () => {
    setBusy(true);
    setError("");
    try {
      await sendJson(token, `me/bookings/${booking.reference}`, "PATCH", { date, time });
      onDone(`Moved to ${formatBookingDate(date, true)} at ${clock(time)}.`);
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  };

  return (
    <div className="mb-move">
      <label>
        New date
        <input type="date" value={date} min={manilaToday()} max={lastBookableDay()}
          onChange={(e) => {
            if (!e.target.value) return;
            setDate(e.target.value);
            setDay(null);
            setTime("");
          }} />
      </label>
      <p className="mb-label" id={`times-${booking.reference}`}>Open times</p>
      {!day && <p className="mb-muted">Loading times…</p>}
      {day && !open.length && <p className="mb-muted">{day.message || "No open times on this date. Try another day."}</p>}
      {open.length > 0 && (
        <div className="mb-times" role="group" aria-labelledby={`times-${booking.reference}`}>
          {open.map((s) => (
            <button type="button" key={s.time} aria-pressed={time === s.time}
              className={time === s.time ? "on" : ""} onClick={() => setTime(s.time)}>{clock(s.time)}</button>
          ))}
        </div>
      )}
      {error && <p className="mb-error" role="alert">{error}</p>}
      <div className="mb-actions">
        <button type="button" className="mb-primary" disabled={!time || busy} onClick={save}>{busy ? "Saving…" : "Save new time"}</button>
        <button type="button" className="mb-ghost" onClick={onClose} disabled={busy}>Keep current time</button>
      </div>
    </div>
  );
}

export default function MyBookingsCard({ onBook }) {
  const token = readToken();
  const { data, error, reload } = useApi(token, "me/bookings", { every: 30000, enabled: Boolean(token) });
  const [moving, setMoving] = useState("");
  const [status, setStatus] = useState({ text: "", error: false });
  const bookings = data?.bookings || [];
  if (!token) return null;

  const cancel = async (booking) => {
    const ok = await confirmAction({
      title: "Cancel this booking?",
      message: `${booking.serviceName} on ${formatBookingDate(booking.date, true)} at ${clock(booking.time)}. The time will be offered to other patients.`,
      confirmLabel: "Yes, cancel it",
      cancelLabel: "Keep booking",
      tone: "danger",
    });
    if (!ok) return;
    try {
      await sendJson(token, `me/bookings/${booking.reference}`, "DELETE");
      setStatus({ text: "Your booking was cancelled.", error: false });
    } catch (e) {
      setStatus({ text: e.message, error: true });
    }
    reload();
  };

  return (
    <section className="mb" id="my-bookings" aria-labelledby="mb-title">
      <style>{css}</style>
      <div className="mb-head">
        <h2 id="mb-title">My upcoming bookings</h2>
        {onBook && <button type="button" className="mb-ghost" onClick={onBook}>Book a visit</button>}
      </div>
      <p className={status.error ? "mb-error" : "mb-ok"} aria-live="polite">{status.text}</p>
      {error && !data && <p className="mb-error">{error}</p>}
      {data && !bookings.length && (
        <p className="mb-muted">You have no upcoming bookings. Bookings you make while logged in appear here.</p>
      )}
      <ul>
        {bookings.map((b) => (
          <li key={b.reference}>
            <div className="mb-row">
              <div>
                <strong>{b.serviceName}</strong>
                <span>{formatBookingDate(b.date, true)} · {clock(b.time)}–{clock(b.endTime)}</span>
                <small>Reference {b.reference}</small>
              </div>
              {b.canChange ? (
                moving !== b.reference && (
                  <div className="mb-actions">
                    <button type="button" className="mb-ghost" onClick={() => { setMoving(b.reference); setStatus({ text: "", error: false }); }}>Reschedule</button>
                    <button type="button" className="mb-danger" onClick={() => cancel(b)}>Cancel</button>
                  </div>
                )
              ) : (
                <span className="mb-tag">{b.status === "booked" ? "Starting now" : "Checked in"}</span>
              )}
            </div>
            {moving === b.reference && (
              <Reschedule token={token} booking={b} onClose={() => setMoving("")}
                onDone={(text) => { setMoving(""); setStatus({ text, error: false }); reload(); }} />
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

const css = `
.mb { max-width:1180px; margin:16px auto 0; padding:18px 20px; border:1px solid #d6e4f5; border-radius:16px; background:#fff; color:#12315c; font-family:'Poppins',system-ui,sans-serif; box-shadow:0 8px 22px rgba(12,45,87,.08); }
.mb-head { display:flex; justify-content:space-between; align-items:center; gap:12px; flex-wrap:wrap; }
.lp .mb h2, .mb h2 { margin:0; font-size:1.1rem; font-weight:600; color:#0c2d57; }
.mb ul { list-style:none; margin:10px 0 0; padding:0; display:grid; gap:10px; }
.mb li { padding:12px 14px; border:1px solid #e1ebf7; border-radius:12px; background:#f7fbff; }
.mb-row { display:flex; justify-content:space-between; align-items:center; gap:12px; flex-wrap:wrap; }
.mb-row strong { display:block; font-size:.95rem; } .mb-row span { display:block; font-size:.86rem; } .mb-row small { font-size:.74rem; color:#5b6b80; }
.mb-actions { display:flex; gap:8px; flex-wrap:wrap; }
.mb button { min-height:44px; padding:0 16px; border-radius:10px; font:600 .84rem 'Poppins',system-ui,sans-serif; cursor:pointer; }
.mb button:focus-visible { outline:3px solid #ffc933; outline-offset:2px; }
.mb button:disabled { opacity:.55; cursor:not-allowed; }
.mb-primary { border:0; background:#0b72e7; color:#fff; } .mb-primary:hover:not(:disabled) { background:#095fc2; }
.mb-ghost { border:1.5px solid #b9d3f3; background:#fff; color:#0b4fa0; }
.mb-danger { border:1.5px solid #f0c4c4; background:#fff; color:#b42318; } .mb-danger:hover { background:#fdecec; }
.mb-tag { padding:6px 12px; border-radius:999px; background:#e6f4ea; color:#1e6b34; font-size:.78rem; font-weight:600; }
.mb-move { margin-top:12px; padding-top:12px; border-top:1px dashed #cfe0f5; display:grid; gap:8px; }
.mb-move label { display:grid; gap:4px; font-size:.82rem; font-weight:600; max-width:240px; }
.mb-move input { height:44px; padding:0 10px; border:1.5px solid #c7d6ea; border-radius:10px; font:400 16px 'Poppins',system-ui,sans-serif; color:#12315c; }
.mb-label { margin:4px 0 0; font-size:.82rem; font-weight:600; }
.mb-times { display:flex; flex-wrap:wrap; gap:6px; }
.mb-times button { min-width:92px; border:1.5px solid #b9d3f3; background:#fff; color:#0b4fa0; font-weight:500; }
.mb-times button.on { background:#0b72e7; border-color:#0b72e7; color:#fff; }
.mb-muted { margin:4px 0; font-size:.84rem; color:#5b6b80; }
.mb-ok, .mb-error { margin:6px 0; font-size:.84rem; } .mb-ok { color:#1e6b34; } .mb-error { color:#b42318; }
.mb-ok:empty, .mb-error:empty { display:none; }
@media (max-width:640px) { .mb { margin:12px 16px 0; padding:14px 16px; } .mb-actions { width:100%; } .mb-actions button { flex:1; } }
`;
