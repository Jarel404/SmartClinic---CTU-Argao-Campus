import { useEffect, useRef, useState } from "react";
import headerLogo from "../assets/CTU Logo.png";

/* There is no database yet, so every list starts empty and is cleared
   on refresh or log out. Replace these with server data later. */

const PATIENT_TYPES = ["Student", "Teacher", "Worker", "Other"];
const STAFF_STATUS = [
  { label: "Available", tone: "free" },
  { label: "With patient", tone: "busy" },
  { label: "Off duty", tone: "off" },
];

// days: 0 = Sunday ... 6 = Saturday (same hours as the home page)
const INITIAL_SCHEDULE = [
  { label: "Weekdays", days: [1, 2, 3, 4, 5], open: "08:00", close: "17:00" },
  { label: "Weekday evenings", days: [1, 2, 3, 4, 5], open: "18:00", close: "21:00" },
  { label: "Saturday morning", days: [6], open: "08:00", close: "12:00" },
  { label: "Saturday afternoon", days: [6], open: "13:00", close: "17:00" },
];

// The patient's path through the clinic, in order.
const STAGES = [
  { key: "Check-In", label: "Check-In", icon: "queue", tone: "wait", next: "Send to nurse" },
  { key: "With Nurse", label: "With Nurse", icon: "heart", tone: "nurse", next: "Send to doctor" },
  { key: "With Doctor", label: "With Doctor", icon: "steth", tone: "doc", next: "Complete visit" },
  { key: "Done", label: "Done", icon: "check", tone: "done", next: null },
];

const TABS = [
  { key: "dashboard", label: "Overview", icon: "home" },
  { key: "queue", label: "Queue", icon: "queue" },
  { key: "documents", label: "Documents", icon: "file" },
];

const ACTIONS = [
  { label: "Check-in queue", hint: "See who is waiting", icon: "queue", view: "queue" },
  { label: "Add patient", hint: "Register a walk-in", icon: "patient", modal: "patient" },
  { label: "Create documentation", hint: "Write visit notes", icon: "document", modal: "document" },
  { label: "Patient documents", hint: "Browse records", icon: "file", view: "documents" },
  { label: "Manage schedule", hint: "Set clinic hours", icon: "calendar", modal: "schedule" },
  { label: "Create staff account", hint: "Add a team member", icon: "staff", modal: "staff" },
];

const ICONS = {
  home: "M3 11l9-8 9 8M5 10v10h14V10M10 20v-6h4v6",
  queue: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75",
  calendar: "M3 5h18v16H3zM3 9h18M7 2v6M17 2v6",
  patient: "M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4 21a8 8 0 0 1 12-6.9M19 15v6M16 18h6",
  staff: "M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4 21a8 8 0 0 1 16 0M12 15v4M10 17h4",
  document: "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M8 13h8M8 17h8",
  file: "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M8 15l2.5 2.5L16 12",
  heart: "M3 12h4l2-6 4 12 2-6h6",
  steth: "M6 3v6a5 5 0 0 0 10 0V3M11 14v2a5 5 0 0 0 10 0v-2M21 12a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z",
  check: "M4 12.5l5 5L20 6.5",
  search: "M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16ZM21 21l-4.3-4.3",
};

function Icon({ name }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d={ICONS[name]} />
    </svg>
  );
}

const initials = (name) =>
  name.replace(/^Dr\.?\s+/i, "").split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase();

const toMinutes = (time) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

const to12Hour = (time) => {
  const minutes = toMinutes(time);
  const hour = Math.floor(minutes / 60);
  return `${hour % 12 || 12}:${String(minutes % 60).padStart(2, "0")} ${hour < 12 ? "AM" : "PM"}`;
};

// Current time in the Philippines, whatever the computer's time zone is.
function clinicTime(date) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: "Asia/Manila", weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
    }).formatToParts(date).map((part) => [part.type, part.value])
  );
  return {
    day: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(parts.weekday),
    hour: Number(parts.hour),
    minutes: Number(parts.hour) * 60 + Number(parts.minute),
  };
}

