import { useCallback, useEffect, useState } from "react";
import { ExamScheduleCard } from "./ExamScheduleViews";

const SERVICES = [
  { id: "consultation", icon: "stethoscope", meta: "About 20 minutes", name: "Consultation and Treatment", bring: "School Identification Card and Visitor's Pass." },
  { id: "referral", icon: "referral", meta: "About 15 minutes", name: "Referral", bring: "No requirements needed." },
  { id: "physical", icon: "exam", meta: "Walk in on your course date", name: "Physical Examination", note: "Offered during the enrollment period.",
    bring: "Your original medical requirements with one photocopy of each page." },
  { id: "emergency", icon: "aid", meta: "No booking needed", name: "Emergency Care" },
];
const STEPS = ["Date and time", "Your details", "Summary"];
const PERIODS = [
  { name: "Morning", icon: "sunrise", from: "00:00", to: "12:00" },
  { name: "Afternoon", icon: "sun", from: "12:00", to: "17:00" },
  { name: "Evening", icon: "moon", from: "17:00", to: "24:00" },
];
const ICONS = {
  stethoscope: "M6 3v6a4 4 0 0 0 8 0V3M10 13v3a5 5 0 0 0 10 0v-2M20 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z",
  aid: "M9 7V4h6v3M3 7h18v13H3zM12 10v7M8.5 13.5h7",
  referral: "M6 3h8l5 5v13H6zM14 3v5h5M9 15h7M13.5 12.5 16 15l-2.5 2.5",
  exam: "M9 5H5v16h14V5h-4M9 3h6v4H9zM7.5 14H10l1.5-3 2 6 1.5-3h1.5",
  calendar: "M4 6h16v14H4zM4 10h16M8 3v5M16 3v5M8 14h2M14 14h2M8 17h2",
  clock: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM12 7v5l3 2",
  sunrise: "M3 18h18M7 18a5 5 0 0 1 10 0M12 4v5M9.5 6.5 12 4l2.5 2.5M4 12l2 1M20 12l-2 1",
  sun: "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5 19 19M5 19l1.5-1.5M17.5 6.5 19 5",
  moon: "M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5Z",
};

function Icon({ name, size = 18 }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor"
      strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={ICONS[name]} />
    </svg>
  );
}
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const REFRESH_MS = 10000;

const manilaToday = () => new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString().slice(0, 10);
const formatDate = (date, options = { weekday: "long", month: "long", day: "numeric", year: "numeric" }) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString("en-US", { ...options, timeZone: "UTC" });
const formatTime = (time) => {
  const [h, m] = time.split(":").map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
};
const shiftMonth = (month, n) => {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7);
};

async function api(path, options) {
  const response = await fetch(`/api/${path}`, options).catch(() => null);
  const data = await response?.json().catch(() => null);
  if (!response?.ok || !data) {
    const error = new Error(data?.message || "Can't reach the booking server. Please try again.");
    error.status = response?.status;
    throw error;
  }
  return data;
}

// Lets the patient save the appointment to their phone or computer calendar.
function downloadCalendarFile(booking) {
  const stamp = (d) => d.toISOString().replace(/[-:]|\.\d{3}/g, "");
  const at = (time) => stamp(new Date(`${booking.date}T${time}:00+08:00`));
  const lines = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//SmartClinic//Booking//EN", "BEGIN:VEVENT",
    `UID:${booking.reference}@smartclinic`, `DTSTAMP:${stamp(new Date())}`,
    `DTSTART:${at(booking.time)}`, `DTEND:${at(booking.endTime)}`,
    `SUMMARY:SmartClinic: ${booking.serviceName}`, `DESCRIPTION:Reference ${booking.reference}`,
    "LOCATION:CTU Argao Campus Clinic", "END:VEVENT", "END:VCALENDAR",
  ];
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([lines.join("\r\n")], { type: "text/calendar" }));
  link.download = `${booking.reference}.ics`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

