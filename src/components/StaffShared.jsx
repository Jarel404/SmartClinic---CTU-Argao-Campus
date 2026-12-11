import { useEffect, useRef, useState } from "react";
import headerLogo from "../assets/CTU Logo.png";
import { confirmAction, confirmLogout } from "./ConfirmDialog";
import { runAction } from "./ActionStatus";
import NotificationBell from "./NotificationBell";
import { staffTab } from "./notificationTargets";
import { AvatarStack, PatientAvatar } from "./Avatars";
import { useClinicHours, useClinicQueue } from "./clinicApi";

/* Pieces shared by the Admin, Secretary, Nurse and Doctor dashboards.

   The patient queue, vitals, consultations, staff, hours and medicines come
   from the backend (SQL Server), so every role sees the same data on any
   computer. Nothing clinical is kept in the browser. */

export const PATIENT_TYPES = ["Student", "Teacher", "Worker", "Other"];

export const STAFF_STATUS = [
  { label: "Available", tone: "free" },
  { label: "With patient", tone: "busy" },
  { label: "Off duty", tone: "off" },
];

// days: 0 = Sunday ... 6 = Saturday (same hours as the home page)
export const INITIAL_SCHEDULE = [
  { label: "Weekdays", days: [1, 2, 3, 4, 5], open: "08:00", close: "17:00" },
  { label: "Weekday evenings", days: [1, 2, 3, 4, 5], open: "18:00", close: "21:00" },
  { label: "Saturday morning", days: [6], open: "08:00", close: "12:00" },
  { label: "Saturday afternoon", days: [6], open: "13:00", close: "17:00" },
];

// The patient's path through the clinic, in order.
export const STAGES = [
  { key: "Check-In", label: "Check-In", icon: "queue", tone: "wait" },
  { key: "With Nurse", label: "With Nurse", icon: "heart", tone: "nurse" },
  { key: "With Doctor", label: "With Doctor", icon: "steth", tone: "doc" },
  { key: "Done", label: "Done", icon: "check", tone: "done" },
];

// Same names as MyResults.jsx, so records can be shown to the patient later.
export const VITALS = [
  { key: "bloodPressure", label: "Blood pressure", unit: "mmHg", hint: "120/80" },
  { key: "temperature", label: "Temperature", unit: "°C", hint: "36.5" },
  { key: "pulseRate", label: "Pulse rate", unit: "bpm", hint: "72" },
  { key: "respiratoryRate", label: "Respiratory rate", unit: "breaths/min", hint: "16" },
  { key: "weight", label: "Weight", unit: "kg", hint: "60" },
  { key: "height", label: "Height", unit: "cm", hint: "165" },
];

const RANGES = {
  temperature: [30, 45], pulseRate: [20, 250], respiratoryRate: [4, 80], weight: [1, 400], height: [30, 260],
};

const ICONS = {
  home: "M3 11l9-8 9 8M5 10v10h14V10M10 20v-6h4v6",
  queue: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75",
  megaphone: "M4 10v4h3l6 4V6L7 10zM16.5 9a4 4 0 0 1 0 6",
  calendar: "M3 5h18v16H3zM3 9h18M7 2v6M17 2v6",
  patient: "M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4 21a8 8 0 0 1 12-6.9M19 15v6M16 18h6",
  staff: "M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4 21a8 8 0 0 1 16 0M12 15v4M10 17h4",
  document: "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M8 13h8M8 17h8",
  file: "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M8 15l2.5 2.5L16 12",
  heart: "M3 12h4l2-6 4 12 2-6h6",
  steth: "M6 3v6a5 5 0 0 0 10 0V3M11 14v2a5 5 0 0 0 10 0v-2M21 12a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z",
  check: "M4 12.5l5 5L20 6.5",
  search: "M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16ZM21 21l-4.3-4.3",
  alert: "M12 3l10 18H2zM12 10v5M12 18h.01",
  lock: "M6 11h12v10H6zM8.5 11V7.5a3.5 3.5 0 0 1 7 0V11",
  pill: "M10.5 20.5a5 5 0 0 1-7-7l10-10a5 5 0 0 1 7 7zM8.5 8.5l7 7",
  clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 7v5l3.5 2",
  back: "M19 12H5M11 18l-6-6 6-6",
};

export function Icon({ name }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d={ICONS[name]} />
    </svg>
  );
}

/* ---------- Small helpers ---------- */

export const initials = (name) =>
  String(name).replace(/^Dr\.?\s+/i, "").split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase();

export const toMinutes = (time) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

