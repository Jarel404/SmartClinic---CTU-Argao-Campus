import { runAction } from "./ActionStatus";
import { useEffect, useState } from "react";
import { confirmAction } from "./ConfirmDialog";
import { SERVICE_OPTIONS, formatBookingDate, manilaToday, staffRequest } from "./bookingsApi";
import { AvatarStack, PersonAvatar } from "./Avatars";
import { Empty, FormEnd, Icon, SearchBox, to12Hour } from "./StaffShared";

/* Online bookings for the Secretary dashboard.

   Patients book on the public booking page. Those bookings are saved by the
   backend (GET /api/bookings), so this panel reads them from the server, not
   from the browser. Listing, rescheduling and cancelling need a staff login,
   so every request sends the bearer token. */

const SCOPES = ["Upcoming", "Today", "Past", "All"];
const STACK_LABEL = { Upcoming: "with upcoming bookings", Today: "booked today", Past: "with past bookings", All: "with bookings" };

const inScope = (booking, scope, today) => {
  if (scope === "Today") return booking.date === today;
  if (scope === "Upcoming") return booking.date >= today;
  if (scope === "Past") return booking.date < today;
  return true;
};

const byDateTime = (a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`);

/* ---------- The Bookings tab ---------- */

export function BookingsPanel({ bookings, loading, error, onReload, checkedIn, onOpen, onCheckIn, token }) {
  const today = manilaToday();
  const [scope, setScope] = useState("Upcoming");
  const [service, setService] = useState("all");
  const [date, setDate] = useState("");
  const [query, setQuery] = useState("");
  const search = query.trim().toLowerCase();

  const scoped = bookings.filter((b) => inScope(b, scope, today));
  const shown = scoped
    .filter((b) => (service === "all" || b.service === service) && (!date || b.date === date))
    .filter((b) => `${b.name} ${b.reference} ${b.phone}`.toLowerCase().includes(search))
    .sort((a, b) => (scope === "Past" ? byDateTime(b, a) : byDateTime(a, b)));

  return (
    <section className="ad-view ad-card ad-panel" key="bookings">
      <div className="ad-heading">
        <div><p className="ad-kicker">Online bookings</p><h1>Patient bookings</h1></div>
        <button type="button" className="ad-btn" onClick={onReload} disabled={loading}>
          {loading ? "Refreshing…" : "Refresh"}
        </button>
      </div>

      <AvatarStack patients={shown.map((b) => ({ id: b.reference, name: b.name }))} label={STACK_LABEL[scope]} />
      <SearchBox label="Search by name, reference or phone" query={query} onQuery={setQuery} />

      <div className="ad-filters" role="group" aria-label="Filter by date range">
        {SCOPES.map((name) => (
          <button type="button" key={name} aria-pressed={scope === name} onClick={() => setScope(name)}>
            {name} <b>{bookings.filter((b) => inScope(b, name, today)).length}</b>
          </button>
        ))}
      </div>

      <div className="ad-filters" role="group" aria-label="Filter by service">
        {[{ id: "all", label: "All services" }, ...SERVICE_OPTIONS].map((item) => (
          <button type="button" key={item.id} aria-pressed={service === item.id} onClick={() => setService(item.id)}>
            {item.label}
          </button>
        ))}
        <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: ".78rem", fontWeight: 600 }}>
          Date
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)}
            style={{ padding: "4px 8px", border: "1px solid #c7d6ea", borderRadius: 8, font: "inherit" }} />
          {date && <button type="button" onClick={() => setDate("")} aria-label="Clear date">×</button>}
        </label>
      </div>

      {error && <p className="ad-error" role="alert" style={{ marginBottom: 12 }}>{error}</p>}

      {loading && bookings.length === 0 && !error ? (
        <p className="ad-muted">Loading bookings…</p>
      ) : shown.length === 0 ? (
        bookings.length === 0
          ? <Empty icon="calendar">No online bookings yet. New bookings from the booking page will appear here.</Empty>
          : <Empty>No bookings match this view.</Empty>
      ) : (
        <ul className="ad-list">
          {shown.map((booking, i) => {
            const done = booking.status === "checked_in" || checkedIn.has(booking.reference);
            const isToday = booking.date === today;
            return (
              <li key={booking.reference} className="ad-row" style={{ "--i": i }}>
                <button type="button" className="ad-person" onClick={() => onOpen(booking)}>
                  <PersonAvatar token={token} idNumber={booking.idNumber} name={booking.name} size={40} />
                  <span>
                    <strong>{booking.name}</strong>
                    <small>
                      {formatBookingDate(booking.date)} · {to12Hour(booking.time)} · {booking.serviceName}
                    </small>
                    <small>{booking.reference} · {booking.phone}</small>
                  </span>
                </button>
                <span className={`ad-status ${done ? "done" : isToday ? "wait" : "nurse"}`}>
                  <Icon name={done ? "check" : "calendar"} />
                  {done ? "Checked in" : isToday ? "Today" : booking.date < today ? "Past" : "Booked"}
                </span>
                {done ? (
                  <span className="ad-muted ad-next-done">In the queue</span>
                ) : (
                  <button type="button" className="ad-next" disabled={!isToday}
                    title={isToday ? "Add to the check-in queue" : "Only today's bookings can be checked in"}
                    onClick={() => onCheckIn(booking)}>
                    Check in →
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/* ---------- Small card for the dashboard home ---------- */

export function TodayBookingsCard({ bookings, loading, error, checkedIn, onOpen, onCheckIn, onViewAll, token, index = 2 }) {
  const today = manilaToday();
  const list = bookings.filter((b) => b.date === today).sort(byDateTime);
  return (
    <section className="ad-card" style={{ "--i": index }}>
      <div className="ad-card-head">
        <h2>Online bookings today</h2>
        <button type="button" className="ad-link" onClick={onViewAll}>View all</button>
      </div>
      {error ? (
        <p className="ad-muted">{error}</p>
      ) : loading && bookings.length === 0 ? (
        <p className="ad-muted">Loading bookings…</p>
      ) : list.length === 0 ? (
        <p className="ad-muted">No online bookings for today.</p>
      ) : (
        <>
        <AvatarStack patients={list.map((b) => ({ id: b.reference, name: b.name }))} label="booked today" />
        <ul className="ad-mini">
          {list.slice(0, 5).map((booking, i) => (
            <li key={booking.reference} style={{ "--i": i }}>
              <button type="button" className="ad-person" onClick={() => onOpen(booking)}>
                <PersonAvatar token={token} idNumber={booking.idNumber} name={booking.name} size={40} />
                <span><strong>{booking.name}</strong><small>{to12Hour(booking.time)} · {booking.serviceName}</small></span>
              </button>
              {booking.status === "checked_in" || checkedIn.has(booking.reference)
                ? <span className="ad-muted">Checked in</span>
                : <button type="button" className="ad-next" onClick={() => onCheckIn(booking)}>Check in →</button>}
            </li>
          ))}
        </ul>
        </>
      )}
      {list.length > 5 && <p className="ad-muted" style={{ marginTop: 8 }}>+{list.length - 5} more today</p>}
    </section>
  );
}

/* ---------- Pop-up: details, reschedule, cancel ---------- */

export function BookingModal({ booking, token, checkedIn, onCheckIn, onChanged }) {
  const [mode, setMode] = useState("details"); // details | reschedule | cancel
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const [date, setDate] = useState(booking.date);
  const [time, setTime] = useState(booking.time);
  const [notes, setNotes] = useState(booking.notes || "");
  const [availability, setAvailability] = useState(null);

  const today = manilaToday();
  const isToday = booking.date === today;
  const done = booking.status === "checked_in" || checkedIn.has(booking.reference);

  // Look up the open times whenever the chosen date changes.
  useEffect(() => {
    if (mode !== "reschedule" || !date) return undefined;
    let active = true;
    fetch(`/api/availability?date=${date}`)
      .then((response) => response.json())
      .then((data) => active && setAvailability(data))
      .catch(() => active && setAvailability({ slots: [], message: "Can't load the times. Try again." }));
    return () => { active = false; };
  }, [mode, date]);

  const openTimes = (availability?.slots || [])
    .filter((slot) => slot.status === "open" || (date === booking.date && slot.time === booking.time))
    .map((slot) => slot.time);

  const run = async (request, successText) => {
    setBusy(true);
    setError("");
    try {
      await runAction({ pending: "Updating the booking...", success: "Booking updated" }, request);
      onChanged(successText);
    } catch (problem) {
      setError(problem.message);
      setBusy(false);
    }
  };

  const saveReschedule = async (event) => {
    event.preventDefault();
    if (!date || !time) return setError("Choose a date and an open time.");
    const yes = await confirmAction({
      title: "Reschedule this booking?",
      message: `${booking.name}'s booking will move to ${formatBookingDate(date, true)} at ${to12Hour(time)}.`,
      confirmLabel: "Yes, reschedule",
    });
    if (!yes) return;
    run(
      () => staffRequest(token, `bookings/${booking.reference}`, {
        method: "PATCH", body: JSON.stringify({ date, time, notes }),
      }),
      `${booking.name}'s booking was updated.`
    );
  };

  const cancelBooking = () =>
    run(
      () => staffRequest(token, `bookings/${booking.reference}`, { method: "DELETE" }),
      `${booking.name}'s booking was cancelled.`
    );

  if (mode === "reschedule") {
    return (
      <>
        <p className="ad-kicker">Booking {booking.reference}</p>
        <h2>Reschedule</h2>
        <form className="ad-form" onSubmit={saveReschedule} noValidate>
          <label>New date
            <input type="date" value={date} min={today}
              onChange={(e) => { setDate(e.target.value); setTime(""); setAvailability(null); }} />
          </label>
          <label>Open time
            <select value={time} onChange={(e) => setTime(e.target.value)} disabled={!availability}>
              <option value="">{availability ? "Choose a time" : "Loading…"}</option>
              {openTimes.map((value) => <option key={value} value={value}>{to12Hour(value)}</option>)}
            </select>
          </label>
          {availability && openTimes.length === 0 && (
            <p className="ad-muted wide">{availability.message || "No open times on this date."}</p>
          )}
          <label className="wide">Notes (optional)
            <input value={notes} maxLength={300} onChange={(e) => setNotes(e.target.value)} />
          </label>
          <FormEnd error={error} onCancel={() => { setMode("details"); setError(""); }} saveLabel={busy ? "Saving…" : "Save changes"} />
        </form>
      </>
    );
  }

  if (mode === "cancel") {
    return (
      <>
        <p className="ad-kicker">Booking {booking.reference}</p>
        <h2>Cancel this booking?</h2>
        <p className="ad-muted" style={{ marginBottom: 14 }}>
          {booking.name} on {formatBookingDate(booking.date, true)} at {to12Hour(booking.time)}.
          The time slot will open again for other patients.
        </p>
        {error && <p className="ad-error" role="alert" style={{ marginBottom: 12 }}>{error}</p>}
        <div className="ad-form-actions">
          <button type="button" onClick={() => { setMode("details"); setError(""); }}>Keep booking</button>
          <button type="button" className="save" disabled={busy} onClick={cancelBooking}>
            {busy ? "Cancelling…" : "Yes, cancel booking"}
          </button>
        </div>
      </>
    );
  }

  return (
    <>
      <p className="ad-kicker">Online booking</p>
      <div className="ad-person large">
        <PersonAvatar token={token} idNumber={booking.idNumber} name={booking.name} size={52} />
        <div><h2>{booking.name}</h2><small>{booking.reference}</small></div>
      </div>
      <dl className="ad-details">
        <div><dt>Service</dt><dd>{booking.serviceName}</dd></div>
        <div><dt>Date</dt><dd>{formatBookingDate(booking.date, true)}</dd></div>
        <div><dt>Time</dt><dd>{to12Hour(booking.time)} – {to12Hour(booking.endTime)}</dd></div>
        <div><dt>Contact number</dt><dd>{booking.phone}</dd></div>
        <div><dt>Notes</dt><dd>{booking.notes || "None"}</dd></div>
      </dl>
      <div className="ad-form-actions">
        <button type="button" disabled={done} onClick={() => setMode("reschedule")}>Reschedule</button>
        <button type="button" disabled={done} onClick={() => setMode("cancel")}>Cancel booking</button>
        <button type="button" className="save" style={{ gridColumn: "1 / -1" }} disabled={done || !isToday}
          onClick={() => onCheckIn(booking)}>
          {done ? "Already in the queue" : isToday ? "Check in →" : "Check-in opens on the booking day"}
        </button>
      </div>
    </>
  );
}