export default function BookingPage({ serviceId = "consultation", onBack, accessToken }) {
  const [service, setService] = useState(serviceId); // selected automatically
  const [step, setStep] = useState(0);
  const [month, setMonth] = useState(manilaToday().slice(0, 7));
  const [calendar, setCalendar] = useState(null);
  const [date, setDate] = useState("");
  const [day, setDay] = useState(null);
  const [time, setTime] = useState("");
  const [form, setForm] = useState({ name: "", phone: "", notes: "" });
  const [message, setMessage] = useState("");
  const [loadError, setLoadError] = useState("");
  const [booking, setBooking] = useState(null);
  const [busy, setBusy] = useState(false);
  const info = SERVICES.find((s) => s.id === service) || SERVICES[0];
  const emergency = info.id === "emergency";
  const exam = info.id === "physical";

  // Reloads availability now, every few seconds, and when the user returns to the tab.
  const [version, setVersion] = useState(0);
  const refresh = useCallback(() => setVersion((v) => v + 1), []);
  useEffect(() => {
    const timer = setInterval(refresh, REFRESH_MS);
    window.addEventListener("focus", refresh);
    return () => { clearInterval(timer); window.removeEventListener("focus", refresh); };
  }, [refresh]);

  useEffect(() => {
    let current = true;
    api(`calendar?month=${month}`)
      .then((data) => { if (current) { setCalendar({ month, ...data }); setLoadError(""); } })
      .catch((e) => { if (current) { setCalendar(null); setLoadError(e.message); } });
    return () => { current = false; };
  }, [month, version]);

  useEffect(() => {
    if (!date) return;
    let current = true;
    api(`availability?date=${date}`)
      .then((data) => { if (current) setDay(data); })
      .catch((e) => { if (current) { setDay(null); setLoadError(e.message); } });
    return () => { current = false; };
  }, [date, version]);

  // If someone else takes the selected time, tell the user right away.
  useEffect(() => {
    if (booking || !time || day?.date !== date) return;
    if (day.slots.find((s) => s.time === time)?.status !== "open") {
      setTime("");
      setStep(0);
      setMessage(`${formatTime(time)} is no longer available. Please choose another time.`);
    }
  }, [day, date, time, booking]);

  const pickDate = (value) => {
    setDate(value);
    setDay(null);
    setTime("");
    setMessage("");
  };

  const pickTime = (slot) => {
    if (slot.status === "open") {
      setTime(slot.time);
      setMessage("");
      return;
    }
    setTime("");
    const at = formatTime(slot.time);
    if (slot.status === "closed") setMessage(`The clinic is closed at ${at}. Hours on this day: ${day.hours}.`);
    else if (day.message) setMessage(day.message);
    else if (slot.status === "booked") setMessage(`${at} is already booked. Please choose another time.`);
    else setMessage(`${at} has already passed. Please choose a later time.`);
  };

  const goReview = (e) => {
    e.preventDefault();
    const digits = form.phone.replace(/\D/g, "");
    if (form.name.trim().length < 2) return setMessage("Enter your name.");
    if (!/^\+?[\d\s-]+$/.test(form.phone.trim()) || digits.length < 7 || digits.length > 15) {
      return setMessage("Enter a valid phone number.");
    }
    setMessage("");
    setStep(2);
  };

  const confirm = async () => {
    setBusy(true);
    setMessage("");
    try {
      const result = await api("bookings", {
        method: "POST",
        // A signed-in patient's token lets the clinic link the booking to their profile photo.
        headers: {
          "Content-Type": "application/json",
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        },
        body: JSON.stringify({ service: info.id, date, time, ...form }),
      });
      setBooking(result);
      window.scrollTo(0, 0);
    } catch (error) {
      setMessage(error.message);
      if (error.status === 409) { setTime(""); setStep(0); refresh(); }
    } finally {
      setBusy(false);
    }
  };

  const firstWeekday = new Date(`${month}-01T00:00:00Z`).getUTCDay();
  const days = calendar?.month === month ? Object.entries(calendar.days) : [];
  const thisMonth = manilaToday().slice(0, 7);

  // The first open date after the selected one, used when a day has no times left.
  const nextOpen = days.find(([value, d]) => value > date && d.state === "open")?.[0];
  const hasTimes = day?.date === date && day.state === "open";

  const summary = (data) => (
    <dl className="bk-summary">
      {data.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
    </dl>
  );

  return (
    <main className="bk">
      <style>{css}</style>
      <div className="bk-wrap">
        <button type="button" className="bk-back" onClick={onBack}>&#8249; Back to home</button>

        {booking ? (
          <section className="bk-card bk-done">
            <div className="bk-confetti" aria-hidden="true">
              {Array.from({ length: 18 }, (_, i) => <i key={i} style={{ "--i": i }} />)}
            </div>
            <svg className="bk-check" viewBox="0 0 52 52" aria-hidden="true">
              <circle cx="26" cy="26" r="24" pathLength="1" />
              <path d="M15 27l8 8 15-17" pathLength="1" />
            </svg>
            <h1>Booking confirmed</h1>
            <p className="bk-when">{formatDate(booking.date)}<br />
              {formatTime(booking.time)} to {formatTime(booking.endTime)}</p>
            {summary([
              ["Reference number", booking.reference],
              ["Service", booking.serviceName],
              ["Name", booking.name],
              ["Phone", booking.phone],
            ])}
            <p><strong>What to bring:</strong> {info.bring}</p>
            <p className="bk-muted">Save or screenshot this confirmation. The clinic will take your medical history after booking, at your visit.</p>
            <div className="bk-actions">
              <button type="button" className="bk-btn" onClick={() => downloadCalendarFile(booking)}>Add to calendar</button>
              <button type="button" className="bk-btn line" onClick={() => window.print()}>Print</button>
              <button type="button" className="bk-btn line" onClick={onBack}>Done</button>
            </div>
          </section>
        ) : (
          <>
            <header className="bk-head">
              <span className="bk-float"><Icon name="calendar" size={34} /></span>
              <div>
                <h1>Book an appointment</h1>
                <p className="bk-muted">No account needed.</p>
              </div>
              <span className={loadError ? "bk-live off" : "bk-live"}>
                {loadError ? "Offline" : "Live availability"}
              </span>
            </header>

            <div className="bk-services" role="group" aria-label="Service">
              {SERVICES.map((s, i) => (
                <button type="button" key={s.id} aria-pressed={s.id === service} style={{ "--i": i }}
                  onClick={() => { setService(s.id); setStep(0); setMessage(""); }}>
                  <span className="bk-icon"><Icon name={s.icon} size={24} /></span>
                  <strong>{s.name}</strong>
                  <small>{s.meta}</small>
                </button>
              ))}
            </div>
            {info.note && <p className="bk-muted">{info.note}</p>}

            {emergency ? (
              <section className="bk-card bk-emergency" role="alert">
                <h2>Emergencies don't need a booking</h2>
                <p>Go straight to the clinic now, or call <a href="tel:+63324858290">(032) 485-8290</a>.</p>
                <p>If the clinic is closed, go to the nearest hospital or health facility.</p>
              </section>
            ) : exam ? (
              <section className="bk-card">
                <h2>No online booking for the physical examination</h2>
                <p>The clinic posts one date for each course. Come on your course's date; no appointment is needed.</p>
                <ExamScheduleCard />
                <p><strong>What to bring:</strong> {info.bring}</p>
              </section>
            ) : (
              <>
                <ol className="bk-steps" style={{ "--progress": step / (STEPS.length - 1) }}>
                  {STEPS.map((name, i) => (
                    <li key={name} className={i <= step ? "on" : ""} aria-current={i === step ? "step" : undefined}>
                      <span>{i < step ? "\u2713" : i + 1}</span>{name}
                    </li>
                  ))}
                </ol>

                {step === 0 && (
                  <div className="bk-pick">
                    <section className="bk-card">
                      <div className="bk-month">
                        <button type="button" aria-label="Previous month" disabled={month <= thisMonth}
                          onClick={() => setMonth(shiftMonth(month, -1))}>&#8249;</button>
                        <h2>{formatDate(`${month}-01`, { month: "long", year: "numeric" })}</h2>
                        <button type="button" aria-label="Next month" disabled={month >= shiftMonth(thisMonth, 2)}
                          onClick={() => setMonth(shiftMonth(month, 1))}>&#8250;</button>
                      </div>
                      <div className="bk-grid">
                        {WEEKDAYS.map((w) => <span className="bk-weekday" key={w}>{w}</span>)}
                        {days.length > 0 && Array.from({ length: firstWeekday }, (_, i) => <span key={i} />)}
                        {days.length === 0 && !loadError &&
                          Array.from({ length: 35 }, (_, i) => <span className="bk-skeleton" key={`s${i}`} />)}
                        {days.map(([value, d], i) => (
                          <button type="button" key={value} className={`bk-day ${d.state}`}
                            style={{ "--i": i }} aria-pressed={value === date} onClick={() => pickDate(value)}
                            aria-label={`${formatDate(value)}: ${d.state === "open" ? `${d.open} times open` : d.state}`}>
                            {Number(value.slice(8))}
                            <small>{d.state === "open" ? `${d.open} open` : d.state === "full" ? "Full" : d.state === "ended" ? "Ended" : d.state === "closed" ? "Closed" : ""}</small>
                          </button>
                        ))}
                      </div>
                    </section>

                    <section className="bk-card bk-side">
                      <h2>{date ? formatDate(date, { weekday: "long", month: "long", day: "numeric" }) : "Available times"}</h2>
                      {!date && (
                        <div className="bk-empty">
                          <span className="bk-float"><Icon name="clock" size={34} /></span>
                          <p>Choose a date on the calendar.</p>
                        </div>
                      )}
                      {date && !day && !loadError && (
                        <div className="bk-times">
                          {Array.from({ length: 12 }, (_, i) => <span className="bk-skeleton" key={i} />)}
                        </div>
                      )}

                      {day?.date === date && !hasTimes && (
                        <div className="bk-empty" key={date}>
                          <span className="bk-float"><Icon name={day.state === "closed" ? "moon" : "calendar"} size={34} /></span>
                          <p role="alert"><strong>{day.message}</strong></p>
                          {nextOpen ? (
                            <button type="button" className="bk-btn line" onClick={() => pickDate(nextOpen)}>
                              Go to {formatDate(nextOpen, { weekday: "short", month: "short", day: "numeric" })}
                            </button>
                          ) : month < shiftMonth(thisMonth, 2) && (
                            <button type="button" className="bk-btn line"
                              onClick={() => setMonth(shiftMonth(month, 1))}>View next month</button>
                          )}
                        </div>
                      )}

                      {hasTimes && (
                        <div key={date}>
                          {PERIODS.map((period) => {
                            const slots = day.slots.filter((s) => s.time >= period.from && s.time < period.to);
                            if (!slots.length) return null;
                            const open = slots.filter((s) => s.status === "open").length;
                            return (
                              <div className="bk-period" key={period.name}>
                                <h3><Icon name={period.icon} />{period.name}<small>{open} open</small></h3>
                                <div className="bk-times">
                                  {slots.map((slot, i) => (
                                    <button type="button" key={slot.time} className={slot.status}
                                      style={{ "--i": i }} aria-pressed={slot.time === time}
                                      onClick={() => pickTime(slot)}
                                      aria-label={`${formatTime(slot.time)}, ${slot.status}`}>
                                      {formatTime(slot.time)}
                                    </button>
                                  ))}
                                </div>
                              </div>
                            );
                          })}
                          <p className="bk-muted bk-legend">Outlined times are open. Gray times are closed, booked or past.</p>
                        </div>
                      )}
                    </section>

                    {/* Appears once a time is chosen and stays in view while scrolling. */}
                    {time && (
                      <div className="bk-picked" key={time}>
                        <span className="bk-icon"><Icon name={info.icon} size={24} /></span>
                        <p>
                          <strong>{formatDate(date, { weekday: "short", month: "short", day: "numeric" })}, {formatTime(time)}</strong>
                          <small>{info.name}</small>
                        </p>
                        <button type="button" className="bk-btn full"
                          onClick={() => { setMessage(""); setStep(1); }}>Continue</button>
                      </div>
                    )}
                    {message && (
                      <div className="bk-toast" role="alert" key={message}>
                        <span>{message}</span>
                        <button type="button" aria-label="Close message" onClick={() => setMessage("")}>&times;</button>
                      </div>
                    )}
                  </div>
                )}

                {step === 1 && (
                  <form className="bk-card bk-form" onSubmit={goReview} noValidate>
                    <h2>Your details</h2>
                    <label htmlFor="bk-name">Full name</label>
                    <input id="bk-name" autoComplete="name" maxLength={80} value={form.name}
                      onChange={(e) => setForm({ ...form, name: e.target.value })} />
                    <label htmlFor="bk-phone">Phone number</label>
                    <input id="bk-phone" type="tel" autoComplete="tel" placeholder="09XX XXX XXXX" value={form.phone}
                      onChange={(e) => setForm({ ...form, phone: e.target.value })} />
                    <label htmlFor="bk-notes">Notes (optional)</label>
                    <textarea id="bk-notes" rows={3} maxLength={300} value={form.notes}
                      placeholder="Anything we should know? No need to include medical history."
                      onChange={(e) => setForm({ ...form, notes: e.target.value })} />
                    <p className="bk-muted">Your details are used only to manage this appointment.</p>
                    {message && <p className="bk-alert" role="alert">{message}</p>}
                    <div className="bk-actions">
                      <button type="button" className="bk-btn line" onClick={() => { setMessage(""); setStep(0); }}>Back</button>
                      <button type="submit" className="bk-btn">Review booking</button>
                    </div>
                  </form>
                )}

                {step === 2 && (
                  <section className="bk-card bk-form">
                    <h2>Check your booking</h2>
                    {summary([
                      ["Service", info.name],
                      ["Date", formatDate(date)],
                      ["Time", formatTime(time)],
                      ["Name", form.name],
                      ["Phone", form.phone],
                      ["Notes", form.notes || "None"],
                    ])}
                    {message && <p className="bk-alert" role="alert">{message}</p>}
                    <div className="bk-actions">
                      <button type="button" className="bk-btn line" disabled={busy} onClick={() => { setMessage(""); setStep(1); }}>Edit details</button>
                      <button type="button" className="bk-btn" disabled={busy} onClick={confirm}>
                        {busy ? "Booking..." : "Confirm booking"}
                      </button>
                    </div>
                  </section>
                )}
                {loadError && <p className="bk-alert" role="alert">{loadError}</p>}
              </>
            )}
          </>
        )}
      </div>
    </main>
  );
}

const css = `
@import url('https://fonts.googleapis.com/css2?family=Poppins:wght@400;500;600;700&display=swap');
body { margin: 0; }
#root { width: 100%; max-width: none; margin: 0; padding: 0; }
.bk { width: 100%; min-height: 100vh; background: #f3f7fc; color: #1b1d21; text-align: left; font: 400 14px/1.6 'Poppins', system-ui, sans-serif; }
.bk *, .bk *::before, .bk *::after { box-sizing: border-box; }
.bk-wrap { width: min(1240px, 100% - 32px); margin: 0 auto; padding: 20px 0 40px; }
.bk h1, .bk h2 { margin: 0 0 6px; color: #0c2d57; font-family: inherit; line-height: 1.3; letter-spacing: normal; }
.bk h1 { font-size: 1.7rem; }
.bk h2 { font-size: 1.05rem; }
.bk p { margin: 0 0 10px; }
.bk button { font-family: inherit; cursor: pointer; }
.bk button:disabled { opacity: .45; cursor: not-allowed; }
.bk button:focus-visible, .bk a:focus-visible { outline: 3px solid #f2a900; outline-offset: 2px; }
.bk-muted { color: #55606e; font-size: .85rem; }
.bk-back { margin-bottom: 12px; padding: 0; border: 0; background: none; color: #0867c9; font-weight: 600; }
.bk-services { display: flex; flex-wrap: wrap; gap: 8px; margin: 8px 0 12px; }
.bk-services button { padding: 7px 14px; border: 1px solid #c7d6ea; border-radius: 30px; background: #fff; color: #0c2d57; font-size: .82rem; font-weight: 600; }
.bk-services button[aria-pressed="true"] { background: #0b72e7; border-color: #0b72e7; color: #fff; }
.bk-card { padding: 18px; background: #fff; border: 1px solid #dde6f1; border-radius: 16px; }
.bk-emergency { border-color: #c0392b; color: #7d1f16; }
.bk-emergency h2 { color: #7d1f16; }
.bk-emergency a { color: inherit; font-weight: 700; }
.bk-steps { display: flex; flex-wrap: wrap; gap: 6px 20px; margin: 0 0 14px; padding: 0; list-style: none; color: #6b7685; font-size: .8rem; font-weight: 600; }
.bk-steps li { display: flex; align-items: center; gap: 8px; }
.bk-steps span { width: 24px; height: 24px; display: grid; place-items: center; border: 1px solid #c7d6ea; border-radius: 50%; background: #fff; }
.bk-steps li.on { color: #0c2d57; }
.bk-steps li.on span { background: #0b72e7; border-color: #0b72e7; color: #fff; }
.bk-pick { display: grid; grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr); gap: 14px; align-items: start; }
.bk-month { display: flex; align-items: center; justify-content: space-between; margin-bottom: 10px; }
.bk-month button { width: 34px; height: 34px; border: 1px solid #c7d6ea; border-radius: 50%; background: #fff; color: #0c2d57; font-size: 20px; line-height: 1; }
.bk-grid { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 5px; }
.bk-weekday { text-align: center; color: #6b7685; font-size: .72rem; font-weight: 600; }
.bk-day { min-height: 52px; display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 2px 0; border: 1px solid #b9d4f5; border-radius: 10px; background: #fff; color: #0c2d57; font-weight: 600; }
.bk-day small { font-size: .62rem; font-weight: 500; color: #0867c9; }
.bk-day.closed, .bk-day.past, .bk-day.later, .bk-day.full, .bk-day.ended { border-color: transparent; background: #eef0f3; color: #8a929d; }
.bk-day.closed small, .bk-day.full small, .bk-day.ended small { color: #6b7685; }
.bk-day[aria-pressed="true"] { background: #0b72e7; border-color: #0b72e7; color: #fff; }
.bk-day[aria-pressed="true"] small { color: #fff; }
.bk-times { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; margin-bottom: 8px; }
.bk-times button { padding: 7px 2px; border: 1px solid #0b72e7; border-radius: 8px; background: #fff; color: #0867c9; font-size: .76rem; font-weight: 600; }
.bk-times button.closed, .bk-times button.booked, .bk-times button.past { border-color: transparent; background: #eef0f3; color: #8a929d; text-decoration: line-through; }
.bk-times button[aria-pressed="true"] { background: #0b72e7; color: #fff; }
.bk-legend { font-size: .72rem; }
.bk .bk-alert { margin: 10px 0; padding: 10px 12px; border-left: 3px solid #c0392b; border-radius: 6px; background: #fdf0ee; color: #8a2a1f; font-size: .85rem; }
.bk-form { max-width: 520px; }
.bk-form label { display: block; margin: 10px 0 4px; font-size: .8rem; font-weight: 600; }
.bk-form input, .bk-form textarea { width: 100%; margin-bottom: 4px; padding: 10px 12px; border: 1px solid #c7d6ea; border-radius: 8px; background: #fff; color: #1b1d21; font: inherit; }
.bk-form input:focus, .bk-form textarea:focus { outline: 3px solid #0b72e740; border-color: #0b72e7; }
.bk-actions { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 12px; }
.bk-btn { padding: 10px 22px; border: 1px solid #0b72e7; border-radius: 10px; background: #0b72e7; color: #fff; font-weight: 600; }
.bk-btn.line { background: #fff; color: #0867c9; }
.bk-btn.full { width: 100%; margin-top: 6px; }
.bk-summary { margin: 10px 0 14px; }
.bk-summary div { display: flex; justify-content: space-between; gap: 16px; padding: 8px 0; border-bottom: 1px solid #e6edf6; }
.bk-summary dt { color: #55606e; }
.bk-summary dd { margin: 0; font-weight: 600; text-align: right; overflow-wrap: anywhere; }
.bk-done { max-width: 520px; margin: 0 auto; text-align: center; }
.bk-done .bk-summary { text-align: left; }
.bk-done .bk-actions { justify-content: center; }
.bk-check { width: 60px; height: 60px; display: grid; place-items: center; margin: 0 auto 10px; border-radius: 50%; background: #1e8e4e; color: #fff; font-size: 30px; animation: bk-pop .5s ease; }
.bk .bk-when { margin: 10px 0; font-size: 1.1rem; font-weight: 600; color: #0c2d57; }
@keyframes bk-pop { from { transform: scale(.3); opacity: 0; } 70% { transform: scale(1.15); } }
@media (max-width: 760px) { .bk-pick { grid-template-columns: minmax(0, 1fr); } }
@media (prefers-reduced-motion: reduce) { .bk-check { animation: none; } }
@media print { .bk-back, .bk-done .bk-actions { display: none; } .bk { background: #fff; } }

/* ---------- Look and animation ---------- */
.bk { background: radial-gradient(circle at 10% 0%, #dcebff, transparent 40%), radial-gradient(circle at 95% 25%, #e4f5ff, transparent 35%), #f5f8fd; }
.bk-wrap { width: min(1240px, 100% - 32px); }
.bk-head { display: flex; flex-wrap: wrap; align-items: center; gap: 16px; margin-bottom: 16px; animation: bk-up .45s ease backwards; }
.bk-head h1, .bk-head p { margin: 0; }
.bk-float { width: 64px; height: 64px; display: grid; place-items: center; border: 1px solid #c7d6ea; border-radius: 20px; background: #fff; color: #0b72e7; box-shadow: 0 8px 20px #0b72e71f; animation: bk-float 3s ease-in-out infinite; }
.bk-live { display: inline-flex; align-items: center; gap: 8px; margin-left: auto; padding: 5px 14px; border: 1px solid #c7d6ea; border-radius: 30px; background: #fff; font-size: .75rem; font-weight: 600; color: #0c2d57; }
.bk-live::before { content: ""; width: 9px; height: 9px; border-radius: 50%; background: #1faa59; animation: bk-ping 1.6s ease-out infinite; }
.bk-live.off::before { background: #c0392b; animation: none; }

.bk .bk-services { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; margin-bottom: 14px; }
.bk .bk-services button { position: relative; display: flex; flex-direction: column; align-items: flex-start; gap: 4px; padding: 14px; border: 1px solid #d5e2f3; border-radius: 16px; background: #fff; color: #0c2d57; text-align: left; transition: transform .2s, box-shadow .2s, border-color .2s; animation: bk-up .45s ease calc(var(--i) * 80ms) backwards; }
.bk .bk-services button:hover { transform: translateY(-4px); border-color: #0b72e7; box-shadow: 0 10px 22px #0b72e726; }
.bk .bk-services button[aria-pressed="true"] { border-color: #0b72e7; background: #eef6ff; color: #0c2d57; box-shadow: 0 0 0 2px #0b72e7; }
.bk .bk-services button[aria-pressed="true"]::after { content: "✓"; position: absolute; top: 10px; right: 10px; width: 22px; height: 22px; display: grid; place-items: center; border-radius: 50%; background: #0b72e7; color: #fff; font-size: .75rem; animation: bk-pop .4s ease; }
.bk-services strong { font-size: .85rem; line-height: 1.35; }
.bk-services small { color: #55606e; font-size: .72rem; font-weight: 400; }
.bk-icon { flex: none; width: 44px; height: 44px; display: grid; place-items: center; border-radius: 12px; background: #eef6ff; color: #0b72e7; transition: background .25s, color .25s; }
.bk-services button:hover .bk-icon svg { animation: bk-wiggle .5s ease; }
.bk-services button[aria-pressed="true"] .bk-icon { background: #0b72e7; color: #fff; }

.bk .bk-steps { position: relative; display: grid; grid-template-columns: repeat(3, 1fr); gap: 0; margin: 6px 0 16px; }
.bk-steps::before, .bk-steps::after { content: ""; position: absolute; top: 15px; left: 16.66%; height: 3px; border-radius: 3px; }
.bk-steps::before { width: 66.68%; background: #d5e2f3; }
.bk-steps::after { width: calc(66.68% * var(--progress)); background: #0b72e7; transition: width .5s ease; }
.bk .bk-steps li { flex-direction: column; gap: 4px; text-align: center; }
.bk .bk-steps span { position: relative; z-index: 1; width: 32px; height: 32px; transition: background .3s, transform .3s; }
.bk-steps li[aria-current] span { transform: scale(1.15); box-shadow: 0 0 0 5px #0b72e72b; }

.bk-pick, .bk-form { animation: bk-slide .4s ease backwards; }
.bk .bk-form { margin: 0 auto; box-shadow: 0 14px 34px #0c2d571a; }
.bk-card { box-shadow: 0 10px 28px #0c2d5712; }
.bk-day { position: relative; transition: transform .15s, box-shadow .15s; animation: bk-zoom .3s ease calc(var(--i) * 12ms) backwards; }
.bk-day:hover { transform: translateY(-3px) scale(1.04); box-shadow: 0 6px 14px #0c2d5726; }
.bk-day[aria-pressed="true"]::after { content: ""; position: absolute; inset: -1px; border: 2px solid #0b72e7; border-radius: 10px; animation: bk-ring 1.5s ease-out infinite; }

.bk-side { min-height: 300px; }
.bk-empty { display: flex; flex-direction: column; align-items: center; gap: 14px; padding: 36px 10px; text-align: center; animation: bk-up .4s ease backwards; }
.bk-period { margin-top: 10px; }
.bk-period h3 { display: flex; align-items: center; gap: 8px; margin: 0 0 8px; color: #0c2d57; font: 600 .85rem 'Poppins', sans-serif; }
.bk-period h3 svg { color: #0b72e7; }
.bk-period h3 small { margin-left: auto; color: #6b7685; font-size: .72rem; font-weight: 500; }
.bk .bk-times { grid-template-columns: repeat(auto-fill, minmax(86px, 1fr)); }
.bk-times button { transition: transform .15s, background .15s, color .15s; animation: bk-up .3s ease calc(var(--i) * 35ms) backwards; }
.bk-times button.open:hover { transform: translateY(-3px); background: #eef6ff; }
.bk-times button.open[aria-pressed="true"] { transform: scale(1.07); background: #0b72e7; color: #fff; box-shadow: 0 6px 14px #0b72e759; }
.bk-times button:not(.open):hover { animation: bk-shake .35s ease; }
.bk-times .bk-skeleton { height: 34px; }
.bk-skeleton { min-height: 52px; border-radius: 10px; background: linear-gradient(90deg, #eef2f8 30%, #fafcff 50%, #eef2f8 70%); background-size: 200% 100%; animation: bk-shimmer 1.2s linear infinite; }

.bk-picked { position: sticky; bottom: 12px; z-index: 5; grid-column: 1 / -1; display: flex; flex-wrap: wrap; align-items: center; gap: 14px; padding: 12px 16px; border: 1px solid #0b72e7; border-radius: 16px; background: #fff; box-shadow: 0 12px 30px #0c2d5733; animation: bk-up .35s ease backwards; }
.bk .bk-picked p { flex: 1; min-width: 150px; margin: 0; color: #0c2d57; }
.bk-picked small { display: block; color: #55606e; }
.bk .bk-picked .bk-btn { width: auto; margin: 0; padding-inline: 36px; }
.bk-toast { position: fixed; z-index: 20; top: 16px; left: 50%; translate: -50% 0; display: flex; align-items: flex-start; gap: 12px; width: min(480px, 100% - 24px); padding: 12px 16px; border: 1px solid #e3a59d; border-left: 5px solid #c0392b; border-radius: 12px; background: #fff; color: #8a2a1f; box-shadow: 0 12px 30px #0000002e; animation: bk-drop .4s ease backwards; }
.bk-toast span { flex: 1; }
.bk-toast button { border: 0; background: none; color: inherit; font-size: 20px; line-height: 1; }

.bk-btn { transition: transform .15s, box-shadow .15s; }
.bk-btn:not(:disabled):hover { transform: translateY(-2px); box-shadow: 0 8px 18px #0b72e740; }
.bk-summary div { animation: bk-up .35s ease backwards; }
.bk-summary div:nth-child(2) { animation-delay: 60ms; }
.bk-summary div:nth-child(3) { animation-delay: 120ms; }
.bk-summary div:nth-child(4) { animation-delay: 180ms; }
.bk-summary div:nth-child(5) { animation-delay: 240ms; }
.bk-summary div:nth-child(6) { animation-delay: 300ms; }
.bk-done { position: relative; overflow: hidden; animation: bk-zoom .4s ease backwards; }
.bk .bk-when { padding: 12px; border: 1px dashed #0b72e7; border-radius: 12px; background: #eef6ff; }
.bk .bk-check { display: block; width: 72px; height: 72px; margin: 0 auto 10px; border-radius: 0; background: none; fill: none; stroke: #1e8e4e; stroke-width: 3.5; stroke-linecap: round; stroke-linejoin: round; animation: none; }
.bk-check circle, .bk-check path { stroke-dasharray: 1; animation: bk-draw .6s ease backwards; }
.bk-check path { animation-delay: .5s; }
.bk-confetti i { position: absolute; top: 55px; left: 50%; width: 8px; height: 12px; border-radius: 2px; background: #0b72e7; opacity: 0; transform: rotate(calc(var(--i) * 20deg)); animation: bk-burst 1.2s ease-out .6s; pointer-events: none; }
.bk-confetti i:nth-child(3n) { background: #ffc933; }
.bk-confetti i:nth-child(3n + 1) { background: #1faa59; }

@keyframes bk-up { from { opacity: 0; transform: translateY(14px); } }
@keyframes bk-slide { from { opacity: 0; transform: translateX(28px); } }
@keyframes bk-zoom { from { opacity: 0; transform: scale(.8); } }
@keyframes bk-drop { from { opacity: 0; transform: translateY(-24px); } }
@keyframes bk-float { 50% { transform: translateY(-7px); } }
@keyframes bk-ping { 0% { box-shadow: 0 0 0 0 #1faa5999; } 100% { box-shadow: 0 0 0 8px #1faa5900; } }
@keyframes bk-ring { from { opacity: .9; transform: scale(1); } to { opacity: 0; transform: scale(1.3); } }
@keyframes bk-wiggle { 25% { transform: rotate(-14deg); } 75% { transform: rotate(14deg); } }
@keyframes bk-shake { 25% { transform: translateX(-4px); } 75% { transform: translateX(4px); } }
@keyframes bk-shimmer { to { background-position: -200% 0; } }
@keyframes bk-draw { from { stroke-dashoffset: 1; } }
@keyframes bk-burst { 0% { opacity: 1; translate: 0 0; } 100% { opacity: 0; translate: calc(cos(var(--i) * 20deg) * 190px) calc(sin(var(--i) * 20deg) * 150px + 40px); } }
@media (max-width: 760px) {
  .bk .bk-services { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
  .bk-live { margin-left: 0; }
}
@media (prefers-reduced-motion: reduce) {
  .bk *, .bk *::before, .bk *::after { animation: none !important; transition: none !important; }
  .bk-confetti { display: none; }
}
`;