export const to12Hour = (time) => {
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

export const latestOf = (documents, patientId, type) =>
  documents.find((d) => d.patientId === patientId && d.type === type);

// Warns about readings a nurse or doctor should look at again. It is not a diagnosis.
export function vitalFlags(vitals = {}) {
  const flags = [];
  const bp = /^(\d{2,3})\s*\/\s*(\d{2,3})$/.exec(String(vitals.bloodPressure || ""));
  if (bp) {
    const [high, low] = [Number(bp[1]), Number(bp[2])];
    if (high >= 140 || low >= 90) flags.push("High blood pressure");
    else if (high < 90 || low < 60) flags.push("Low blood pressure");
  }
  const temp = parseFloat(vitals.temperature);
  if (temp >= 38) flags.push("Fever");
  else if (temp < 35.5) flags.push("Low temperature");
  const pulse = parseFloat(vitals.pulseRate);
  if (pulse > 100) flags.push("Fast pulse");
  else if (pulse < 50) flags.push("Slow pulse");
  const breaths = parseFloat(vitals.respiratoryRate);
  if (breaths > 20) flags.push("Fast breathing");
  else if (breaths < 12) flags.push("Slow breathing");
  return flags;
}

// Returns a message for the first impossible reading, or "" if all look fine.
export function checkVitals(vitals) {
  if (vitals.bloodPressure && !/^\d{2,3}\s*\/\s*\d{2,3}$/.test(vitals.bloodPressure)) {
    return "Blood pressure should look like 120/80.";
  }
  for (const [key, [low, high]] of Object.entries(RANGES)) {
    if (!vitals[key]) continue;
    const value = Number(vitals[key]);
    const label = VITALS.find((v) => v.key === key).label;
    if (!Number.isFinite(value) || value < low || value > high) {
      return `${label} should be a number between ${low} and ${high}.`;
    }
  }
  return "";
}

/* ---------- Shared data (everything comes from the backend) ---------- */

// Everything a dashboard needs: shared data, hours, notices and common actions.
export function useStaffTools(token) {
  const queue = useClinicQueue(token);
  const [schedule, saveSchedule] = useClinicHours(token, INITIAL_SCHEDULE);
  const [toast, setToast] = useState(null);
  const [now, setNow] = useState(() => new Date());
  const toastKey = useRef(0);

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 15000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 2800);
    return () => clearTimeout(timer);
  }, [toast]);

  // The server writes the activity feed; this only shows a short message.
  const notify = (text) => {
    toastKey.current += 1;
    setToast({ key: toastKey.current, text });
  };

  // Asks first, then moves the patient. Returns false when the staff member says no.
  const moveTo = async (patient, stage) => {
    if (patient.assigned === stage) return true;
    const where = { "With Nurse": "to the nurse", "With Doctor": "to the doctor" }[stage];
    const yes = await confirmAction(stage === "Done"
      ? { title: "Complete this visit?", message: `${patient.name}'s visit will be marked as done and leave the queue.`, confirmLabel: "Yes, complete visit" }
      : { title: where ? `Send ${patient.name} ${where}?` : `Move ${patient.name}?`,
          message: where ? "They will move to the next step of the visit." : `They will be moved to "${stage}".`,
          confirmLabel: where ? "Yes, send" : "Yes, move" });
    if (!yes) return false;
    try {
      const result = await runAction(
        stage === "Done" ? { pending: "Completing the visit...", success: "Visit completed" } : { pending: "Moving the patient...", success: "Patient moved" },
        () => queue.actions.moveStage(patient.visitId, stage));
      notify(result.message);
    } catch (error) {
      notify(error.message);
      queue.reload();
    }
    return true;
  };

  const time = clinicTime(now);
  const todaySessions = schedule.filter((session) => session.days.includes(time.day));
  const openSession = todaySessions.find((s) => time.minutes >= toMinutes(s.open) && time.minutes < toMinutes(s.close));
  const nextSession = todaySessions.find((s) => toMinutes(s.open) > time.minutes);
  const hours = {
    todaySessions,
    openSession,
    statusText: openSession
      ? `Open until ${to12Hour(openSession.close)}`
      : nextSession ? `Opens at ${to12Hour(nextSession.open)}` : "Closed for today",
    greeting: time.hour < 12 ? "Good morning" : time.hour < 18 ? "Good afternoon" : "Good evening",
    dateText: now.toLocaleDateString("en-US", { timeZone: "Asia/Manila", weekday: "long", month: "long", day: "numeric" }),
    clockText: now.toLocaleTimeString("en-US", { timeZone: "Asia/Manila", hour: "numeric", minute: "2-digit" }),
  };

  const data = { patients: queue.patients, documents: queue.documents, activity: queue.activity, staff: queue.staff, schedule };
  return { data, notify, moveTo, saveSchedule, toast, hours, queue };
}

// State for the pop-up window used by every dashboard.
export function useModal() {
  const [modal, setModal] = useState(null); // { type, data }
  const [success, setSuccess] = useState("");
  const [formError, setFormError] = useState("");
  return {
    modal, success, formError, setSuccess, setFormError,
    open: (type, data) => { setSuccess(""); setFormError(""); setModal({ type, data }); },
    close: () => setModal(null),
  };
}

/* ---------- Shared pieces ---------- */