// Counts up or down to the new number.
function CountUp({ value }) {
  const [shown, setShown] = useState(0);
  const from = useRef(0);

  useEffect(() => {
    const start = from.current;
    const began = performance.now();
    let frame;
    const tick = (now) => {
      const progress = Math.min(1, Math.max(0, (now - began) / 700));
      const current = Math.round(start + (value - start) * (1 - (1 - progress) ** 3));
      from.current = current;
      setShown(current);
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value]);

  return <>{shown}</>;
}

function Empty({ icon = "search", action, onAction, children }) {
  return (
    <div className="ad-empty">
      <span><Icon name={icon} /></span>
      <p>{children}</p>
      {action && <button type="button" className="ad-btn" onClick={onAction}>{action}</button>}
    </div>
  );
}

export default function AdminDashboard({ currentUser, onLogout }) {
  const [view, setView] = useState("dashboard");
  const [patients, setPatients] = useState([]);
  const [documents, setDocuments] = useState([]);
  const [staff, setStaff] = useState([]);
  const [schedule, setSchedule] = useState(INITIAL_SCHEDULE);
  const [activity, setActivity] = useState([]);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("All");
  const [modal, setModal] = useState(null); // { type, data }
  const [success, setSuccess] = useState("");
  const [formError, setFormError] = useState("");
  const [toast, setToast] = useState(null);
  const [now, setNow] = useState(() => new Date());
  const counter = useRef(0);

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 15000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 2800);
    return () => clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (!modal) return;
    const onKey = (event) => event.key === "Escape" && setModal(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [modal]);

  /* ---------- Who is signed in ---------- */
  const role = currentUser?.role || "staff";
  const roleLabel = role.charAt(0).toUpperCase() + role.slice(1);
  const rawName = currentUser?.name || "";
  const isNumber = /^[\d\s-]*$/.test(rawName); // an ID number is not a name
  const displayName = isNumber ? roleLabel : rawName;

  /* ---------- Clinic hours ---------- */
  const time = clinicTime(now);
  const todaySessions = schedule.filter((session) => session.days.includes(time.day));
  const openSession = todaySessions.find(
    (s) => time.minutes >= toMinutes(s.open) && time.minutes < toMinutes(s.close)
  );
  const nextSession = todaySessions.find((s) => toMinutes(s.open) > time.minutes);
  const statusText = openSession
    ? `Open until ${to12Hour(openSession.close)}`
    : nextSession
      ? `Opens at ${to12Hour(nextSession.open)}`
      : "Closed for today";
  const greeting = time.hour < 12 ? "Good morning" : time.hour < 18 ? "Good afternoon" : "Good evening";
  const dateText = now.toLocaleDateString("en-US", {
    timeZone: "Asia/Manila", weekday: "long", month: "long", day: "numeric",
  });
  const clockText = now.toLocaleTimeString("en-US", { timeZone: "Asia/Manila", hour: "numeric", minute: "2-digit" });

  /* ---------- Lists ---------- */
  const countOf = (key) => patients.filter((p) => p.assigned === key).length;
  const done = countOf("Done");
  const progress = patients.length ? Math.round((done / patients.length) * 100) : 0;
  const search = query.trim().toLowerCase();
  const filteredPatients = patients.filter(
    (p) => (filter === "All" || p.assigned === filter) && `${p.name} ${p.id}`.toLowerCase().includes(search)
  );
  const filteredDocuments = documents.filter((d) =>
    `${d.name} ${d.patientId}`.toLowerCase().includes(search)
  );
  const doctorsOnDuty = staff.filter((m) => m.role === "Doctor" && m.status !== 2).length;
  const nextUp = patients.find((p) => p.assigned === "Check-In");

  /* ---------- Actions ---------- */
  const notify = (text) => {
    counter.current += 1;
    const key = counter.current;
    const stamp = new Date().toLocaleTimeString("en-US", { timeZone: "Asia/Manila", hour: "numeric", minute: "2-digit" });
    setActivity((list) => [{ key, text, stamp }, ...list].slice(0, 6));
    setToast({ key, text });
  };

  const goTo = (next, nextFilter = "All") => {
    setView(next);
    setQuery("");
    setFilter(nextFilter);
    window.scrollTo(0, 0);
  };

  const openModal = (type, data) => {
    setSuccess("");
    setFormError("");
    setModal({ type, data });
  };
  const closeModal = () => setModal(null);

  const moveTo = (patient, stage) => {
    if (patient.assigned === stage) return;
    setPatients((list) => list.map((p) => (p.id === patient.id ? { ...p, assigned: stage } : p)));
    notify(stage === "Done" ? `${patient.name}'s visit is complete` : `${patient.name} moved to ${stage}`);
  };

  const advance = (patient) => {
    const index = STAGES.findIndex((s) => s.key === patient.assigned);
    if (index < STAGES.length - 1) moveTo(patient, STAGES[index + 1].key);
  };

  const savePatient = (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const name = form.get("name").trim();
    if (!name) return setFormError("Enter the patient's full name.");
    const typedId = form.get("id").trim();
    if (typedId && patients.some((p) => p.id === typedId)) {
      return setFormError("That ID number is already in today's queue.");
    }
    counter.current += 1;
    const next = {
      id: typedId || `NEW${counter.current}`,
      name,
      time: form.get("time") ? to12Hour(form.get("time")) : "Walk-In",
      type: form.get("type"),
      phone: form.get("phone").trim(),
      reason: form.get("reason").trim(),
      assigned: form.get("assign"),
    };
    setPatients((list) => [...list, next]); // first come, first served
    setSuccess(`${name} was added to the queue.`);
    notify(`${name} was added to the queue`);
  };

  const saveDocument = (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const name = form.get("name").trim();
    if (!name) return setFormError("Enter the patient's name.");
    const stamp = new Date();
    counter.current += 1;
    setDocuments((list) => [{
      id: `doc-${counter.current}`,
      patientId: (modal.data?.name === name ? modal.data : patients.find((p) => p.name === name))?.id || "",
      name,
      date: stamp.toLocaleDateString("en-US", { timeZone: "Asia/Manila" }),
      time: stamp.toLocaleTimeString("en-US", { timeZone: "Asia/Manila", hour: "numeric", minute: "2-digit" }),
      type: form.get("type"),
      notes: form.get("notes").trim(),
    }, ...list]);
    setSuccess("Documentation was created.");
    notify(`Documentation created for ${name}`);
  };

  const saveSchedule = (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const next = schedule.map((s, i) => ({ ...s, open: form.get(`open${i}`), close: form.get(`close${i}`) }));
    const bad = next.find((s) => !s.open || !s.close || toMinutes(s.close) <= toMinutes(s.open));
    if (bad) return setFormError(`${bad.label}: closing time must be later than opening time.`);
    setSchedule(next);
    setSuccess("Clinic schedule was updated.");
    notify("Clinic schedule was updated");
  };

  const saveStaff = (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const name = form.get("name").trim();
    if (!name) return setFormError("Enter the staff member's name.");
    counter.current += 1;
    const member = { key: counter.current, name, role: form.get("role"), email: form.get("email").trim(), status: 0 };
    setStaff((list) => [...list, member]);
    setSuccess(`${name} was added to the clinic team.`);
    notify(`${name} was added to the clinic team`);
  };

  const changeStatus = (member) =>
    setStaff((list) => list.map((m) =>
      m.key === member.key ? { ...m, status: (m.status + 1) % STAFF_STATUS.length } : m
    ));

  /* ---------- Pieces used in more than one place ---------- */
  const searchBox = (label) => (
    <div className="ad-search">
      <Icon name="search" />
      <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={label} aria-label={label} />
      {query && <button type="button" onClick={() => setQuery("")} aria-label="Clear search">×</button>}
    </div>
  );

  const patientTypes = (selected) => (
    <select name="type" defaultValue={selected}>
      {PATIENT_TYPES.map((type) => <option key={type}>{type}</option>)}
    </select>
  );

  const formEnd = (saveLabel) => (
    <>
      {formError && <p className="ad-error" role="alert">{formError}</p>}
      <div className="ad-form-actions">
        <button type="button" onClick={closeModal}>Cancel</button>
        <button type="submit" className="save">{saveLabel}</button>
      </div>
    </>
  );

  const modalBody = () => {
    if (success) {
      return (
        <div className="ad-success">
          <span><Icon name="check" /></span>
          <h2>{success}</h2>
          {modal.type === "staff" && (
            <p className="ad-muted">This adds them to the team list only. No login account is created yet.</p>
          )}
          <button type="button" className="ad-btn" onClick={closeModal} autoFocus>Done</button>
        </div>
      );
    }

    if (modal.type === "patient") {
      return (
        <>
          <p className="ad-kicker">Patient registration</p><h2>Add patient</h2>
          <form className="ad-form" onSubmit={savePatient} noValidate>
            <label className="wide">Full name<input name="name" placeholder="Enter full name" autoFocus /></label>
            <label>Patient type{patientTypes()}</label>
            <label>ID number<input name="id" placeholder="Enter ID number" /></label>
            <label>Contact number<input name="phone" type="tel" placeholder="Enter contact number" /></label>
            <label>Assign to
              <select name="assign">
                <option value="Check-In">Check-in queue</option>
                <option value="With Nurse">Nurse</option>
                <option value="With Doctor">Doctor</option>
              </select>
            </label>
            <label>Appointment time (optional)<input name="time" type="time" /></label>
            <label>Reason for visit<input name="reason" placeholder="Enter reason for visit" /></label>
            {formEnd("Save")}
          </form>
        </>
      );
    }

    if (modal.type === "document") {
      return (
        <>
          <p className="ad-kicker">Medical record</p><h2>Create documentation</h2>
          <form className="ad-form" onSubmit={saveDocument} noValidate>
            <label>Patient name
              <input name="name" list="ad-names" defaultValue={modal.data?.name || ""} placeholder="Enter patient name" autoFocus />
              <datalist id="ad-names">{patients.map((p) => <option key={p.id} value={p.name} />)}</datalist>
            </label>
            <label>Patient type{patientTypes(modal.data?.type)}</label>
            <label className="wide">Visit notes<textarea name="notes" placeholder="Enter consultation notes" /></label>
            {formEnd("Save")}
          </form>
        </>
      );
    }

    if (modal.type === "schedule") {
      return (
        <>
          <p className="ad-kicker">Clinic operations</p><h2>Manage schedule</h2>
          <form className="ad-form" onSubmit={saveSchedule} noValidate>
            {schedule.map((s, i) => (
              <fieldset key={s.label} className="wide">
                <legend>{s.label}</legend>
                <label>Opens<input type="time" name={`open${i}`} defaultValue={s.open} /></label>
                <label>Closes<input type="time" name={`close${i}`} defaultValue={s.close} /></label>
              </fieldset>
            ))}
            {formEnd("Save")}
          </form>
        </>
      );
    }

    if (modal.type === "staff") {
      return (
        <>
          <p className="ad-kicker">Clinic accounts</p><h2>Create staff account</h2>
          <form className="ad-form" onSubmit={saveStaff}>
            <label className="wide">Full name<input name="name" required placeholder="Enter staff name" autoFocus /></label>
            <label>Staff role<select name="role"><option>Secretary</option><option>Nurse</option><option>Doctor</option></select></label>
            <label>Email address<input name="email" type="email" required placeholder="Enter email address" /></label>
            {formEnd("Create")}
          </form>
        </>
      );
    }

    if (modal.type === "patientInfo") {
      // Read the latest copy so the stage updates while the window is open.
      const patient = patients.find((p) => p.id === modal.data.id);
      const current = STAGES.findIndex((s) => s.key === patient.assigned);
      return (
        <>
          <p className="ad-kicker">Patient details</p>
          <div className="ad-person large">
            <span className="ad-avatar">{initials(patient.name)}</span>
            <div><h2>{patient.name}</h2><small>{patient.id}</small></div>
          </div>
          <ol className="ad-track">
            {STAGES.map((s, i) => (
              <li key={s.key} className={i < current ? "past" : i === current ? "now" : ""}>
                <button type="button" onClick={() => moveTo(patient, s.key)} aria-current={i === current ? "step" : undefined}>
                  <span><Icon name={i < current ? "check" : s.icon} /></span>{s.label}
                </button>
              </li>
            ))}
          </ol>
          <dl className="ad-details">
            <div><dt>Patient type</dt><dd>{patient.type}</dd></div>
            <div><dt>Visit time</dt><dd>{patient.time}</dd></div>
            <div><dt>Contact number</dt><dd>{patient.phone || "Not provided"}</dd></div>
            <div><dt>Reason for visit</dt><dd>{patient.reason || "Not provided"}</dd></div>
          </dl>
          <div className="ad-form-actions">
            <button type="button" onClick={() => openModal("document", patient)}>Write notes</button>
            <button type="button" className="save" disabled={!STAGES[current].next} onClick={() => advance(patient)}>
              {STAGES[current].next || "Visit complete"}
            </button>
          </div>
        </>
      );
    }

    const doc = modal.data;
    return (
      <>
        <p className="ad-kicker">Patient record</p>
        <div className="ad-person large">
          <span className="ad-avatar">{initials(doc.name)}</span>
          <div><h2>{doc.name}</h2><small>{doc.date} · {doc.time}</small></div>
        </div>
        <dl className="ad-details"><div><dt>Patient type</dt><dd>{doc.type}</dd></div></dl>
        <h3>Visit notes</h3>
        <p className="ad-notes">{doc.notes || "No notes were recorded for this document."}</p>
        <button type="button" className="ad-btn" onClick={closeModal}>Close</button>
      </>
    );
  };

  const modalNames = {
    patient: "Add patient", document: "Create documentation", schedule: "Manage schedule",
    staff: "Create staff account", patientInfo: "Patient details", documentView: "Document",
  };

  return (
    <div className="ad" id="admin-dashboard">
      <style>{css}</style>

      <header className="ad-nav">
        <div className="ad-wrap ad-nav-row">
          <button type="button" className="ad-logo" onClick={() => goTo("dashboard")}>
            <img src={headerLogo} alt="" />
            <span><strong>Smart<em>Clinic</em></strong><small>Kahimsug Clinic</small></span>
          </button>

          <nav className="ad-tabs" aria-label="Dashboard sections">
            <i style={{ transform: `translateX(${TABS.findIndex((t) => t.key === view) * 100}%)` }} />
            {TABS.map((tab) => (
              <button key={tab.key} type="button" aria-current={view === tab.key ? "page" : undefined} onClick={() => goTo(tab.key)}>
                <Icon name={tab.icon} /><span>{tab.label}</span>
              </button>
            ))}
          </nav>

          <div className="ad-user">
            <span className="ad-avatar">{displayName.charAt(0).toUpperCase()}</span>
            <div><strong>{displayName}</strong><small>{isNumber && rawName ? `ID ${rawName}` : roleLabel}</small></div>
            <button type="button" className="ad-logout" onClick={onLogout}>Log out</button>
          </div>
        </div>
      </header>

      <main className="ad-wrap ad-main">
        {view === "dashboard" && (
          <div className="ad-view" key="dashboard">
            <section className="ad-hero">
              <div>
                <span className={openSession ? "ad-badge" : "ad-badge closed"}>{statusText}</span>
                <h1>{greeting}, {displayName}</h1>
                <p>{nextUp
                  ? `Next in line: ${nextUp.name}`
                  : patients.length ? "Nobody is waiting at check-in." : "No patients yet. Add your first walk-in to start the queue."}</p>
                <button type="button" className="ad-hero-btn"
                  onClick={() => (nextUp ? advance(nextUp) : openModal("patient"))}>
                  {nextUp ? "Send to nurse →" : "+ Add patient"}
                </button>
              </div>
              <div className="ad-clock">
                <strong>{clockText}</strong>
                <span>{dateText}</span>
              </div>
              <svg className="ad-pulse" viewBox="0 0 1100 48" preserveAspectRatio="none" aria-hidden="true">
                <path pathLength="100" d="M0 34H480L505 18L530 42L562 4L596 45L620 34H1100" />
              </svg>
            </section>

            <section className="ad-flow" aria-label="Patient flow today">
              {STAGES.map((stage, i) => {
                const inStage = patients.filter((p) => p.assigned === stage.key);
                return (
                  <button type="button" key={stage.key} className={`ad-stage ${stage.tone}`} style={{ "--i": i }}
                    onClick={() => goTo("queue", stage.key)}>
                    <span className="ad-icon"><Icon name={stage.icon} /></span>
                    <strong><CountUp value={inStage.length} /></strong>
                    <span className="ad-stage-name">{stage.label}</span>
                    <span className="ad-faces">
                      {inStage.slice(0, 3).map((p) => <b key={p.id} title={p.name}>{initials(p.name)}</b>)}
                      {inStage.length > 3 && <b>+{inStage.length - 3}</b>}
                      {inStage.length === 0 && <small>No one yet</small>}
                    </span>
                  </button>
                );
              })}
            </section>

            <div className="ad-meter-card">
              <div><strong>Visits completed</strong><span>{done} of {patients.length}</span></div>
              <div className="ad-meter" role="progressbar" aria-label="Visits completed" aria-valuemin="0" aria-valuemax="100" aria-valuenow={progress}>
                <i style={{ width: `${progress}%` }} />
              </div>
            </div>

            <div className="ad-grid">
              <section className="ad-card" style={{ "--i": 1 }}>
                <h2>Quick actions</h2>
                <div className="ad-actions">
                  {ACTIONS.map((action) => (
                    <button type="button" key={action.label}
                      onClick={() => (action.view ? goTo(action.view) : openModal(action.modal))}>
                      <span className="ad-icon"><Icon name={action.icon} /></span>
                      <span><strong>{action.label}</strong><small>{action.hint}</small></span>
                      <b aria-hidden="true">→</b>
                    </button>
                  ))}
                </div>
              </section>

              <section className="ad-card" style={{ "--i": 2 }}>
                <div className="ad-card-head">
                  <h2>Clinic team</h2>
                  <span className="ad-chip">{doctorsOnDuty} {doctorsOnDuty === 1 ? "doctor" : "doctors"} on duty</span>
                </div>
                {staff.length === 0 ? (
                  <div className="ad-empty small">
                    <span><Icon name="staff" /></span>
                    <p>No staff added yet.</p>
                    <button type="button" className="ad-link" onClick={() => openModal("staff")}>+ Add staff</button>
                  </div>
                ) : (
                  <>
                    <ul className="ad-team">
                      {staff.map((member) => (
                        <li key={member.key} className="ad-person">
                          <span className="ad-avatar soft">{initials(member.name)}</span>
                          <div><strong>{member.name}</strong><small>{member.role} · {member.email}</small></div>
                          <button type="button" className={`ad-chip ${STAFF_STATUS[member.status].tone}`}
                            onClick={() => changeStatus(member)} title="Change status">
                            {STAFF_STATUS[member.status].label}
                          </button>
                        </li>
                      ))}
                    </ul>
                    <p className="ad-muted ad-tip">Tap a status to change it.</p>
                  </>
                )}
              </section>

              <section className="ad-card" style={{ "--i": 3 }}>
                <h2>Recent activity</h2>
                {activity.length === 0 ? (
                  <p className="ad-muted">Actions you take will appear here.</p>
                ) : (
                  <ul className="ad-feed">
                    {activity.map((item) => (
                      <li key={item.key}><span>{item.text}</span><small>{item.stamp}</small></li>
                    ))}
                  </ul>
                )}
              </section>

              <section className="ad-card" style={{ "--i": 4 }}>
                <div className="ad-card-head">
                  <h2>Today's hours</h2>
                  <button type="button" className="ad-link" onClick={() => openModal("schedule")}>Edit</button>
                </div>
                {todaySessions.length === 0 ? (
                  <p className="ad-muted">The clinic has no scheduled hours today.</p>
                ) : (
                  <ul className="ad-hours">
                    {todaySessions.map((s) => (
                      <li key={s.label} className={s === openSession ? "now" : ""}>
                        <span>{s.label}</span><strong>{to12Hour(s.open)} to {to12Hour(s.close)}</strong>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>
          </div>
        )}

        {view === "queue" && (
          <section className="ad-view ad-card ad-panel" key="queue">
            <div className="ad-heading">
              <div><p className="ad-kicker">Patient queue</p><h1>Today's patients</h1></div>
              <button type="button" className="ad-btn" onClick={() => openModal("patient")}>+ Add patient</button>
            </div>
            {searchBox("Search by ID or name")}
            <div className="ad-filters" role="group" aria-label="Filter by stage">
              {["All", ...STAGES.map((s) => s.key)].map((key) => (
                <button type="button" key={key} aria-pressed={filter === key} onClick={() => setFilter(key)}>
                  {key} <b>{key === "All" ? patients.length : countOf(key)}</b>
                </button>
              ))}
            </div>
            {filteredPatients.length === 0 ? (
              patients.length === 0 ? (
                <Empty icon="queue" action="+ Add patient" onAction={() => openModal("patient")}>The queue is empty.</Empty>
              ) : (
                <Empty>No patients match this view.</Empty>
              )
            ) : (
              <ul className="ad-list">
                {filteredPatients.map((patient, i) => {
                  const stage = STAGES.find((s) => s.key === patient.assigned);
                  return (
                    // The key changes with the stage so the row animates when it moves.
                    <li key={`${patient.id}-${patient.assigned}`} className="ad-row" style={{ "--i": i }}>
                      <button type="button" className="ad-person" onClick={() => openModal("patientInfo", patient)}>
                        <span className="ad-avatar soft">{initials(patient.name)}</span>
                        <span><strong>{patient.name}</strong><small>{patient.id} · {patient.type} · {patient.time}</small></span>
                      </button>
                      <span className={`ad-status ${stage.tone}`}><Icon name={stage.icon} />{stage.label}</span>
                      {stage.next ? (
                        <button type="button" className="ad-next" onClick={() => advance(patient)}>{stage.next} →</button>
                      ) : (
                        <span className="ad-muted ad-next-done">Completed</span>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        )}

        {view === "documents" && (
          <section className="ad-view ad-card ad-panel" key="documents">
            <div className="ad-heading">
              <div><p className="ad-kicker">Medical records</p><h1>Documents</h1></div>
              <button type="button" className="ad-btn" onClick={() => openModal("document")}>+ Create document</button>
            </div>
            {searchBox("Search by ID or name")}
            {filteredDocuments.length === 0 ? (
              documents.length === 0 ? (
                <Empty icon="document" action="+ Create document" onAction={() => openModal("document")}>No documents yet.</Empty>
              ) : (
                <Empty>No documents match your search.</Empty>
              )
            ) : (
              <ul className="ad-docs">
                {filteredDocuments.map((doc, i) => (
                  <li key={doc.id} style={{ "--i": i }}>
                    <button type="button" onClick={() => openModal("documentView", doc)}>
                      <span className="ad-icon"><Icon name="document" /></span>
                      <strong>{doc.name}</strong>
                      <small>{doc.date} · {doc.time}</small>
                      <span className="ad-chip">{doc.type}</span>
                      <b>View →</b>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        <p className="ad-note">No database yet: anything entered here clears when you refresh or log out.</p>
      </main>

      {modal && (
        <div className="ad-backdrop" role="presentation" onMouseDown={(e) => e.target === e.currentTarget && closeModal()}>
          <section className="ad-modal" role="dialog" aria-modal="true" aria-label={modalNames[modal.type]} key={modal.type}>
            <button type="button" className="ad-close" aria-label="Close" onClick={closeModal}>×</button>
            {modalBody()}
          </section>
        </div>
      )}

      <div aria-live="polite">
        {toast && !modal && <div className="ad-toast" key={toast.key}><Icon name="check" />{toast.text}</div>}
      </div>
    </div>
  );
}

const css = `
@import url('https://fonts.googleapis.com/css2?family=Poppins:wght@400;500;600;700&display=swap');
body { margin: 0; }
#root { width: 100%; max-width: none; margin: 0; padding: 0; border: 0; }

.ad { --navy:#0c2d57; --blue:#0b72e7; --blue-text:#0867c9; --gold:#f2a900; --green:#1e8e4e; --line:#dde6f1; --muted:#55606e; --soft:#eef6ff;
  width:100%; min-height:100vh; text-align:left; color:#1b1d21; color-scheme:light; letter-spacing:normal;
  background:radial-gradient(circle at 8% 0%, #dcebff, transparent 38%), radial-gradient(circle at 96% 30%, #e4f5ff, transparent 34%), #f5f8fd;
  font:400 14px/1.6 'Poppins', system-ui, sans-serif; }
.ad *, .ad *::before, .ad *::after { box-sizing:border-box; }
.ad h1, .ad h2, .ad h3 { margin:0; color:var(--navy); font-family:inherit; font-weight:600; line-height:1.3; letter-spacing:normal; }
.ad h1 { font-size:1.55rem; font-weight:700; }
.ad h2 { font-size:1.05rem; }
.ad h3 { font-size:.9rem; }
.ad p { margin:0; }
.ad ul, .ad ol { margin:0; padding:0; list-style:none; }
.ad button { font-family:inherit; font-size:inherit; line-height:inherit; letter-spacing:inherit; color:inherit; cursor:pointer; }
.ad button:disabled { opacity:.5; cursor:not-allowed; }
.ad button:focus-visible { outline:3px solid var(--gold); outline-offset:2px; }
.ad small { font-size:.76rem; color:var(--muted); }
.ad svg { width:22px; height:22px; flex:none; fill:none; stroke:currentColor; stroke-width:1.8; stroke-linecap:round; stroke-linejoin:round; }
.ad-wrap { width:min(1120px, 100% - 32px); margin-inline:auto; }
.ad-muted { color:var(--muted); font-size:.82rem; }
.ad-kicker { color:var(--muted); font-size:.72rem; font-weight:600; text-transform:uppercase; letter-spacing:.08em; }

/* Header */
.ad-nav { position:sticky; top:0; z-index:20; background:#fff; border-bottom:1px solid var(--line); }
.ad-nav-row { min-height:72px; display:flex; align-items:center; justify-content:space-between; gap:16px; }
.ad .ad-logo { display:flex; align-items:center; gap:10px; padding:0; border:0; background:none; text-align:left; }
.ad-logo img { width:52px; height:52px; object-fit:contain; }
.ad-logo > span { display:flex; flex-direction:column; padding-left:12px; border-left:2px solid var(--line); line-height:1.15; }
.ad-logo strong { font-size:1.35rem; color:var(--navy); }
.ad-logo em { color:#d89b00; font-style:normal; }
.ad .ad-logo small { font-size:.78rem; font-weight:600; color:var(--navy); }
.ad-tabs { position:relative; display:grid; grid-template-columns:repeat(3, 128px); padding:4px; border:1px solid var(--line); border-radius:30px; background:#fff; }
.ad-tabs i { position:absolute; top:4px; bottom:4px; left:4px; width:128px; border-radius:30px; background:var(--blue); transition:transform .35s cubic-bezier(.4,1.3,.5,1); }
.ad .ad-tabs button { position:relative; display:flex; align-items:center; justify-content:center; gap:7px; padding:7px 0; border:0; border-radius:30px; background:none; color:var(--navy); font-size:.82rem; font-weight:600; transition:color .25s; }
.ad .ad-tabs button[aria-current] { color:#fff; }
.ad-tabs svg { width:17px; height:17px; }
.ad-user { display:flex; align-items:center; gap:10px; }
.ad-user > div { display:flex; flex-direction:column; line-height:1.35; }
.ad-user strong { color:var(--navy); font-size:.85rem; }
.ad-avatar { flex:none; width:40px; height:40px; display:grid; place-items:center; border-radius:50%; background:var(--navy); color:#fff; font-size:.8rem; font-weight:700; }
.ad-avatar.soft { background:var(--soft); color:var(--blue-text); }
.ad .ad-logout { padding:6px 14px; border:1px solid #efb2a8; border-radius:8px; background:#fff; color:#b3261e; font-size:.8rem; font-weight:600; }
.ad .ad-logout:hover { background:#fdf0ee; }

.ad-main { padding:22px 0 32px; }
.ad-view { animation:ad-up .4s ease backwards; }

/* Welcome banner */
.ad-hero { position:relative; display:flex; justify-content:space-between; gap:20px; overflow:hidden; padding:26px 28px 52px; border-radius:20px; background:linear-gradient(120deg, #0c2d57, #0b72e7); color:#fff; }
.ad .ad-hero h1 { margin:10px 0 2px; color:#fff; font-size:clamp(1.4rem, 3vw, 2rem); }
.ad-hero > div { position:relative; z-index:1; }
.ad-badge { display:inline-flex; align-items:center; gap:9px; padding:4px 14px; border-radius:30px; background:#fff; color:#14663a; font-size:.78rem; font-weight:700; }
.ad-badge::before { content:""; width:9px; height:9px; border-radius:50%; background:#1faa59; animation:ad-ping 1.6s ease-out infinite; }
.ad-badge.closed { color:#8a2a1f; }
.ad-badge.closed::before { background:#c0392b; animation:none; }
.ad .ad-hero-btn { margin-top:12px; padding:8px 18px; border:0; border-radius:10px; background:#ffc933; color:#3b2a00; font-weight:700; font-size:.82rem; transition:transform .2s, box-shadow .2s; }
.ad .ad-hero-btn:hover { transform:translateY(-2px); box-shadow:0 8px 18px #0004; }
.ad-clock { display:flex; flex-direction:column; align-items:flex-end; text-align:right; }
.ad-clock strong { font-size:2rem; line-height:1.2; }
.ad-clock span { font-size:.82rem; opacity:.9; }
.ad .ad-pulse { position:absolute; left:0; bottom:4px; width:100%; height:48px; }
.ad-pulse path { stroke:#ffc933; stroke-width:2.5; stroke-linejoin:miter; opacity:.9; animation:ad-draw 3.5s linear infinite; }

/* Patient flow */
.ad-flow { display:grid; grid-template-columns:repeat(4, minmax(0, 1fr)); gap:28px; margin-top:18px; }
.ad .ad-stage { --tone:var(--blue); position:relative; display:grid; grid-template-columns:auto 1fr; column-gap:12px; align-items:center; padding:16px; border:1px solid var(--line); border-radius:16px; background:#fff; text-align:left; transition:transform .25s, border-color .25s, box-shadow .25s; animation:ad-up .45s ease backwards; animation-delay:calc(var(--i) * 80ms); }
.ad .ad-stage:hover { transform:translateY(-4px); border-color:var(--tone); box-shadow:0 10px 22px #0b72e71f; }
.ad .ad-stage.wait { --tone:#b87d00; } .ad .ad-stage.nurse { --tone:#0b72e7; } .ad .ad-stage.doc { --tone:#0c2d57; } .ad .ad-stage.done { --tone:#1e8e4e; }
.ad-stage:not(:last-child)::after { content:""; position:absolute; top:50%; right:-27px; width:26px; height:2px; background:repeating-linear-gradient(90deg, #8fb8ea 0 6px, transparent 6px 12px); animation:ad-march .8s linear infinite; }
.ad-stage > .ad-icon { grid-row:span 2; color:var(--tone); }
.ad-stage > strong { font-size:1.9rem; line-height:1.1; color:var(--navy); }
.ad-stage-name { color:var(--muted); font-size:.8rem; font-weight:600; }
.ad-faces { grid-column:1 / -1; display:flex; align-items:center; min-height:30px; margin-top:12px; padding-left:6px; }
.ad-faces b { width:30px; height:30px; display:grid; place-items:center; margin-left:-6px; border:2px solid #fff; border-radius:50%; background:var(--soft); color:var(--navy); font-size:.62rem; animation:ad-pop .35s ease backwards; }
.ad-faces small { margin-left:-6px; }
.ad-icon { flex:none; width:44px; height:44px; display:grid; place-items:center; border-radius:12px; background:var(--soft); color:var(--blue); transition:background .25s, color .25s; }

.ad-meter-card { margin-top:14px; padding:14px 18px; border:1px solid var(--line); border-radius:14px; background:#fff; }
.ad-meter-card > div:first-child { display:flex; justify-content:space-between; margin-bottom:8px; font-size:.82rem; color:var(--navy); }
.ad-meter { height:8px; overflow:hidden; border-radius:8px; background:#d9f0e2; }
.ad-meter i { display:block; height:100%; border-radius:8px; background:var(--green); transition:width .7s cubic-bezier(.4,1,.5,1); }

/* Cards */
.ad-grid { display:grid; grid-template-columns:minmax(0, 1.55fr) minmax(0, 1fr); gap:14px; margin-top:14px; align-items:start; }
.ad-card { padding:20px; border:1px solid var(--line); border-radius:16px; background:#fff; }
.ad-grid .ad-card { animation:ad-up .45s ease backwards; animation-delay:calc(var(--i) * 90ms); }
.ad-card > h2 { margin-bottom:14px; }
.ad-card-head { display:flex; align-items:center; justify-content:space-between; margin-bottom:12px; }
.ad .ad-link { padding:0; border:0; background:none; color:var(--blue-text); font-weight:600; font-size:.82rem; }
.ad-actions { display:grid; grid-template-columns:1fr 1fr; gap:10px; }
.ad .ad-actions button { display:flex; align-items:center; gap:12px; padding:12px; border:1px solid var(--line); border-radius:14px; background:#fff; text-align:left; transition:transform .25s, border-color .25s, box-shadow .25s; }
.ad .ad-actions button:hover { transform:translateY(-3px); border-color:var(--blue); box-shadow:0 10px 22px #0b72e71f; }
.ad-actions button:hover .ad-icon { background:var(--blue); color:#fff; }
.ad-actions button:hover svg { animation:ad-wiggle .5s ease; }
.ad-actions button > span:nth-child(2) { flex:1; display:flex; flex-direction:column; line-height:1.35; }
.ad-actions strong { color:var(--navy); font-size:.84rem; }
.ad-actions b { color:var(--blue); opacity:0; transform:translateX(-6px); transition:.25s; }
.ad-actions button:hover b, .ad-actions button:focus-visible b { opacity:1; transform:none; }

.ad-person { display:flex; align-items:center; gap:10px; min-width:0; }
.ad-person > div, .ad-person > span:nth-child(2) { flex:1; min-width:0; display:flex; flex-direction:column; line-height:1.4; overflow-wrap:anywhere; }
.ad-person strong { color:var(--navy); font-size:.86rem; }
.ad-team li + li { margin-top:12px; }
.ad-chip { padding:2px 10px; border-radius:20px; background:var(--soft); color:var(--navy); font-size:.7rem; font-weight:600; white-space:nowrap; }
.ad-chip.free { background:#e4f7ec; color:#14663a; }
.ad-chip.busy { background:#fff2cc; color:#7a5200; }
.ad-chip.off { background:#eef0f3; color:#55606e; }
.ad .ad-team button.ad-chip { border:0; font-size:.7rem; transition:transform .2s; }
.ad .ad-team button.ad-chip.free { color:#14663a; }
.ad .ad-team button.ad-chip.busy { color:#7a5200; }
.ad .ad-team button.ad-chip.off { color:#55606e; }
.ad .ad-team button.ad-chip:hover { transform:scale(1.08); }
.ad .ad-tip { margin-top:12px; font-size:.72rem; }
.ad-feed li { display:flex; justify-content:space-between; gap:12px; padding:8px 0 8px 14px; border-left:2px solid #b9d4f5; font-size:.8rem; animation:ad-slide .35s ease backwards; }
.ad-feed small { white-space:nowrap; }
.ad-hours li { display:flex; flex-wrap:wrap; justify-content:space-between; gap:4px 12px; padding:9px 12px; border:1px solid var(--line); border-radius:10px; font-size:.8rem; }
.ad-hours li + li { margin-top:8px; }
.ad-hours li.now { border-color:var(--blue); background:var(--soft); }
.ad-hours strong { color:var(--navy); }

/* Queue and documents */
.ad-panel { min-height:520px; }
.ad-heading { display:flex; flex-wrap:wrap; align-items:flex-end; justify-content:space-between; gap:12px; margin-bottom:16px; }
.ad .ad-btn { padding:9px 20px; border:1px solid var(--blue); border-radius:10px; background:var(--blue); color:#fff; font-weight:600; font-size:.84rem; transition:transform .2s, box-shadow .2s; }
.ad .ad-btn:hover { transform:translateY(-2px); box-shadow:0 8px 18px #0b72e740; }
.ad-search { display:flex; align-items:center; gap:8px; padding:0 16px; margin-bottom:12px; border:1.5px solid #c7d6ea; border-radius:30px; color:var(--muted); transition:border-color .2s, box-shadow .2s; }
.ad-search:focus-within { border-color:var(--blue); box-shadow:0 0 0 3px #0b72e733; }
.ad-search svg { width:18px; height:18px; }
.ad-search input { flex:1; min-width:0; height:44px; border:0; outline:0; background:none; color:#1b1d21; font:inherit; }
.ad .ad-search button { border:0; background:none; font-size:20px; color:var(--muted); }
.ad-filters { display:flex; flex-wrap:wrap; gap:8px; margin-bottom:14px; }
.ad .ad-filters button { padding:5px 8px 5px 14px; border:1px solid #c7d6ea; border-radius:30px; background:#fff; color:var(--navy); font-size:.78rem; font-weight:600; transition:background .2s, color .2s; }
.ad-filters b { display:inline-block; min-width:22px; margin-left:4px; padding:0 6px; border-radius:20px; background:var(--soft); color:var(--navy); font-size:.7rem; text-align:center; }
.ad .ad-filters button[aria-pressed="true"] { background:var(--blue); border-color:var(--blue); color:#fff; }
.ad-row { display:grid; grid-template-columns:minmax(0, 1fr) 130px 160px; align-items:center; gap:12px; padding:10px 12px; border:1px solid var(--line); border-radius:14px; background:#fff; animation:ad-slide .35s ease backwards; animation-delay:calc(var(--i) * 50ms); transition:border-color .2s, box-shadow .2s; }
.ad-row + .ad-row { margin-top:8px; }
.ad-row:hover { border-color:var(--blue); box-shadow:0 6px 16px #0b72e71a; }
.ad .ad-row .ad-person { padding:0; border:0; background:none; text-align:left; }
.ad-status { justify-self:start; display:inline-flex; align-items:center; gap:6px; padding:4px 12px; border:1px solid; border-radius:30px; font-size:.72rem; font-weight:600; }
.ad .ad-status svg { width:14px; height:14px; }
.ad-status.wait { border-color:#edcb75; background:#fff6dc; color:#7a5200; }
.ad-status.nurse { border-color:#a9cdf6; background:var(--soft); color:#075bb0; }
.ad-status.doc { border-color:#0c2d57; background:#0c2d57; color:#fff; }
.ad-status.done { border-color:#9edcb6; background:#e9f8ef; color:#14663a; }
.ad .ad-next { padding:7px 10px; border:1px solid var(--blue); border-radius:8px; background:#fff; color:var(--blue-text); font-size:.76rem; font-weight:600; transition:background .2s, color .2s; }
.ad .ad-next:hover { background:var(--blue); color:#fff; }
.ad-next-done { text-align:center; }
.ad-docs { display:grid; grid-template-columns:repeat(auto-fill, minmax(220px, 1fr)); gap:12px; }
.ad-docs li { display:flex; animation:ad-up .4s ease backwards; animation-delay:calc(var(--i) * 60ms); }
.ad .ad-docs button { width:100%; display:flex; flex-direction:column; align-items:flex-start; gap:4px; padding:16px; border:1px solid var(--line); border-radius:16px; background:#fff; text-align:left; transition:transform .25s, border-color .25s, box-shadow .25s; }
.ad .ad-docs button:hover { transform:translateY(-4px); border-color:var(--blue); box-shadow:0 10px 22px #0b72e726; }
.ad-docs strong { margin-top:6px; color:var(--navy); }
.ad-docs b { align-self:flex-end; color:var(--blue-text); font-size:.8rem; }
.ad-empty { padding:48px 16px; text-align:center; color:var(--muted); }
.ad-empty span { width:64px; height:64px; display:grid; place-items:center; margin:0 auto 10px; border:1px solid var(--line); border-radius:20px; color:var(--blue); animation:ad-float 3s ease-in-out infinite; }
.ad-empty p { margin-bottom:12px; }
.ad-empty.small { padding:10px 0; }
.ad-empty.small span { width:52px; height:52px; border-radius:16px; }
.ad-empty.small p { margin-bottom:4px; font-size:.82rem; }
.ad .ad-note { margin-top:18px; text-align:center; color:var(--muted); font-size:.74rem; }

/* Pop-up windows */
.ad-backdrop { position:fixed; inset:0; z-index:100; display:grid; place-items:center; padding:16px; background:rgba(12,45,87,.5); animation:ad-fade .2s ease; }
.ad-modal { position:relative; width:min(540px, 100%); max-height:calc(100vh - 32px); overflow-y:auto; padding:26px; border-radius:20px; background:#fff; box-shadow:0 24px 60px #0c2d5740; animation:ad-pop .3s ease; }
.ad-modal h2 { margin-bottom:16px; font-size:1.25rem; }
.ad .ad-close { position:absolute; top:12px; right:12px; width:34px; height:34px; border:0; border-radius:50%; background:var(--soft); color:var(--navy); font-size:22px; line-height:1; transition:transform .25s; }
.ad .ad-close:hover { transform:rotate(90deg); }
.ad-form { display:grid; grid-template-columns:1fr 1fr; gap:12px; }
.ad-form .wide, .ad-form .ad-error, .ad-form-actions { grid-column:1 / -1; }
.ad-form label { display:grid; gap:5px; align-content:start; color:var(--navy); font-size:.76rem; font-weight:600; }
.ad-form input, .ad-form select, .ad-form textarea { width:100%; min-width:0; height:42px; padding:0 12px; border:1.5px solid #c7d6ea; border-radius:8px; background:#fff; color:#1b1d21; font:400 .86rem 'Poppins', system-ui, sans-serif; }
.ad-form textarea { height:100px; padding-top:10px; resize:vertical; }
.ad-form input:focus, .ad-form select:focus, .ad-form textarea:focus { outline:none; border-color:var(--blue); box-shadow:0 0 0 3px #0b72e733; }
.ad-form fieldset { display:grid; grid-template-columns:1fr 1fr; gap:10px; margin:0; padding:8px 12px 12px; border:1px solid var(--line); border-radius:12px; }
.ad-form legend { padding:0 6px; color:var(--navy); font-size:.8rem; font-weight:700; }
.ad .ad-error { padding:9px 12px; border-left:3px solid #c0392b; border-radius:6px; background:#fdf0ee; color:#8a2a1f; font-size:.8rem; animation:ad-shake .35s ease; }
.ad-form-actions { display:grid; grid-template-columns:1fr 1fr; gap:10px; margin-top:6px; }
.ad .ad-form-actions button { min-height:42px; border:1px solid #c7d6ea; border-radius:10px; background:#fff; color:var(--navy); font-weight:600; font-size:.84rem; }
.ad .ad-form-actions .save { border-color:var(--blue); background:var(--blue); color:#fff; }
.ad-success { min-height:260px; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:16px; text-align:center; }
.ad-success span { width:68px; height:68px; display:grid; place-items:center; border-radius:50%; background:var(--green); color:#fff; animation:ad-pop .5s ease; }
.ad .ad-success svg { width:36px; height:36px; stroke-width:3; }
.ad .ad-success h2 { margin:0; max-width:360px; }
.ad-person.large { margin:6px 0 16px; }
.ad-person.large .ad-avatar { width:52px; height:52px; font-size:1rem; }
.ad .ad-person.large h2 { margin:0; }
.ad .ad-track { display:grid; grid-template-columns:repeat(4, 1fr); margin-bottom:16px; }
.ad-track li { position:relative; display:flex; justify-content:center; }
.ad-track li:not(:first-child)::before { content:""; position:absolute; top:17px; right:50%; width:100%; height:3px; background:var(--line); transition:background .3s; }
.ad-track li.past::before, .ad-track li.now::before { background:var(--blue); }
.ad .ad-track button { position:relative; z-index:1; display:flex; flex-direction:column; align-items:center; gap:5px; padding:0; border:0; background:none; color:var(--muted); font-size:.7rem; font-weight:600; }
.ad-track span { width:36px; height:36px; display:grid; place-items:center; border:2px solid var(--line); border-radius:50%; background:#fff; transition:.3s; }
.ad .ad-track svg { width:18px; height:18px; }
.ad-track .past span { border-color:var(--blue); color:var(--blue); }
.ad-track .now span { border-color:var(--blue); background:var(--blue); color:#fff; transform:scale(1.12); }
.ad .ad-track .now button { color:var(--navy); }
.ad-details { margin:0 0 16px; }
.ad-details div { display:flex; justify-content:space-between; gap:16px; padding:8px 0; border-bottom:1px solid #e6edf6; font-size:.84rem; }
.ad-details dt { color:var(--muted); }
.ad-details dd { margin:0; font-weight:600; text-align:right; overflow-wrap:anywhere; }
.ad .ad-notes { margin:6px 0 16px; padding:12px 14px; border-radius:10px; background:#f3f7fc; white-space:pre-wrap; overflow-wrap:anywhere; }
.ad-toast { position:fixed; left:50%; bottom:20px; z-index:90; width:max-content; max-width:calc(100% - 32px); display:flex; align-items:center; gap:10px; padding:11px 18px; border-radius:12px; background:var(--navy); color:#fff; font-size:.82rem; font-weight:600; box-shadow:0 12px 30px #0c2d5750; transform:translateX(-50%); animation:ad-toast .35s ease backwards; }
.ad .ad-toast svg { color:#ffc933; stroke-width:3; }

@keyframes ad-up { from { opacity:0; transform:translateY(14px); } }
@keyframes ad-slide { from { opacity:0; transform:translateX(-16px); } }
@keyframes ad-fade { from { opacity:0; } }
@keyframes ad-pop { from { opacity:0; transform:scale(.85); } 70% { transform:scale(1.04); } }
@keyframes ad-toast { from { opacity:0; transform:translate(-50%, 20px); } }
@keyframes ad-draw { 0% { stroke-dasharray:100; stroke-dashoffset:100; } 70%, 85% { stroke-dasharray:100; stroke-dashoffset:0; } 100% { stroke-dasharray:100; stroke-dashoffset:-100; } }
@keyframes ad-march { to { background-position:12px 0; } }
@keyframes ad-ping { 0% { box-shadow:0 0 0 0 #1faa5980; } 100% { box-shadow:0 0 0 9px #1faa5900; } }
@keyframes ad-wiggle { 25% { transform:rotate(-12deg); } 60% { transform:rotate(10deg); } }
@keyframes ad-float { 50% { transform:translateY(-6px); } }
@keyframes ad-shake { 25% { transform:translateX(-6px); } 75% { transform:translateX(6px); } }

@media (max-width:1000px) {
  .ad-nav-row { flex-wrap:wrap; padding:10px 0; }
  .ad-tabs { order:3; width:100%; grid-template-columns:repeat(3, 1fr); }
  .ad-tabs i { width:calc((100% - 8px) / 3); }
  .ad-flow { grid-template-columns:repeat(2, minmax(0, 1fr)); gap:12px; }
  .ad-stage::after { display:none; }
  .ad-grid { grid-template-columns:minmax(0, 1fr); }
}
@media (max-width:620px) {
  .ad-logo img { width:42px; height:42px; }
  .ad-logo strong { font-size:1.1rem; }
  .ad-user > div, .ad-user .ad-avatar { display:none; }
  .ad-hero { flex-direction:column; padding:20px 18px 52px; }
  .ad-clock { align-items:flex-start; text-align:left; }
  .ad-clock strong { font-size:1.4rem; }
  .ad-actions, .ad-form { grid-template-columns:minmax(0, 1fr); }
  .ad-card { padding:16px; }
  .ad-row { grid-template-columns:minmax(0, 1fr) auto; }
  .ad-row .ad-person { grid-column:1 / -1; }
  .ad-next-done { text-align:right; }
}
@media (max-width:400px) {
  .ad .ad-tabs svg { display:none; }
}
@media (prefers-reduced-motion:reduce) {
  .ad *, .ad *::before, .ad *::after { animation:none !important; transition:none !important; }
}
`;