export function CountUp({ value }) {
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

export function Empty({ icon = "search", action, onAction, small, children }) {
  return (
    <div className={small ? "ad-empty small" : "ad-empty"}>
      <span><Icon name={icon} /></span>
      <p>{children}</p>
      {action && <button type="button" className="ad-btn" onClick={onAction}>{action}</button>}
    </div>
  );
}

export function SearchBox({ label, query, onQuery }) {
  return (
    <div className="ad-search">
      <Icon name="search" />
      <input value={query} onChange={(e) => onQuery(e.target.value)} placeholder={label} aria-label={label} />
      {query && <button type="button" onClick={() => onQuery("")} aria-label="Clear search">×</button>}
    </div>
  );
}

// Page frame: header with the role's own tabs, content, pop-up window and notices.
export function StaffShell({ user, roleLabel, tabs, view, onView, onLogout, modal, modalLabel, onCloseModal, toast, notice, children }) {
  const rawName = user?.name || "";
  const isNumber = /^[\d\s-]*$/.test(rawName); // an ID number is not a name
  const displayName = isNumber || !rawName ? roleLabel : rawName;
  const [menu, setMenu] = useState(false); // phone menu: the tabs and Log out
  const pending = tabs.reduce((sum, tab) => sum + (tab.badge > 0 ? tab.badge : 0), 0);
  const current = tabs.find((tab) => tab.key === view) || tabs[0];

  useEffect(() => {
    if (!menu) return undefined;
    const onKey = (event) => event.key === "Escape" && setMenu(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [menu]);

  const logout = async () => { setMenu(false); if (await confirmLogout()) onLogout(); };

  useEffect(() => {
    if (!modal) return;
    const onKey = (event) => event.key === "Escape" && onCloseModal();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [modal, onCloseModal]);

  return (
    <div className="ad" id="staff-dashboard" data-role={roleLabel.toLowerCase()}>
      <style>{css}</style>

      <header className="ad-nav">
        <div className={`ad-wrap ad-nav-row${tabs.length >= 7 ? " many" : ""}`}>
          <button type="button" className="ad-logo" onClick={() => onView(tabs[0].key)}>
            <img src={headerLogo} alt="" />
            <span><strong>Smart<em>Clinic</em></strong><small>Kahimsug Clinic</small></span>
          </button>

          <nav className="ad-tabs" aria-label="Dashboard sections" style={{ "--n": tabs.length }}>
            <i style={{ transform: `translateX(${Math.max(0, tabs.findIndex((t) => t.key === view)) * 100}%)` }} />
            {tabs.map((tab) => (
              <button key={tab.key} type="button" aria-current={view === tab.key ? "page" : undefined} onClick={() => onView(tab.key)}>
                <Icon name={tab.icon} /><span>{tab.label}</span>
                {tab.badge > 0 && <b className="ad-tab-badge" aria-label={`${tab.badge} pending`}>{tab.badge}</b>}
              </button>
            ))}
          </nav>

          <div className="ad-user">
            <span style={{ display: "contents" }} onClick={() => setMenu(false)}><NotificationBell onOpenItem={(item) => {
              const key = staffTab(roleLabel, item.kind);
              if (key && tabs.some((tab) => tab.key === key)) onView(key);
            }} /></span>
            <span className="ad-avatar">{displayName.charAt(0).toUpperCase()}</span>
            <div><strong>{displayName}</strong><small>{isNumber && rawName ? `${roleLabel} · ID ${rawName}` : roleLabel}</small></div>
            <button type="button" className="ad-logout" onClick={logout}>Log out</button>
            <button type="button" className={`ad-burger${menu ? " open" : ""}`} onClick={() => setMenu((open) => !open)}
              aria-expanded={menu} aria-controls="ad-menu" aria-label={menu ? "Close menu" : `Open menu, now on ${current.label}`}>
              <span aria-hidden="true"><i /><i /><i /></span>
              {pending > 0 && !menu && <b className="ad-burger-dot" aria-hidden="true" />}
            </button>
          </div>
        </div>

        {menu && (
          <>
            <div className="ad-menu-shade" onClick={() => setMenu(false)} aria-hidden="true" />
            <div className="ad-menu" id="ad-menu" role="dialog" aria-label="Menu">
              <p className="ad-menu-who">
                <span className="ad-avatar">{displayName.charAt(0).toUpperCase()}</span>
                <span><strong>{displayName}</strong><small>{isNumber && rawName ? `${roleLabel} · ID ${rawName}` : roleLabel}</small></span>
              </p>
              <nav aria-label="Dashboard sections">
                {tabs.map((tab) => (
                  <button key={tab.key} type="button" aria-current={view === tab.key ? "page" : undefined}
                    onClick={() => { setMenu(false); onView(tab.key); }}>
                    <Icon name={tab.icon} /><span>{tab.label}</span>
                    {tab.badge > 0 && <b className="ad-tab-badge" aria-label={`${tab.badge} pending`}>{tab.badge}</b>}
                  </button>
                ))}
              </nav>
              <button type="button" className="ad-menu-out" onClick={logout}>Log out</button>
            </div>
          </>
        )}
      </header>
      <div className="ad-here">
        {current.key !== tabs[0].key && (
          <button type="button" className="ad-back" onClick={() => { setMenu(false); onView(tabs[0].key); }}
            aria-label={`Back to ${tabs[0].label}`}>
            <Icon name="back" />
          </button>
        )}
        <span>{current.label}</span>
      </div>

      <main className="ad-wrap ad-main">
        {notice && <p className="ad-notice" role="alert">{notice}</p>}
        {children}
      </main>

      {modal && (
        <div className="ad-backdrop" role="presentation" onMouseDown={(e) => e.target === e.currentTarget && onCloseModal()}>
          <section className="ad-modal" role="dialog" aria-modal="true" aria-label={modalLabel} key={modalLabel}>
            <button type="button" className="ad-close" aria-label="Close" onClick={onCloseModal}>×</button>
            {modal}
          </section>
        </div>
      )}

      <div aria-live="polite">
        {toast && !modal && <div className="ad-toast" key={toast.key}><Icon name="check" />{toast.text}</div>}
      </div>
    </div>
  );
}

// Welcome banner at the top of every Overview page.
export function Hero({ hours, name, text, button }) {
  return (
    <section className="ad-hero">
      <div>
        <span className={hours.openSession ? "ad-badge" : "ad-badge closed"}>{hours.statusText}</span>
        <h1>{hours.greeting}, {name}</h1>
        <p>{text}</p>
        {button && <button type="button" className="ad-hero-btn" onClick={button.onClick}>{button.label}</button>}
      </div>
      <div className="ad-clock">
        <strong>{hours.clockText}</strong>
        <span>{hours.dateText}</span>
      </div>
      <svg className="ad-pulse" viewBox="0 0 1100 48" preserveAspectRatio="none" aria-hidden="true">
        <path pathLength="100" d="M0 34H480L505 18L530 42L562 4L596 45L620 34H1100" />
      </svg>
    </section>
  );
}

// Row of big number cards. items: { label, value, icon, tone, faces, onClick }
export function StatCards({ items, flow }) {
  return (
    <section className={flow ? "ad-flow" : "ad-flow plain"} style={{ "--cols": items.length }}>
      {items.map((item, i) => (
        <button type="button" key={item.label} className={`ad-stage ${item.tone}`} style={{ "--i": i }} onClick={item.onClick}>
          <span className="ad-icon"><Icon name={item.icon} /></span>
          <strong><CountUp value={item.value} /></strong>
          <span className="ad-stage-name">{item.label}</span>
          <span className="ad-faces">
            {(item.faces || []).slice(0, 3).map((p) => <PatientAvatar key={p.id} patient={p} size={30} />)}
            {(item.faces || []).length > 3 && <b>+{item.faces.length - 3}</b>}
            {(item.faces || []).length === 0 && <small>{item.empty || "No one yet"}</small>}
          </span>
        </button>
      ))}
    </section>
  );
}

export function QuickActions({ actions }) {
  return (
    <section className="ad-card ad-quick" style={{ "--i": 1 }}>
      <h2>Quick actions</h2>
      <div className="ad-actions">
        {actions.map((action) => (
          <button type="button" key={action.label} onClick={action.onClick}>
            <span className="ad-icon"><Icon name={action.icon} /></span>
            <span><strong>{action.label}</strong><small>{action.hint}</small></span>
            <b aria-hidden="true">→</b>
          </button>
        ))}
      </div>
    </section>
  );
}

const ACTIVITY_STEP = 3;

export function ActivityCard({ activity, index = 3 }) {
  // Starts with the 3 newest; "Show more" reveals 3 older ones each time.
  const [shown, setShown] = useState(ACTIVITY_STEP);
  const visible = activity.slice(0, shown);
  const left = activity.length - visible.length;
  return (
    <section className="ad-card" style={{ "--i": index }}>
      <h2>Recent activity</h2>
      {activity.length === 0 ? (
        <p className="ad-muted">Actions taken by clinic staff will appear here.</p>
      ) : (
        <>
          <ul className="ad-feed">
            {visible.map((item) => (
              <li key={item.key}><span>{item.by ? `${item.by}: ` : ""}{item.text}</span><small>{item.stamp}</small></li>
            ))}
          </ul>
          {(left > 0 || shown > ACTIVITY_STEP) && (
            <div className="ad-feed-more">
              {left > 0 && (
                <button type="button" className="ad-link" onClick={() => setShown(shown + ACTIVITY_STEP)}>
                  Show more ({Math.min(left, ACTIVITY_STEP)} of {left} older)
                </button>
              )}
              {shown > ACTIVITY_STEP && (
                <button type="button" className="ad-link" onClick={() => setShown(ACTIVITY_STEP)}>Show less</button>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}

export function HoursCard({ hours, onEdit, index = 4 }) {
  return (
    <section className="ad-card" style={{ "--i": index }}>
      <div className="ad-card-head">
        <h2>Today's hours</h2>
        {onEdit && <button type="button" className="ad-link" onClick={onEdit}>Edit</button>}
      </div>
      {hours.todaySessions.length === 0 ? (
        <p className="ad-muted">The clinic has no scheduled hours today.</p>
      ) : (
        <ul className="ad-hours">
          {hours.todaySessions.map((s) => (
            <li key={s.label} className={s === hours.openSession ? "now" : ""}>
              <span>{s.label}</span><strong>{to12Hour(s.open)} to {to12Hour(s.close)}</strong>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function FlagChips({ flags }) {
  if (!flags?.length) return null;
  return (
    <span className="ad-flags">
      {flags.map((flag) => <span key={flag} className="ad-flag"><Icon name="alert" />{flag}</span>)}
    </span>
  );
}

// "Next in line" or "about 25 min wait" for someone still at check-in.
const waitText = (patient) =>
  patient.assigned !== "Check-In" || patient.waitMinutes === undefined ? ""
    : patient.waitMinutes === 0 ? " · Next in line" : ` · About ${patient.waitMinutes} min wait`;

// A short list of patients inside a card. actionFor(patient) -> { label, onClick, disabled, title } | null
export function MiniList({ patients, onOpen, actionFor, flagsFor, empty, stackLabel }) {
  if (patients.length === 0) return <p className="ad-muted">{empty}</p>;
  return (
    <>
    {stackLabel && <AvatarStack patients={patients} label={stackLabel} />}
    <ul className="ad-mini">
      {patients.map((patient, i) => {
        const action = actionFor?.(patient);
        return (
          <li key={patient.id} style={{ "--i": i }}>
            <button type="button" className="ad-person" onClick={() => onOpen(patient)}>
              <PatientAvatar patient={patient} size={40} />
              <span><strong>{patient.name}</strong><small>{patient.displayId} · {patient.type} · {patient.time}{waitText(patient)}</small>
                <FlagChips flags={flagsFor?.(patient)} /></span>
            </button>
            {action?.secondary && (
              <button type="button" className="ad-next ghost" disabled={action.secondary.disabled} title={action.secondary.title} onClick={action.secondary.onClick}>
                {action.secondary.label}
              </button>
            )}
            {action && (
              <button type="button" className="ad-next" disabled={action.disabled} title={action.title} onClick={action.onClick}>
                {action.label} →
              </button>
            )}
          </li>
        );
      })}
    </ul>
    </>
  );
}

// Searchable list of patients with stage filters.
export function QueueView({
  kicker = "Patient queue", title = "Today's patients", button, patients, filter, onFilter,
  stageKeys = STAGES.map((s) => s.key), onOpen, actionFor, flagsFor, emptyText = "The queue is empty.", emptyAction, onEmptyAction,
}) {
  const [query, setQuery] = useState("");
  const search = query.trim().toLowerCase();
  const scoped = patients.filter((p) => stageKeys.includes(p.assigned));
  const shown = scoped.filter(
    (p) => (filter === "All" || p.assigned === filter) && `${p.name} ${p.displayId}`.toLowerCase().includes(search)
  );

  return (
    <section className="ad-view ad-card ad-panel" key="queue">
      <div className="ad-heading">
        <div><p className="ad-kicker">{kicker}</p><h1>{title}</h1></div>
        {button}
      </div>
      <AvatarStack patients={scoped.filter((p) => p.assigned !== "Done")} label="in the queue" />
      <SearchBox label="Search by ID or name" query={query} onQuery={setQuery} />
      <div className="ad-filters" role="group" aria-label="Filter by stage">
        {["All", ...stageKeys].map((key) => (
          <button type="button" key={key} aria-pressed={filter === key} onClick={() => onFilter(key)}>
            {key} <b>{key === "All" ? scoped.length : scoped.filter((p) => p.assigned === key).length}</b>
          </button>
        ))}
      </div>
      {shown.length === 0 ? (
        scoped.length === 0
          ? <Empty icon="queue" action={emptyAction} onAction={onEmptyAction}>{emptyText}</Empty>
          : <Empty>No patients match this view.</Empty>
      ) : (
        <ul className="ad-list">
          {shown.map((patient, i) => {
            const stage = STAGES.find((s) => s.key === patient.assigned);
            const action = actionFor?.(patient);
            return (
              // The key changes with the stage so the row animates when it moves.
              <li key={`${patient.id}-${patient.assigned}`} className="ad-row" style={{ "--i": i }}>
                <button type="button" className="ad-person" onClick={() => onOpen(patient)}>
                  <PatientAvatar patient={patient} size={40} />
                  <span><strong>{patient.name}</strong><small>{patient.displayId} · {patient.type} · {patient.time}{waitText(patient)}</small>
                    <FlagChips flags={flagsFor?.(patient)} /></span>
                </button>
                <span className={`ad-status ${stage.tone}`}><Icon name={stage.icon} />{stage.label}</span>
                {action ? (
                  <>
                    {action.secondary && (
                      <button type="button" className="ad-next ghost" disabled={action.secondary.disabled} title={action.secondary.title} onClick={action.secondary.onClick}>
                        {action.secondary.label}
                      </button>
                    )}
                    <button type="button" className="ad-next" disabled={action.disabled} title={action.title} onClick={action.onClick}>
                      {action.label} →
                    </button>
                  </>
                ) : (
                  <span className="ad-muted ad-next-done" title={patient.outcomeNote || ""}>
                    {patient.assigned === "Done" ? (patient.outcome ? `Completed by nurse · ${patient.outcome}` : "Completed") : "View only"}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

// Searchable grid of saved documents.
export function RecordsView({ kicker = "Medical records", title = "Documents", button, documents, onOpen, emptyText, emptyAction, onEmptyAction }) {
  const [query, setQuery] = useState("");
  const search = query.trim().toLowerCase();
  const shown = documents.filter((d) => `${d.name} ${d.displayId}`.toLowerCase().includes(search));

  return (
    <section className="ad-view ad-card ad-panel" key="documents">
      <div className="ad-heading">
        <div><p className="ad-kicker">{kicker}</p><h1>{title}</h1></div>
        {button}
      </div>
      <SearchBox label="Search by ID or name" query={query} onQuery={setQuery} />
      {shown.length === 0 ? (
        documents.length === 0
          ? <Empty icon="document" action={emptyAction} onAction={onEmptyAction}>{emptyText}</Empty>
          : <Empty>No documents match your search.</Empty>
      ) : (
        <ul className="ad-docs">
          {shown.map((doc, i) => (
            <li key={doc.id} style={{ "--i": i }}>
              <button type="button" onClick={() => onOpen(doc)}>
                <span className="ad-icon"><Icon name={doc.type === "Consultation" ? "steth" : "heart"} /></span>
                <strong>{doc.name}</strong>
                <small>{doc.date} · {doc.time}{doc.by ? ` · by ${doc.by}` : ""}</small>
                <span className="ad-chip">{doc.type}</span>
                {vitalFlags(doc.vitals).length > 0 && <span className="ad-flag"><Icon name="alert" />Needs attention</span>}
                <b>View →</b>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function StageTrack({ patient }) {
  const current = STAGES.findIndex((s) => s.key === patient.assigned);
  return (
    <ol className="ad-track">
      {STAGES.map((s, i) => (
        <li key={s.key} className={i < current ? "past" : i === current ? "now" : ""}>
          <div aria-current={i === current ? "step" : undefined}>
            <span><Icon name={i < current ? "check" : s.icon} /></span>{s.label}
          </div>
        </li>
      ))}
    </ol>
  );
}

export function PatientHeader({ patient, kicker = "Patient details" }) {
  return (
    <>
      <p className="ad-kicker">{kicker}</p>
      <div className="ad-person large">
        <PatientAvatar patient={patient} size={52} />
        <div><h2>{patient.name}</h2><small>{patient.displayId}</small></div>
      </div>
      <StageTrack patient={patient} />
    </>
  );
}

export function VitalsList({ vitals }) {
  const filled = VITALS.filter((v) => vitals?.[v.key]);
  if (filled.length === 0) return <p className="ad-muted">No vital signs were recorded.</p>;
  return (
    <dl className="ad-vitals">
      {filled.map((v) => (
        <div key={v.key}><dt>{v.label}</dt><dd>{vitals[v.key]} <small>{v.unit}</small></dd></div>
      ))}
    </dl>
  );
}

// One saved document. Only people who may read clinical notes see them.
export function RecordBody({ doc, canRead, onClose }) {
  const flags = vitalFlags(doc.vitals);
  const medications = doc.medications?.filter(Boolean) || [];
  const notes = [
    ["Reason for visit", doc.reason],
    ["Diagnosis", doc.diagnosis],
    ["Follow-up plan", doc.followUp],
    ["Self-care instructions", doc.selfCare],
    ["Warning signs", doc.warningSigns],
    ["Notes", doc.notes],
  ].filter(([, text]) => text);

  return (
    <>
      <p className="ad-kicker">{doc.type}</p>
      <div className="ad-person large">
        <span className="ad-avatar">{initials(doc.name)}</span>
        <div><h2>{doc.name}</h2><small>{doc.date} · {doc.time}{doc.by ? ` · recorded by ${doc.by}` : ""}</small></div>
      </div>
      {canRead ? (
        <>
          <FlagChips flags={flags} />
          {doc.vitals && <><h3>Vital signs</h3><VitalsList vitals={doc.vitals} /></>}
          {medications.length > 0 && (
            <><h3>Medicines</h3><ul className="ad-pills">{medications.map((m, i) => <li key={i}><Icon name="pill" />{m}</li>)}</ul></>
          )}
          {notes.length === 0 && !doc.vitals && medications.length === 0 && <p className="ad-notes">No notes were recorded.</p>}
          {notes.map(([label, text]) => (
            <div key={label}><h3>{label}</h3><p className="ad-notes">{text}</p></div>
          ))}
        </>
      ) : (
        <p className="ad-lock"><Icon name="lock" />Clinical details are only visible to the nurse and doctor.</p>
      )}
      <button type="button" className="ad-btn" onClick={onClose}>Close</button>
    </>
  );
}

export function FormEnd({ error, onCancel, saveLabel }) {
  return (
    <>
      {error && <p className="ad-error" role="alert">{error}</p>}
      <div className="ad-form-actions">
        <button type="button" onClick={onCancel}>Cancel</button>
        <button type="submit" className="save">{saveLabel}</button>
      </div>
    </>
  );
}

export function SuccessBody({ text, note, onDone }) {
  return (
    <div className="ad-success">
      <span><Icon name="check" /></span>
      <h2>{text}</h2>
      {note && <p className="ad-muted">{note}</p>}
      <button type="button" className="ad-btn" onClick={onDone} autoFocus>Done</button>
    </div>
  );
}

export function VitalsFields() {
  return VITALS.map((v) => (
    <label key={v.key}>{v.label} ({v.unit})
      <input name={v.key} inputMode={v.key === "bloodPressure" ? "text" : "decimal"} placeholder={v.hint} autoComplete="off" />
    </label>
  ));
}

// Reads the vital sign inputs of a form into { bloodPressure: "120/80", ... }.
export function readVitals(form) {
  const vitals = {};
  VITALS.forEach((v) => {
    const value = String(form.get(v.key) ?? "").trim();
    if (value) vitals[v.key] = value;
  });
  return vitals;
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
.ad-wrap { width:min(1600px, 100% - 48px); margin-inline:auto; }
.ad-muted { color:var(--muted); font-size:.82rem; }
.ad-kicker { color:var(--muted); font-size:.72rem; font-weight:600; text-transform:uppercase; letter-spacing:.08em; }

/* Header */
.ad-nav { position:sticky; top:0; z-index:20; background:#fff; border-bottom:1px solid var(--line); }
.ad-nav-row { min-height:72px; display:flex; align-items:center; justify-content:space-between; gap:16px; }
.ad .ad-logo { flex:none; display:flex; align-items:center; gap:10px; padding:0; border:0; background:none; text-align:left; white-space:nowrap; }
.ad-logo img { width:52px; height:52px; object-fit:contain; }
.ad-logo > span { display:flex; flex-direction:column; padding-left:12px; border-left:2px solid var(--line); line-height:1.15; }
.ad-logo strong { font-size:1.35rem; color:var(--navy); }
.ad-logo em { color:#d89b00; font-style:normal; }
.ad .ad-logo small { font-size:.78rem; font-weight:600; color:var(--navy); }
.ad-tabs { position:relative; display:grid; grid-template-columns:repeat(var(--n, 3), minmax(100px, 150px)); flex:0 1 auto; min-width:0; padding:4px; border:1px solid var(--line); border-radius:30px; background:#fff; }
.ad-tabs i { position:absolute; top:4px; bottom:4px; left:4px; width:calc((100% - 8px) / var(--n, 3)); border-radius:30px; background:var(--blue); transition:transform .35s cubic-bezier(.4,1.3,.5,1); }
.ad .ad-tabs button { position:relative; white-space:nowrap; display:flex; align-items:center; justify-content:center; gap:7px; padding:7px 0; border:0; border-radius:30px; background:none; color:var(--navy); font-size:.82rem; font-weight:600; transition:color .25s; }
.ad .ad-tabs button[aria-current] { color:#fff; }
.ad-tabs svg { width:17px; height:17px; }
.ad .ad-tab-badge { display:inline-grid; place-items:center; min-width:18px; height:18px; padding:0 5px; border-radius:9px; background:#e8a400; color:#3b2a00; font-size:.68rem; font-weight:700; line-height:1; }
.ad-user { flex:none; display:flex; align-items:center; gap:10px; white-space:nowrap; }
.ad-user > div:not(.nb) { display:flex; flex-direction:column; line-height:1.35; }
.ad-user strong { color:var(--navy); font-size:.85rem; white-space:nowrap; }
.ad-avatar { flex:none; width:40px; height:40px; display:grid; place-items:center; border-radius:50%; background:var(--navy); color:#fff; font-size:.8rem; font-weight:700; }
.ad-avatar.soft { background:var(--soft); color:var(--blue-text); }
.ad .ad-logout { flex:none; white-space:nowrap; padding:6px 14px; border:1px solid #efb2a8; border-radius:8px; background:#fff; color:#b3261e; font-size:.8rem; font-weight:600; }
.ad .ad-logout:hover { background:#fdf0ee; }

.ad-main { padding:22px 0 32px; }
.ad-notice { margin:0 0 14px; padding:10px 14px; border:1px solid #f1c0c0; border-radius:12px; background:#fdecec; color:#9b1c1c; font-size:.86rem; font-weight:600; }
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
.ad-flow { display:grid; grid-template-columns:repeat(var(--cols, 4), minmax(0, 1fr)); gap:28px; margin-top:18px; }
.ad-flow.plain { gap:14px; }
.ad-flow.plain .ad-stage::after { display:none; }
.ad .ad-stage { --tone:var(--blue); position:relative; display:grid; grid-template-columns:auto 1fr; column-gap:12px; align-items:center; padding:16px; border:1px solid var(--line); border-radius:16px; background:#fff; text-align:left; transition:transform .25s, border-color .25s, box-shadow .25s; animation:ad-up .45s ease backwards; animation-delay:calc(var(--i) * 80ms); }
.ad .ad-stage:hover { transform:translateY(-4px); border-color:var(--tone); box-shadow:0 10px 22px #0b72e71f; }
.ad .ad-stage.wait { --tone:#b87d00; } .ad .ad-stage.nurse { --tone:#0b72e7; } .ad .ad-stage.doc { --tone:#0c2d57; } .ad .ad-stage.done { --tone:#1e8e4e; } .ad .ad-stage.alert { --tone:#c0392b; }
.ad-stage:not(:last-child)::after { content:""; position:absolute; top:50%; right:-27px; width:26px; height:2px; background:repeating-linear-gradient(90deg, #8fb8ea 0 6px, transparent 6px 12px); animation:ad-march .8s linear infinite; }
.ad-stage > .ad-icon { grid-row:span 2; color:var(--tone); }
.ad-stage > strong { font-size:1.9rem; line-height:1.1; color:var(--navy); }
.ad-stage-name { color:var(--muted); font-size:.8rem; font-weight:600; }
.ad-faces { grid-column:1 / -1; display:flex; align-items:center; min-height:30px; margin-top:12px; padding-left:6px; }
.ad-faces b { width:30px; height:30px; display:grid; place-items:center; margin-left:-6px; border:2px solid #fff; border-radius:50%; background:var(--soft); color:var(--navy); font-size:.62rem; animation:ad-pop .35s ease backwards; }
.ad-faces .pav { margin-left:-6px; box-shadow:0 0 0 2px #fff; animation:ad-pop .35s ease backwards; }
.ad-faces .pav:first-child { margin-left:0; }
/* profile pictures: the patient's photo, or the default picture */
.pav { flex:none; display:inline-block; width:var(--s, 40px); height:var(--s, 40px); overflow:hidden; border-radius:50%; background:linear-gradient(150deg, #0b72e7, #0c2d57); }
.pav img { display:block; width:100%; height:100%; object-fit:cover; }
.pav svg { display:block; width:100%; height:100%; fill:#fff; }
/* avatar stack with a count, used on every queue */
.ad-stack { display:flex; align-items:center; gap:14px; margin:2px 0 14px; }
.ad-stack-faces { display:flex; align-items:center; padding-left:2px; }
.ad-stack-faces .pav, .ad-stack-more { margin-left:-10px; box-shadow:0 0 0 2px #fff; }
.ad-stack-faces .pav:first-child { margin-left:0; }
.ad-stack-more { width:36px; height:36px; display:grid; place-items:center; border-radius:50%; background:var(--soft); color:var(--navy); font-size:.72rem; font-weight:700; }
.ad-stack-text { color:var(--muted); font-size:.9rem; line-height:1.3; }
.ad-stack-text b { color:var(--navy); font-weight:700; }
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
.ad-quick { grid-column:1 / -1; order:-1; }
.ad-actions { display:grid; grid-template-columns:repeat(auto-fit, minmax(220px, 1fr)); gap:10px; }
.ad-feed-more { display:flex; gap:18px; margin-top:8px; padding-left:14px; }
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
.ad-status { white-space:nowrap; justify-self:start; display:inline-flex; align-items:center; gap:6px; padding:4px 12px; border:1px solid; border-radius:30px; font-size:.72rem; font-weight:600; }
.ad .ad-status svg { width:14px; height:14px; }
.ad-status.wait { border-color:#edcb75; background:#fff6dc; color:#7a5200; }
.ad-status.nurse { border-color:#a9cdf6; background:var(--soft); color:#075bb0; }
.ad-status.doc { border-color:#0c2d57; background:#0c2d57; color:#fff; }
.ad-status.done { border-color:#9edcb6; background:#e9f8ef; color:#14663a; }
.ad .ad-next { white-space:nowrap; padding:7px 10px; border:1px solid var(--blue); border-radius:8px; background:#fff; color:var(--blue-text); font-size:.76rem; font-weight:600; transition:background .2s, color .2s; }
.ad .ad-next:hover { background:var(--blue); color:#fff; }
.ad .ad-next.ghost { border-color:#c7d6ea; color:var(--navy); margin-right:6px; }
.ad .ad-next.ghost:hover { background:#eef4fc; color:var(--navy); }
.ad-next-done { text-align:center; }
.ad-docs { display:grid; grid-template-columns:repeat(auto-fill, minmax(220px, 1fr)); gap:12px; }
.ad-docs li { display:flex; animation:ad-up .4s ease backwards; animation-delay:calc(var(--i) * 60ms); }
.ad .ad-docs button { width:100%; display:flex; flex-direction:column; align-items:flex-start; gap:4px; padding:16px; border:1px solid var(--line); border-radius:16px; background:#fff; text-align:left; transition:transform .25s, border-color .25s, box-shadow .25s; }
.ad .ad-docs button:hover { transform:translateY(-4px); border-color:var(--blue); box-shadow:0 10px 22px #0b72e726; }
.ad-docs .ad-flag { align-self:flex-start; }
.ad-docs strong { margin-top:6px; color:var(--navy); }
.ad-docs b { align-self:flex-end; color:var(--blue-text); font-size:.8rem; }
.ad-empty { padding:48px 16px; text-align:center; color:var(--muted); }
.ad-empty span { width:64px; height:64px; display:grid; place-items:center; margin:0 auto 10px; border:1px solid var(--line); border-radius:20px; color:var(--blue); animation:ad-float 3s ease-in-out infinite; }
.ad-empty p { margin-bottom:12px; }
.ad-empty.small { padding:10px 0; }
.ad-empty.small span { width:52px; height:52px; border-radius:16px; }
.ad-empty.small p { margin-bottom:4px; font-size:.82rem; }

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
.ad .ad-form-actions .danger { grid-column:1 / -1; border-color:#efb2a8; background:#fff; color:#b3261e; }
.ad .ad-form-actions .danger:hover { background:#fdf0ee; }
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
.ad-track li > div { display:flex; flex-direction:column; align-items:center; gap:5px; color:var(--muted); font-size:.7rem; font-weight:600; }
.ad-track li:not(:first-child)::before { content:""; position:absolute; top:17px; right:50%; width:100%; height:3px; background:var(--line); transition:background .3s; }
.ad-track li.past::before, .ad-track li.now::before { background:var(--blue); }
.ad .ad-track li > div { position:relative; z-index:1; }
.ad-track span { width:36px; height:36px; display:grid; place-items:center; border:2px solid var(--line); border-radius:50%; background:#fff; transition:.3s; }
.ad .ad-track svg { width:18px; height:18px; }
.ad-track .past span { border-color:var(--blue); color:var(--blue); }
.ad-track .now span { border-color:var(--blue); background:var(--blue); color:#fff; transform:scale(1.12); }
.ad .ad-track .now > div { color:var(--navy); }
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

/* Seven or more tabs need the full width, so the tabs drop to their own row sooner. */
@media (max-width:1560px) {
  .ad-nav-row.many { flex-wrap:wrap; padding:10px 0; }
  .ad-nav-row.many .ad-tabs { order:3; width:100%; grid-template-columns:repeat(var(--n, 3), 1fr); }
}
@media (max-width:1240px) {
  .ad-nav-row { flex-wrap:wrap; padding:10px 0; }
  .ad-tabs { order:3; width:100%; grid-template-columns:repeat(var(--n, 3), 1fr); }
  .ad-tabs i { width:calc((100% - 8px) / var(--n, 3)); }
}
.ad-burger, .ad-here, .ad-menu, .ad-menu-shade { display:none; }
@media (max-width:700px) {
  .ad-stage { min-width:0; overflow:hidden; }
  .ad-stage-name { overflow-wrap:anywhere; }
  .ad-nav-row, .ad-nav-row.many { min-height:64px; flex-wrap:nowrap; padding:8px 0; gap:10px; }
  .ad-nav-row .ad-tabs { display:none; }
  .ad-nav-row .ad-logo { min-width:0; }
  .ad-logo img { width:40px; height:40px; }
  .ad-logo > span { padding-left:10px; }
  .ad-logo strong { font-size:1.05rem; }
  .ad .ad-logo small { font-size:.7rem; }
  .ad-user { gap:8px; }
  .ad-user .ad-logout, .ad-user > div:not(.nb), .ad-user > .ad-avatar { display:none; }
  .ad-burger { position:relative; display:grid; place-items:center; width:44px; height:44px; padding:0; border:1px solid var(--line); border-radius:50%; background:#fff; cursor:pointer; }
  .ad-burger span { display:grid; gap:4px; width:18px; }
  .ad-burger i { display:block; height:2px; border-radius:2px; background:var(--navy); transition:transform .25s, opacity .2s; }
  .ad-burger.open i:nth-child(1) { transform:translateY(6px) rotate(45deg); }
  .ad-burger.open i:nth-child(2) { opacity:0; }
  .ad-burger.open i:nth-child(3) { transform:translateY(-6px) rotate(-45deg); }
  .ad-burger-dot { position:absolute; top:7px; right:7px; width:10px; height:10px; border-radius:50%; background:#e8a400; border:2px solid #fff; }
  .ad-here { display:flex; align-items:center; gap:10px; min-height:48px; padding:6px 16px; background:#f4f8fd; border-bottom:1px solid var(--line); color:var(--muted); font-size:.74rem; font-weight:600; letter-spacing:.06em; text-transform:uppercase; }
  .ad .ad-back { display:grid; place-items:center; flex:none; width:40px; height:40px; margin-left:-8px; padding:0; border:1px solid var(--line); border-radius:50%; background:#fff; color:var(--navy); cursor:pointer; transition:background .2s, color .2s; }
  .ad .ad-back svg { width:20px; height:20px; fill:none; stroke:currentColor; stroke-width:2; stroke-linecap:round; stroke-linejoin:round; }
  .ad .ad-back:active { background:var(--blue); color:#fff; }
  .ad-menu-shade { display:block; position:fixed; inset:0; top:64px; z-index:19; background:rgba(12,45,87,.45); }
  .ad-menu { display:block; position:absolute; left:0; right:0; top:100%; z-index:21; max-height:calc(100dvh - 64px); overflow-y:auto; padding:8px 12px 14px; background:#fff; border-bottom:1px solid var(--line); box-shadow:0 18px 30px rgba(12,45,87,.18); animation:ad-drop .2s ease-out; }
  .ad-menu-who { display:flex; align-items:center; gap:12px; margin:0 0 6px; padding:10px 8px 12px; border-bottom:1px solid var(--line); }
  .ad-menu-who span:last-child { display:flex; flex-direction:column; line-height:1.35; min-width:0; }
  .ad-menu-who strong { color:var(--navy); font-size:.95rem; overflow-wrap:anywhere; }
  .ad-menu-who small { color:var(--muted); font-size:.78rem; }
  .ad-menu nav { display:grid; gap:4px; }
  .ad .ad-menu nav button { display:flex; align-items:center; gap:12px; min-height:48px; padding:0 14px; border:0; border-radius:12px; background:none; color:var(--navy); font-size:.95rem; font-weight:600; text-align:left; }
  .ad .ad-menu nav button svg { width:20px; height:20px; flex:none; }
  .ad .ad-menu nav button span { flex:1; }
  .ad .ad-menu nav button[aria-current] { background:var(--blue); color:#fff; }
  .ad .ad-menu-out { width:100%; min-height:48px; margin-top:10px; border:1px solid #efb2a8; border-radius:12px; background:#fff; color:#b3261e; font-size:.95rem; font-weight:600; }
}
@keyframes ad-drop { from { opacity:0; transform:translateY(-8px); } to { opacity:1; transform:none; } }
@media (max-width:1000px) {
  .ad-flow, .ad-flow.plain { grid-template-columns:repeat(2, minmax(0, 1fr)); gap:12px; }
  .ad-stage::after { display:none; }
  .ad-grid { grid-template-columns:minmax(0, 1fr); }
}
@media (max-width:620px) {
  .ad-tabs { grid-template-columns:repeat(auto-fit, minmax(110px, 1fr)); border-radius:22px; }
  .ad-tabs i { display:none; }
  .ad .ad-tabs button { min-width:0; }
  .ad .ad-tabs button[aria-current] { background:var(--blue); }
  .ad-logo img { width:42px; height:42px; }
  .ad-logo strong { font-size:1.1rem; }
  .ad-user > div:not(.nb), .ad-user .ad-avatar { display:none; }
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

/* Role dashboards */
.ad-flags { display:flex; flex-wrap:wrap; gap:6px; margin-top:4px; }
.ad-flag { display:inline-flex; align-items:center; gap:5px; padding:2px 10px; border-radius:20px; background:#fdecea; color:#a02d22; font-size:.7rem; font-weight:600; white-space:nowrap; }
.ad .ad-flag svg { width:13px; height:13px; }
.ad-vitals { display:grid; grid-template-columns:repeat(3, minmax(0, 1fr)); gap:8px; margin:8px 0 14px; }
.ad-vitals div { display:flex; flex-direction:column; padding:8px 10px; border:1px solid var(--line); border-radius:10px; background:#f3f7fc; }
.ad-vitals dt { color:var(--muted); font-size:.7rem; font-weight:600; }
.ad-vitals dd { margin:0; color:var(--navy); font-weight:700; overflow-wrap:anywhere; }
.ad-modal h3 { margin:12px 0 4px; }
.ad-modal .ad-flags { margin:0 0 6px; }
.ad-pills { display:grid; gap:6px; margin:6px 0 12px; }
.ad-pills li { display:flex; align-items:center; gap:8px; padding:7px 12px; border-radius:10px; background:#fff6dc; color:#7a5200; font-size:.82rem; font-weight:600; }
.ad .ad-pills svg { width:16px; height:16px; }
.ad .ad-lock { display:flex; align-items:center; gap:10px; margin:6px 0 16px; padding:12px 14px; border:1px dashed #c7d6ea; border-radius:12px; color:var(--muted); font-size:.82rem; }
.ad-mini li { display:flex; align-items:center; justify-content:space-between; gap:10px; padding:8px 10px; border:1px solid var(--line); border-radius:12px; animation:ad-slide .35s ease backwards; animation-delay:calc(var(--i) * 60ms); transition:border-color .2s; }
.ad-mini li + li { margin-top:8px; }
.ad-mini li:hover { border-color:var(--blue); }
.ad .ad-mini .ad-person { padding:0; border:0; background:none; text-align:left; }
.ad-split { display:grid; grid-template-columns:repeat(2, minmax(0, 1fr)); gap:14px; margin-top:14px; align-items:start; }
.ad-split .ad-card { animation:ad-up .45s ease backwards; animation-delay:calc(var(--i) * 90ms); }
.ad-form .ad-form-hint { grid-column:1 / -1; }
@media (max-width:1000px) { .ad-split { grid-template-columns:minmax(0, 1fr); } }
@media (max-width:620px) { .ad-vitals { grid-template-columns:repeat(2, minmax(0, 1fr)); } }
`;